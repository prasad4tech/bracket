output "api_gateway_url" {
  description = "API Gateway invoke URL"
  value       = module.backend.api_gateway_invoke_url
}

output "cloudfront_domain" {
  description = "CloudFront distribution domain name"
  value       = module.frontend.cloudfront_domain_name
}

output "cognito_user_pool_id" {
  description = "Cognito User Pool ID"
  value       = module.backend.cognito_user_pool_id
}

output "s3_bucket_name" {
  description = "S3 bucket name for frontend static assets"
  value       = module.frontend.s3_bucket_name
}

output "website_url" {
  description = "Full HTTPS URL for the website"
  value       = module.frontend.website_url
}

output "cloudfront_distribution_id" {
  description = "CloudFront distribution ID (for cache invalidation)"
  value       = module.frontend.cloudfront_distribution_id
}

output "cognito_client_id" {
  description = "Cognito App Client ID"
  value       = module.backend.cognito_client_id
}

output "cognito_domain" {
  description = "Cognito hosted UI domain"
  value       = module.backend.cognito_domain
}
