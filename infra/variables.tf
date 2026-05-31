variable "aws_region" {
  description = "AWS region for resource deployment"
  type        = string
  default     = "us-east-1"
}

variable "project_name" {
  description = "Project name used for resource naming"
  type        = string
  default     = "worldcup-bracket"
}

variable "environment" {
  description = "Deployment environment"
  type        = string
  default     = "prod"
}

variable "google_client_id" {
  description = "Google OAuth 2.0 Client ID"
  type        = string
  sensitive   = true
}

variable "google_client_secret" {
  description = "Google OAuth 2.0 Client Secret"
  type        = string
  sensitive   = true
}

variable "cognito_domain_prefix" {
  description = "Cognito hosted UI domain prefix (must be globally unique)"
  type        = string
}

variable "ses_sender_email" {
  description = "Verified SES email address for sending invitations"
  type        = string
}

variable "frontend_url" {
  description = "Frontend application URL"
  type        = string
  default     = ""
}

variable "lambda_source_dir" {
  description = "Path to the Lambda deployment package directory"
  type        = string
}
