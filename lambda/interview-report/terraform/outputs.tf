output "lambda_function_name" {
  description = "Tail logs with: aws logs tail /aws/lambda/<name> --follow"
  value       = aws_lambda_function.report.function_name
}

output "lambda_function_arn" {
  value = aws_lambda_function.report.arn
}

output "dead_letter_queue_url" {
  description = "Failed reports land here. The dlq-not-empty alarm watches it."
  value       = aws_sqs_queue.dlq.url
}

output "rekognition_topic_arn" {
  value = var.enable_proctoring ? aws_sns_topic.rekognition_complete.arn : null
}

output "rekognition_role_arn" {
  value = var.enable_proctoring ? aws_iam_role.rekognition.arn : null
}

output "bucket_notification_rules" {
  description = <<-EOT
    The two S3 event rules this pipeline needs. Terraform applies these itself
    unless manage_bucket_notification = false, in which case add them by hand
    on s3://<bucket> → Properties → Event notifications.
  EOT
  value = [
    {
      name        = "interview-transcript-to-report"
      event       = "s3:ObjectCreated:*"
      prefix      = var.s3_prefix
      suffix      = "transcript.json"
      destination = aws_lambda_function.report.arn
    },
    {
      name        = "interview-recording-to-proctoring"
      event       = "s3:ObjectCreated:*"
      prefix      = var.s3_prefix
      suffix      = ".mp4"
      destination = aws_lambda_function.report.arn
    },
  ]
}

output "next_steps" {
  description = "Wiring that lives outside this module."
  value       = <<-EOT
    1. Set INTERNAL_API_SECRET on the FastAPI server to the SAME value passed
       here. If it is unset server-side, /generate and /proctoring return 503.

    2. Confirm agents/.env points at this bucket and region:
         BUCKET_NAME=${var.bucket_name}
         AWS_REGION=${var.aws_region}

    3. Confirm the agent and the API use the SAME MongoDB database. The agent
       reads DATABASE_NAME; python-server takes the name from the MONGODB_URI
       path. If they differ, reports are written where the API never looks.

    4. Run an interview, then watch it land:
         aws logs tail /aws/lambda/${var.function_name} --follow
  EOT
}
