# =============================================================================
# Frontend Module - Input Variables
# =============================================================================

variable "project_name" {
  description = "Project name used for resource naming"
  type        = string
  default     = "worldcup-bracket"
}

variable "environment" {
  description = "Deployment environment (e.g., dev, staging, prod)"
  type        = string
  default     = "prod"
}

variable "api_gateway_id" {
  description = "API Gateway REST API ID (from backend module)"
  type        = string
}

variable "api_gateway_stage_name" {
  description = "API Gateway deployment stage name (from backend module)"
  type        = string
}

variable "api_gateway_execution_arn" {
  description = "API Gateway execution ARN (from backend module, used for CloudFront origin)"
  type        = string
}
