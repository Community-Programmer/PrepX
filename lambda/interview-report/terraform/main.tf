data "aws_caller_identity" "current" {}

# The agent already writes here — fail early if the name is wrong rather than
# creating a Lambda that silently never fires.
data "aws_s3_bucket" "recordings" {
  bucket = var.bucket_name
}

locals {
  bucket_arn = data.aws_s3_bucket.recordings.arn

  # Dropped from the execution role when proctoring is off. Kept as a named
  # list so the policy below can filter it with a `for` expression — a plain
  # `cond ? [a, b] : []` fails type-checking, since the two branches are
  # tuples of different lengths.
  proctoring_statements = [
    {
      # Rekognition video jobs are not resource-scopable: the API takes no
      # ARN, so "*" is the only grant AWS accepts here.
      Sid      = "AnalyseRecordings"
      Effect   = "Allow"
      Action   = ["rekognition:StartFaceDetection", "rekognition:GetFaceDetection"]
      Resource = "*"
    },
    {
      # Needed to hand Rekognition the role it publishes results with.
      Sid      = "PassRekognitionRole"
      Effect   = "Allow"
      Action   = "iam:PassRole"
      Resource = aws_iam_role.rekognition.arn
      Condition = {
        StringEquals = { "iam:PassedToService" = "rekognition.amazonaws.com" }
      }
    },
  ]
}

# ── Package ─────────────────────────────────────────────────────────────────
# handler.py imports only boto3 and the standard library, so a bare zip is the
# whole build. No layer, no container image, nothing to compile.

data "archive_file" "lambda" {
  type        = "zip"
  source_file = "${path.module}/../handler.py"
  output_path = "${path.module}/build/function.zip"
}

# ── Dead-letter queue ───────────────────────────────────────────────────────
# Without this a failed report is invisible: the candidate just watches the
# "analyzing" spinner until the page gives up.

resource "aws_sqs_queue" "dlq" {
  name                      = "${var.function_name}-dlq"
  message_retention_seconds = 1209600 # 14 days, the maximum
  tags                      = var.tags
}

# ── SNS topic: Rekognition job completion ───────────────────────────────────

resource "aws_sns_topic" "rekognition_complete" {
  name = "${var.function_name}-rekognition-complete"
  tags = var.tags
}

# Role Rekognition assumes to publish job results to the topic above.
resource "aws_iam_role" "rekognition" {
  name = "${var.function_name}-rekognition"
  tags = var.tags

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Service = "rekognition.amazonaws.com" }
      Action    = "sts:AssumeRole"
    }]
  })
}

resource "aws_iam_role_policy" "rekognition_publish" {
  name = "publish-to-completion-topic"
  role = aws_iam_role.rekognition.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect   = "Allow"
      Action   = "sns:Publish"
      Resource = aws_sns_topic.rekognition_complete.arn
    }]
  })
}

# ── Lambda execution role ───────────────────────────────────────────────────

resource "aws_iam_role" "lambda" {
  name = "${var.function_name}-lambda"
  tags = var.tags

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Service = "lambda.amazonaws.com" }
      Action    = "sts:AssumeRole"
    }]
  })
}

resource "aws_iam_role_policy_attachment" "lambda_logs" {
  role       = aws_iam_role.lambda.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole"
}

resource "aws_iam_role_policy" "lambda" {
  name = "interview-report"
  role = aws_iam_role.lambda.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = concat(
      [
        {
          Sid      = "ReadInterviewArtifacts"
          Effect   = "Allow"
          Action   = "s3:GetObject"
          Resource = "${local.bucket_arn}/${var.s3_prefix}*"
        },
        {
          Sid      = "SaveProctoringResults"
          Effect   = "Allow"
          Action   = "s3:PutObject"
          Resource = "${local.bucket_arn}/${var.s3_prefix}*/proctoring.json"
        },
        {
          Sid      = "ReportFailuresToDLQ"
          Effect   = "Allow"
          Action   = "sqs:SendMessage"
          Resource = aws_sqs_queue.dlq.arn
        },
      ],
      [for statement in local.proctoring_statements : statement if var.enable_proctoring]
    )
  })
}

# ── Lambda ──────────────────────────────────────────────────────────────────

# Created ahead of the function so the retention policy actually applies —
# Lambda would otherwise create this group itself with retention "never".
resource "aws_cloudwatch_log_group" "lambda" {
  name              = "/aws/lambda/${var.function_name}"
  retention_in_days = var.log_retention_days
  tags              = var.tags
}

resource "aws_lambda_function" "report" {
  function_name = var.function_name
  role          = aws_iam_role.lambda.arn
  handler       = "handler.lambda_handler"
  runtime       = "python3.12"
  timeout       = var.lambda_timeout
  memory_size   = var.lambda_memory_mb
  tags          = var.tags

  filename         = data.archive_file.lambda.output_path
  source_code_hash = data.archive_file.lambda.output_base64sha256

  dead_letter_config {
    target_arn = aws_sqs_queue.dlq.arn
  }

  environment {
    variables = {
      API_BASE_URL          = var.api_base_url
      INTERNAL_API_SECRET   = var.internal_api_secret
      ENABLE_PROCTORING     = var.enable_proctoring ? "true" : "false"
      REKOGNITION_ROLE_ARN  = var.enable_proctoring ? aws_iam_role.rekognition.arn : ""
      REKOGNITION_SNS_TOPIC = var.enable_proctoring ? aws_sns_topic.rekognition_complete.arn : ""
    }
  }

  depends_on = [
    aws_iam_role_policy.lambda,
    aws_iam_role_policy_attachment.lambda_logs,
    aws_cloudwatch_log_group.lambda,
  ]
}

# ── Triggers ────────────────────────────────────────────────────────────────

resource "aws_lambda_permission" "allow_s3" {
  statement_id   = "AllowExecutionFromS3"
  action         = "lambda:InvokeFunction"
  function_name  = aws_lambda_function.report.function_name
  principal      = "s3.amazonaws.com"
  source_arn     = local.bucket_arn
  source_account = data.aws_caller_identity.current.account_id
}

resource "aws_lambda_permission" "allow_sns" {
  count = var.enable_proctoring ? 1 : 0

  statement_id  = "AllowExecutionFromSNS"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.report.function_name
  principal     = "sns.amazonaws.com"
  source_arn    = aws_sns_topic.rekognition_complete.arn
}

resource "aws_sns_topic_subscription" "rekognition_to_lambda" {
  count = var.enable_proctoring ? 1 : 0

  topic_arn = aws_sns_topic.rekognition_complete.arn
  protocol  = "lambda"
  endpoint  = aws_lambda_function.report.arn

  depends_on = [aws_lambda_permission.allow_sns]
}

# Two rules on the same prefix with mutually exclusive suffixes: no object can
# match both, so S3 accepts them as non-overlapping.
#
# The transcript rule is what produces the written report; the recording rule
# only starts the video pass. They fire independently because the agent and
# LiveKit egress upload on their own schedules.
resource "aws_s3_bucket_notification" "interview_artifacts" {
  count = var.manage_bucket_notification ? 1 : 0

  bucket = data.aws_s3_bucket.recordings.id

  lambda_function {
    id                  = "interview-transcript-to-report"
    lambda_function_arn = aws_lambda_function.report.arn
    events              = ["s3:ObjectCreated:*"]
    filter_prefix       = var.s3_prefix
    filter_suffix       = "transcript.json"
  }

  dynamic "lambda_function" {
    for_each = var.enable_proctoring ? [1] : []

    content {
      id                  = "interview-recording-to-proctoring"
      lambda_function_arn = aws_lambda_function.report.arn
      events              = ["s3:ObjectCreated:*"]
      filter_prefix       = var.s3_prefix
      filter_suffix       = ".mp4"
    }
  }

  depends_on = [aws_lambda_permission.allow_s3]
}

# ── Operational alarm ───────────────────────────────────────────────────────

resource "aws_cloudwatch_metric_alarm" "dlq_not_empty" {
  alarm_name          = "${var.function_name}-dlq-not-empty"
  alarm_description   = "A report failed permanently and is sitting in the dead-letter queue."
  namespace           = "AWS/SQS"
  metric_name         = "ApproximateNumberOfMessagesVisible"
  statistic           = "Maximum"
  period              = 300
  evaluation_periods  = 1
  threshold           = 0
  comparison_operator = "GreaterThanThreshold"
  treat_missing_data  = "notBreaching"
  tags                = var.tags

  dimensions = {
    QueueName = aws_sqs_queue.dlq.name
  }
}
