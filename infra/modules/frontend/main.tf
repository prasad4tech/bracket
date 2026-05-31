# =============================================================================
# Frontend Module - Main Configuration
# World Cup 2026 Bracket Prediction System
# =============================================================================
# Resources: S3 (static assets), CloudFront (CDN + API proxy), OAC
# =============================================================================

terraform {
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
  }
}

locals {
  resource_prefix = "${var.project_name}-${var.environment}"
  s3_origin_id    = "S3-SPA"
  apigw_origin_id = "APIGW"

  # API Gateway regional endpoint for CloudFront origin
  apigw_domain = "${var.api_gateway_id}.execute-api.${data.aws_region.current.name}.amazonaws.com"
}

data "aws_region" "current" {}
data "aws_caller_identity" "current" {}

# =============================================================================
# S3 Bucket - React SPA Static Assets (Private)
# =============================================================================

resource "aws_s3_bucket" "spa" {
  bucket = "${local.resource_prefix}-spa-assets"

  tags = {
    Project     = var.project_name
    Environment = var.environment
  }
}

resource "aws_s3_bucket_public_access_block" "spa" {
  bucket = aws_s3_bucket.spa.id

  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

# =============================================================================
# CloudFront Origin Access Control (OAC) for S3
# =============================================================================

resource "aws_cloudfront_origin_access_control" "spa" {
  name                              = "${local.resource_prefix}-spa-oac"
  description                       = "OAC for SPA S3 bucket"
  origin_access_control_origin_type = "s3"
  signing_behavior                  = "always"
  signing_protocol                  = "sigv4"
}

# =============================================================================
# S3 Bucket Policy - Allow CloudFront OAC Access
# =============================================================================

resource "aws_s3_bucket_policy" "spa" {
  bucket = aws_s3_bucket.spa.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid    = "AllowCloudFrontOAC"
        Effect = "Allow"
        Principal = {
          Service = "cloudfront.amazonaws.com"
        }
        Action   = "s3:GetObject"
        Resource = "${aws_s3_bucket.spa.arn}/*"
        Condition = {
          StringEquals = {
            "AWS:SourceArn" = aws_cloudfront_distribution.main.arn
          }
        }
      }
    ]
  })
}

# =============================================================================
# CloudFront Distribution
# =============================================================================

resource "aws_cloudfront_distribution" "main" {
  enabled             = true
  is_ipv6_enabled     = true
  default_root_object = "index.html"
  comment             = "${local.resource_prefix} SPA + API distribution"
  price_class         = "PriceClass_100"

  # ---------------------------------------------------------------------------
  # Origin: S3 (React SPA static assets)
  # ---------------------------------------------------------------------------
  origin {
    domain_name              = aws_s3_bucket.spa.bucket_regional_domain_name
    origin_id                = local.s3_origin_id
    origin_access_control_id = aws_cloudfront_origin_access_control.spa.id
  }

  # ---------------------------------------------------------------------------
  # Origin: API Gateway
  # ---------------------------------------------------------------------------
  origin {
    domain_name = local.apigw_domain
    origin_id   = local.apigw_origin_id

    custom_origin_config {
      http_port              = 80
      https_port             = 443
      origin_protocol_policy = "https-only"
      origin_ssl_protocols   = ["TLSv1.2"]
    }
  }

  # ---------------------------------------------------------------------------
  # Default Behavior: S3 SPA (React static assets)
  # ---------------------------------------------------------------------------
  default_cache_behavior {
    target_origin_id       = local.s3_origin_id
    viewer_protocol_policy = "redirect-to-https"
    allowed_methods        = ["GET", "HEAD", "OPTIONS"]
    cached_methods         = ["GET", "HEAD"]
    compress               = true

    forwarded_values {
      query_string = false
      cookies {
        forward = "none"
      }
    }

    min_ttl     = 0
    default_ttl = 86400
    max_ttl     = 31536000
  }

  # ---------------------------------------------------------------------------
  # Cache Behavior: /api/*/leaderboard - Long TTL (read-heavy, cache-friendly)
  # TEMPORARILY DISABLED
  # ---------------------------------------------------------------------------
  # ordered_cache_behavior {
  #   path_pattern           = "/api/*/leaderboard"
  #   target_origin_id       = local.apigw_origin_id
  #   viewer_protocol_policy = "redirect-to-https"
  #   allowed_methods        = ["GET", "HEAD", "OPTIONS"]
  #   cached_methods         = ["GET", "HEAD"]
  #   compress               = true
  #
  #   forwarded_values {
  #     query_string = false
  #     headers      = ["Authorization"]
  #     cookies {
  #       forward = "none"
  #     }
  #   }
  #
  #   min_ttl     = 0
  #   default_ttl = 86400
  #   max_ttl     = 86400
  # }

  # ---------------------------------------------------------------------------
  # Cache Behavior: /api/*/all-predictions - Long TTL (read-heavy when locked)
  # TEMPORARILY DISABLED
  # ---------------------------------------------------------------------------
  # ordered_cache_behavior {
  #   path_pattern           = "/api/*/all-predictions"
  #   target_origin_id       = local.apigw_origin_id
  #   viewer_protocol_policy = "redirect-to-https"
  #   allowed_methods        = ["DELETE", "GET", "HEAD", "OPTIONS", "PATCH", "POST", "PUT"]
  #   cached_methods         = ["GET", "HEAD"]
  #   compress               = true
  #
  #   forwarded_values {
  #     query_string = false
  #     headers      = ["Authorization"]
  #     cookies {
  #       forward = "none"
  #     }
  #   }
  #
  #   min_ttl     = 0
  #   default_ttl = 86400
  #   max_ttl     = 86400
  # }

  # ---------------------------------------------------------------------------
  # Cache Behavior: /api/* - Default API (no cache for write endpoints)
  # ---------------------------------------------------------------------------
  ordered_cache_behavior {
    path_pattern           = "/api/*"
    target_origin_id       = local.apigw_origin_id
    viewer_protocol_policy = "redirect-to-https"
    allowed_methods        = ["DELETE", "GET", "HEAD", "OPTIONS", "PATCH", "POST", "PUT"]
    cached_methods         = ["GET", "HEAD"]
    compress               = true


    forwarded_values {
      query_string = true
      headers      = ["Authorization", "Content-Type"]
      cookies {
        forward = "none"
      }
    }

    min_ttl     = 0
    default_ttl = 0
    max_ttl     = 0
  }

  # ---------------------------------------------------------------------------
  # SPA Routing: Return index.html for 403/404 (client-side routing)
  # ---------------------------------------------------------------------------
  custom_error_response {
    error_code            = 403
    response_code         = 200
    response_page_path    = "/index.html"
    error_caching_min_ttl = 10
  }

  custom_error_response {
    error_code            = 404
    response_code         = 200
    response_page_path    = "/index.html"
    error_caching_min_ttl = 10
  }

  # ---------------------------------------------------------------------------
  # HTTPS via CloudFront default certificate
  # ---------------------------------------------------------------------------
  viewer_certificate {
    cloudfront_default_certificate = true
  }

  restrictions {
    geo_restriction {
      restriction_type = "none"
    }
  }

  tags = {
    Project     = var.project_name
    Environment = var.environment
  }
}
