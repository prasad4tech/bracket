terraform {
  required_version = ">= 1.5.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
  }

  /*backend "s3" {
    bucket         = "fifabracket-terraform-state-bucket"
    key            = "worldcup-bracket/terraform.tfstate"
    region         = "us-east-1"
    encrypt        = true
    dynamodb_table = "terraform-locks"
  }*/
}

provider "aws" {
  region = var.aws_region

  default_tags {
    tags = {
      Project     = var.project_name
      Environment = var.environment
      ManagedBy   = "terraform"
    }
  }
}

module "backend" {
  source = "./modules/backend"

  project_name          = var.project_name
  environment           = var.environment
  aws_region            = var.aws_region
  google_client_id      = var.google_client_id
  google_client_secret  = var.google_client_secret
  cognito_domain_prefix = var.cognito_domain_prefix
  cognito_callback_urls = [var.frontend_url != "" ? "${var.frontend_url}/auth/callback" : "https://localhost/auth/callback"]
  cognito_logout_urls   = [var.frontend_url != "" ? var.frontend_url : "https://localhost"]
  ses_sender_email      = var.ses_sender_email
  frontend_url          = var.frontend_url
  lambda_source_dir     = var.lambda_source_dir
}

module "frontend" {
  source = "./modules/frontend"

  project_name              = var.project_name
  environment               = var.environment
  api_gateway_id            = module.backend.api_gateway_id
  api_gateway_stage_name    = module.backend.api_gateway_stage_name
  api_gateway_execution_arn = module.backend.api_gateway_execution_arn
}
