variable "aws_region" {
  description = "Region holding the recordings bucket. Must match AWS_REGION in agents/.env."
  type        = string
  default     = "ap-south-1"
}

variable "bucket_name" {
  description = "Existing S3 bucket the LiveKit agent records into (BUCKET_NAME in agents/.env). This module does NOT create it."
  type        = string
}

variable "s3_prefix" {
  description = "Key prefix the agent writes under. Both notification rules are scoped to it."
  type        = string
  default     = "interviews/"
}

variable "api_base_url" {
  description = "Public base URL of the FastAPI server, no trailing slash (e.g. https://api.example.com). Empty = pull mode: the API reads the artifacts from S3 itself."
  type        = string

  validation {
    condition     = var.api_base_url == "" || can(regex("^https?://[^/].*[^/]$", var.api_base_url))
    error_message = "api_base_url must be empty, or start with http(s):// and must not end with a slash."
  }
}

variable "internal_api_secret" {
  description = "Shared secret sent as X-Internal-Secret. Must equal INTERNAL_API_SECRET on the FastAPI server. Generate with: openssl rand -hex 32"
  type        = string
  sensitive   = true

  validation {
    condition     = length(var.internal_api_secret) >= 32
    error_message = "internal_api_secret must be at least 32 characters."
  }
}

variable "function_name" {
  description = "Name of the Lambda function."
  type        = string
  default     = "interview-report"
}

variable "enable_proctoring" {
  description = "Run Rekognition face detection over recordings. When false the video pass is skipped and proctoring fields stay unmeasured."
  type        = bool
  default     = true
}

variable "lambda_timeout" {
  description = "Seconds. Covers paging through Rekognition results for a long interview."
  type        = number
  default     = 300
}

variable "lambda_memory_mb" {
  description = "MB. The handler is IO-bound; more memory mainly buys CPU for JSON parsing."
  type        = number
  default     = 512
}

variable "log_retention_days" {
  description = "CloudWatch retention. 0 keeps logs forever."
  type        = number
  default     = 30
}

variable "manage_bucket_notification" {
  description = <<-EOT
    Whether Terraform manages the bucket's notification configuration.

    WARNING: aws_s3_bucket_notification is authoritative for the WHOLE bucket —
    applying it removes any other notification (Lambda, SQS, SNS, EventBridge)
    already configured on this bucket, whether or not Terraform created it.

    If the bucket already has other triggers, set this to false, run apply, then
    add the two rules by hand from the `bucket_notification_rules` output.
  EOT
  type        = bool
  default     = true
}

variable "tags" {
  description = "Tags applied to every resource this module creates."
  type        = map(string)
  default = {
    Project   = "prepx"
    Component = "interview-report"
    ManagedBy = "terraform"
  }
}
