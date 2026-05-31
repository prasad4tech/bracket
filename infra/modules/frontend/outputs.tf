# =============================================================================
# Frontend Module - Outputs
# =============================================================================

output "s3_bucket_name" {
  description = "S3 bucket name for SPA static assets"
  value       = aws_s3_bucket.spa.id
}

output "s3_bucket_arn" {
  description = "S3 bucket ARN"
  value       = aws_s3_bucket.spa.arn
}

output "cloudfront_distribution_id" {
  description = "CloudFront distribution ID (used for cache invalidation)"
  value       = aws_cloudfront_distribution.main.id
}

output "cloudfront_distribution_arn" {
  description = "CloudFront distribution ARN"
  value       = aws_cloudfront_distribution.main.arn
}

output "cloudfront_domain_name" {
  description = "CloudFront distribution domain name (e.g., d1234.cloudfront.net)"
  value       = aws_cloudfront_distribution.main.domain_name
}

output "website_url" {
  description = "Full HTTPS URL for the website"
  value       = "https://${aws_cloudfront_distribution.main.domain_name}"
}
