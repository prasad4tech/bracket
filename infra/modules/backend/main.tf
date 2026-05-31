# =============================================================================
# Backend Module - Main Configuration
# World Cup 2026 Bracket Prediction System
# =============================================================================
# Resources: DynamoDB, Cognito, SES, Lambda (x5), API Gateway, IAM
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

  lambda_functions = {
    auth        = "auth"
    bracket     = "bracket"
    prediction  = "prediction"
    leaderboard = "leaderboard"
    invite      = "invite"
  }

  common_lambda_env = {
    TABLE_NAME            = aws_dynamodb_table.main.name
    COGNITO_USER_POOL_ID  = aws_cognito_user_pool.main.id
    COGNITO_CLIENT_ID     = aws_cognito_user_pool_client.main.id
    COGNITO_CLIENT_SECRET = aws_cognito_user_pool_client.main.client_secret
    COGNITO_DOMAIN        = "https://${var.cognito_domain_prefix}.auth.${var.aws_region}.amazoncognito.com"
    COGNITO_REDIRECT_URI  = "${var.frontend_url}/auth/callback"
    FRONTEND_URL          = var.frontend_url
    SES_SENDER_EMAIL      = var.ses_sender_email
  }
}

# =============================================================================
# DynamoDB - Single Table Design
# =============================================================================

resource "aws_dynamodb_table" "main" {
  name         = "${local.resource_prefix}-WorldCupBracket"
  billing_mode = "PAY_PER_REQUEST"
  hash_key     = "PK"
  range_key    = "SK"

  attribute {
    name = "PK"
    type = "S"
  }

  attribute {
    name = "SK"
    type = "S"
  }

  attribute {
    name = "GSI1PK"
    type = "S"
  }

  attribute {
    name = "GSI1SK"
    type = "S"
  }

  global_secondary_index {
    name            = "GSI1"
    hash_key        = "GSI1PK"
    range_key       = "GSI1SK"
    projection_type = "ALL"
  }

  point_in_time_recovery {
    enabled = true
  }

  tags = {
    Project     = var.project_name
    Environment = var.environment
  }
}

# =============================================================================
# Cognito - User Pool with Google OAuth
# =============================================================================

resource "aws_cognito_user_pool" "main" {
  name = "${local.resource_prefix}-user-pool"

  # Sign-in with email, support both Google OAuth and email OTP
  username_attributes      = ["email"]
  auto_verified_attributes = ["email"]

  # Users are created by admin (via invite flow) — no self-registration
  admin_create_user_config {
    allow_admin_create_user_only = true
  }

  # Enable email OTP and password as sign-in options
  # PASSWORD is required by Cognito even when not used directly
  sign_in_policy {
    allowed_first_auth_factors = ["EMAIL_OTP", "PASSWORD"]
  }

  schema {
    name                = "email"
    attribute_data_type = "String"
    required            = true
    mutable             = true

    string_attribute_constraints {
      min_length = 1
      max_length = 256
    }
  }

  # Minimal password policy — passwords are never used directly
  # (users sign in via Google OAuth or email OTP)
  password_policy {
    minimum_length    = 8
    require_lowercase = false
    require_numbers   = false
    require_symbols   = false
    require_uppercase = false
  }

  # Email: use Cognito default sender for now (50/day limit)
  # To use SES, verify a sender email and uncomment:
  # email_configuration {
  #   email_sending_account = "DEVELOPER"
  #   source_arn            = aws_ses_email_identity.sender.arn
  #   from_email_address    = var.ses_sender_email
  # }

  tags = {
    Project     = var.project_name
    Environment = var.environment
  }
}

resource "aws_cognito_user_pool_domain" "main" {
  domain       = var.cognito_domain_prefix
  user_pool_id = aws_cognito_user_pool.main.id
}

resource "aws_cognito_identity_provider" "google" {
  user_pool_id  = aws_cognito_user_pool.main.id
  provider_name = "Google"
  provider_type = "Google"

  provider_details = {
    client_id                     = var.google_client_id
    client_secret                 = var.google_client_secret
    authorize_scopes              = "openid email profile"
    attributes_url                = "https://people.googleapis.com/v1/people/me?personFields="
    attributes_url_add_attributes = true
    authorize_url                 = "https://accounts.google.com/o/oauth2/v2/auth"
    oidc_issuer                   = "https://accounts.google.com"
    token_request_method          = "POST"
    token_url                     = "https://www.googleapis.com/oauth2/v4/token"
  }

  attribute_mapping = {
    email    = "email"
    name     = "name"
    picture  = "picture"
    username = "sub"
  }
}

resource "aws_cognito_user_pool_client" "main" {
  name         = "${local.resource_prefix}-app-client"
  user_pool_id = aws_cognito_user_pool.main.id

  # Support both Google OAuth and Cognito native sign-in (email OTP)
  supported_identity_providers = ["COGNITO", "Google"]
  allowed_oauth_flows          = ["code"]
  allowed_oauth_scopes         = ["openid", "email", "profile"]
  allowed_oauth_flows_user_pool_client = true

  # Auth flows: USER_AUTH enables native passwordless (email OTP)
  explicit_auth_flows = [
    "ALLOW_USER_AUTH",
    "ALLOW_REFRESH_TOKEN_AUTH",
  ]

  callback_urls = var.cognito_callback_urls
  logout_urls   = var.cognito_logout_urls

  generate_secret = true

  depends_on = [aws_cognito_identity_provider.google]
}

# =============================================================================
# SES - Email Identity for Invitations
# =============================================================================

resource "aws_ses_email_identity" "sender" {
  email = var.ses_sender_email
}

# =============================================================================
# IAM - Lambda Execution Role and Policies
# =============================================================================

resource "aws_iam_role" "lambda_exec" {
  name = "${local.resource_prefix}-lambda-exec"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Action = "sts:AssumeRole"
        Effect = "Allow"
        Principal = {
          Service = "lambda.amazonaws.com"
        }
      }
    ]
  })

  tags = {
    Project     = var.project_name
    Environment = var.environment
  }
}

# CloudWatch Logs
resource "aws_iam_role_policy_attachment" "lambda_logs" {
  role       = aws_iam_role.lambda_exec.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole"
}

# DynamoDB access
resource "aws_iam_role_policy" "lambda_dynamodb" {
  name = "${local.resource_prefix}-lambda-dynamodb"
  role = aws_iam_role.lambda_exec.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        Action = [
          "dynamodb:GetItem",
          "dynamodb:PutItem",
          "dynamodb:UpdateItem",
          "dynamodb:DeleteItem",
          "dynamodb:Query",
          "dynamodb:Scan",
          "dynamodb:BatchWriteItem",
          "dynamodb:BatchGetItem"
        ]
        Resource = [
          aws_dynamodb_table.main.arn,
          "${aws_dynamodb_table.main.arn}/index/*"
        ]
      }
    ]
  })
}

# SES send email
resource "aws_iam_role_policy" "lambda_ses" {
  name = "${local.resource_prefix}-lambda-ses"
  role = aws_iam_role.lambda_exec.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        Action = [
          "ses:SendEmail",
          "ses:SendRawEmail"
        ]
        Resource = "*"
        Condition = {
          StringEquals = {
            "ses:FromAddress" = var.ses_sender_email
          }
        }
      }
    ]
  })
}

# Cognito user management (for invite flow — AdminCreateUser, AdminGetUser)
resource "aws_iam_role_policy" "lambda_cognito" {
  name = "${local.resource_prefix}-lambda-cognito"
  role = aws_iam_role.lambda_exec.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        Action = [
          "cognito-idp:AdminCreateUser",
          "cognito-idp:AdminGetUser"
        ]
        Resource = [aws_cognito_user_pool.main.arn]
      }
    ]
  })
}

# =============================================================================
# Lambda Functions
# =============================================================================

data "archive_file" "lambda" {
  for_each    = local.lambda_functions
  type        = "zip"
  source_dir  = "${var.lambda_source_dir}/${each.value}"
  output_path = "${path.module}/.build/${each.value}.zip"
}

resource "aws_lambda_function" "handlers" {
  for_each = local.lambda_functions

  function_name = "${local.resource_prefix}-${each.value}"
  role          = aws_iam_role.lambda_exec.arn
  handler       = "index.handler"
  runtime       = var.lambda_runtime
  memory_size   = var.lambda_memory_size
  timeout       = var.lambda_timeout

  filename         = data.archive_file.lambda[each.key].output_path
  source_code_hash = data.archive_file.lambda[each.key].output_base64sha256

  environment {
    variables = local.common_lambda_env
  }

  tags = {
    Project     = var.project_name
    Environment = var.environment
    Function    = each.value
  }
}

# =============================================================================
# API Gateway - REST API
# =============================================================================

resource "aws_api_gateway_rest_api" "main" {
  name        = "${local.resource_prefix}-api"
  description = "World Cup Bracket Prediction API"

  endpoint_configuration {
    types = ["REGIONAL"]
  }

  tags = {
    Project     = var.project_name
    Environment = var.environment
  }
}

# --- Cognito Authorizer ---

resource "aws_api_gateway_authorizer" "cognito" {
  name            = "${local.resource_prefix}-cognito-auth"
  rest_api_id     = aws_api_gateway_rest_api.main.id
  type            = "COGNITO_USER_POOLS"
  identity_source = "method.request.header.Authorization"

  provider_arns = [aws_cognito_user_pool.main.arn]
}

# =============================================================================
# API Gateway Resources - Auth Routes
# =============================================================================

# /auth
resource "aws_api_gateway_resource" "auth" {
  rest_api_id = aws_api_gateway_rest_api.main.id
  parent_id   = aws_api_gateway_rest_api.main.root_resource_id
  path_part   = "auth"
}

# /auth/google - POST (public)
resource "aws_api_gateway_resource" "auth_google" {
  rest_api_id = aws_api_gateway_rest_api.main.id
  parent_id   = aws_api_gateway_resource.auth.id
  path_part   = "google"
}

resource "aws_api_gateway_method" "auth_google_post" {
  rest_api_id   = aws_api_gateway_rest_api.main.id
  resource_id   = aws_api_gateway_resource.auth_google.id
  http_method   = "POST"
  authorization = "NONE"
}

resource "aws_api_gateway_integration" "auth_google_post" {
  rest_api_id             = aws_api_gateway_rest_api.main.id
  resource_id             = aws_api_gateway_resource.auth_google.id
  http_method             = aws_api_gateway_method.auth_google_post.http_method
  type                    = "AWS_PROXY"
  integration_http_method = "POST"
  uri                     = aws_lambda_function.handlers["auth"].invoke_arn
}

# /auth/me - GET (authenticated)
resource "aws_api_gateway_resource" "auth_me" {
  rest_api_id = aws_api_gateway_rest_api.main.id
  parent_id   = aws_api_gateway_resource.auth.id
  path_part   = "me"
}

resource "aws_api_gateway_method" "auth_me_get" {
  rest_api_id   = aws_api_gateway_rest_api.main.id
  resource_id   = aws_api_gateway_resource.auth_me.id
  http_method   = "GET"
  authorization = "COGNITO_USER_POOLS"
  authorizer_id = aws_api_gateway_authorizer.cognito.id
}

resource "aws_api_gateway_integration" "auth_me_get" {
  rest_api_id             = aws_api_gateway_rest_api.main.id
  resource_id             = aws_api_gateway_resource.auth_me.id
  http_method             = aws_api_gateway_method.auth_me_get.http_method
  type                    = "AWS_PROXY"
  integration_http_method = "POST"
  uri                     = aws_lambda_function.handlers["auth"].invoke_arn
}

# =============================================================================
# API Gateway Resources - Bracket Routes
# =============================================================================

# /brackets
resource "aws_api_gateway_resource" "brackets" {
  rest_api_id = aws_api_gateway_rest_api.main.id
  parent_id   = aws_api_gateway_rest_api.main.root_resource_id
  path_part   = "brackets"
}

# POST /brackets (authenticated)
resource "aws_api_gateway_method" "brackets_post" {
  rest_api_id   = aws_api_gateway_rest_api.main.id
  resource_id   = aws_api_gateway_resource.brackets.id
  http_method   = "POST"
  authorization = "COGNITO_USER_POOLS"
  authorizer_id = aws_api_gateway_authorizer.cognito.id
}

resource "aws_api_gateway_integration" "brackets_post" {
  rest_api_id             = aws_api_gateway_rest_api.main.id
  resource_id             = aws_api_gateway_resource.brackets.id
  http_method             = aws_api_gateway_method.brackets_post.http_method
  type                    = "AWS_PROXY"
  integration_http_method = "POST"
  uri                     = aws_lambda_function.handlers["bracket"].invoke_arn
}

# GET /brackets (authenticated)
resource "aws_api_gateway_method" "brackets_get" {
  rest_api_id   = aws_api_gateway_rest_api.main.id
  resource_id   = aws_api_gateway_resource.brackets.id
  http_method   = "GET"
  authorization = "COGNITO_USER_POOLS"
  authorizer_id = aws_api_gateway_authorizer.cognito.id
}

resource "aws_api_gateway_integration" "brackets_get" {
  rest_api_id             = aws_api_gateway_rest_api.main.id
  resource_id             = aws_api_gateway_resource.brackets.id
  http_method             = aws_api_gateway_method.brackets_get.http_method
  type                    = "AWS_PROXY"
  integration_http_method = "POST"
  uri                     = aws_lambda_function.handlers["bracket"].invoke_arn
}

# /brackets/{bracketId}
resource "aws_api_gateway_resource" "bracket" {
  rest_api_id = aws_api_gateway_rest_api.main.id
  parent_id   = aws_api_gateway_resource.brackets.id
  path_part   = "{bracketId}"
}

# GET /brackets/{bracketId} (authenticated)
resource "aws_api_gateway_method" "bracket_get" {
  rest_api_id   = aws_api_gateway_rest_api.main.id
  resource_id   = aws_api_gateway_resource.bracket.id
  http_method   = "GET"
  authorization = "COGNITO_USER_POOLS"
  authorizer_id = aws_api_gateway_authorizer.cognito.id
}

resource "aws_api_gateway_integration" "bracket_get" {
  rest_api_id             = aws_api_gateway_rest_api.main.id
  resource_id             = aws_api_gateway_resource.bracket.id
  http_method             = aws_api_gateway_method.bracket_get.http_method
  type                    = "AWS_PROXY"
  integration_http_method = "POST"
  uri                     = aws_lambda_function.handlers["bracket"].invoke_arn
}

# DELETE /brackets/{bracketId} (super_admin only)
resource "aws_api_gateway_method" "bracket_delete" {
  rest_api_id   = aws_api_gateway_rest_api.main.id
  resource_id   = aws_api_gateway_resource.bracket.id
  http_method   = "DELETE"
  authorization = "COGNITO_USER_POOLS"
  authorizer_id = aws_api_gateway_authorizer.cognito.id
}

resource "aws_api_gateway_integration" "bracket_delete" {
  rest_api_id             = aws_api_gateway_rest_api.main.id
  resource_id             = aws_api_gateway_resource.bracket.id
  http_method             = aws_api_gateway_method.bracket_delete.http_method
  type                    = "AWS_PROXY"
  integration_http_method = "POST"
  uri                     = aws_lambda_function.handlers["bracket"].invoke_arn
}

# /brackets/{bracketId}/config
resource "aws_api_gateway_resource" "bracket_config" {
  rest_api_id = aws_api_gateway_rest_api.main.id
  parent_id   = aws_api_gateway_resource.bracket.id
  path_part   = "config"
}

# PUT /brackets/{bracketId}/config (authenticated)
resource "aws_api_gateway_method" "bracket_config_put" {
  rest_api_id   = aws_api_gateway_rest_api.main.id
  resource_id   = aws_api_gateway_resource.bracket_config.id
  http_method   = "PUT"
  authorization = "COGNITO_USER_POOLS"
  authorizer_id = aws_api_gateway_authorizer.cognito.id
}

resource "aws_api_gateway_integration" "bracket_config_put" {
  rest_api_id             = aws_api_gateway_rest_api.main.id
  resource_id             = aws_api_gateway_resource.bracket_config.id
  http_method             = aws_api_gateway_method.bracket_config_put.http_method
  type                    = "AWS_PROXY"
  integration_http_method = "POST"
  uri                     = aws_lambda_function.handlers["bracket"].invoke_arn
}

# /brackets/{bracketId}/lock
resource "aws_api_gateway_resource" "bracket_lock" {
  rest_api_id = aws_api_gateway_rest_api.main.id
  parent_id   = aws_api_gateway_resource.bracket.id
  path_part   = "lock"
}

# PUT /brackets/{bracketId}/lock (authenticated)
resource "aws_api_gateway_method" "bracket_lock_put" {
  rest_api_id   = aws_api_gateway_rest_api.main.id
  resource_id   = aws_api_gateway_resource.bracket_lock.id
  http_method   = "PUT"
  authorization = "COGNITO_USER_POOLS"
  authorizer_id = aws_api_gateway_authorizer.cognito.id
}

resource "aws_api_gateway_integration" "bracket_lock_put" {
  rest_api_id             = aws_api_gateway_rest_api.main.id
  resource_id             = aws_api_gateway_resource.bracket_lock.id
  http_method             = aws_api_gateway_method.bracket_lock_put.http_method
  type                    = "AWS_PROXY"
  integration_http_method = "POST"
  uri                     = aws_lambda_function.handlers["bracket"].invoke_arn
}

# /brackets/{bracketId}/group-stage-lock
resource "aws_api_gateway_resource" "bracket_group_stage_lock" {
  rest_api_id = aws_api_gateway_rest_api.main.id
  parent_id   = aws_api_gateway_resource.bracket.id
  path_part   = "group-stage-lock"
}

# PUT /brackets/{bracketId}/group-stage-lock (authenticated)
resource "aws_api_gateway_method" "bracket_group_stage_lock_put" {
  rest_api_id   = aws_api_gateway_rest_api.main.id
  resource_id   = aws_api_gateway_resource.bracket_group_stage_lock.id
  http_method   = "PUT"
  authorization = "COGNITO_USER_POOLS"
  authorizer_id = aws_api_gateway_authorizer.cognito.id
}

resource "aws_api_gateway_integration" "bracket_group_stage_lock_put" {
  rest_api_id             = aws_api_gateway_rest_api.main.id
  resource_id             = aws_api_gateway_resource.bracket_group_stage_lock.id
  http_method             = aws_api_gateway_method.bracket_group_stage_lock_put.http_method
  type                    = "AWS_PROXY"
  integration_http_method = "POST"
  uri                     = aws_lambda_function.handlers["bracket"].invoke_arn
}

# =============================================================================
# API Gateway Resources - Invite Routes
# =============================================================================

# /brackets/{bracketId}/invites
resource "aws_api_gateway_resource" "bracket_invites" {
  rest_api_id = aws_api_gateway_rest_api.main.id
  parent_id   = aws_api_gateway_resource.bracket.id
  path_part   = "invites"
}

# POST /brackets/{bracketId}/invites (authenticated)
resource "aws_api_gateway_method" "bracket_invites_post" {
  rest_api_id   = aws_api_gateway_rest_api.main.id
  resource_id   = aws_api_gateway_resource.bracket_invites.id
  http_method   = "POST"
  authorization = "COGNITO_USER_POOLS"
  authorizer_id = aws_api_gateway_authorizer.cognito.id
}

resource "aws_api_gateway_integration" "bracket_invites_post" {
  rest_api_id             = aws_api_gateway_rest_api.main.id
  resource_id             = aws_api_gateway_resource.bracket_invites.id
  http_method             = aws_api_gateway_method.bracket_invites_post.http_method
  type                    = "AWS_PROXY"
  integration_http_method = "POST"
  uri                     = aws_lambda_function.handlers["invite"].invoke_arn
}

# /brackets/{bracketId}/participants
resource "aws_api_gateway_resource" "bracket_participants" {
  rest_api_id = aws_api_gateway_rest_api.main.id
  parent_id   = aws_api_gateway_resource.bracket.id
  path_part   = "participants"
}

# GET /brackets/{bracketId}/participants (authenticated)
resource "aws_api_gateway_method" "bracket_participants_get" {
  rest_api_id   = aws_api_gateway_rest_api.main.id
  resource_id   = aws_api_gateway_resource.bracket_participants.id
  http_method   = "GET"
  authorization = "COGNITO_USER_POOLS"
  authorizer_id = aws_api_gateway_authorizer.cognito.id
}

resource "aws_api_gateway_integration" "bracket_participants_get" {
  rest_api_id             = aws_api_gateway_rest_api.main.id
  resource_id             = aws_api_gateway_resource.bracket_participants.id
  http_method             = aws_api_gateway_method.bracket_participants_get.http_method
  type                    = "AWS_PROXY"
  integration_http_method = "POST"
  uri                     = aws_lambda_function.handlers["invite"].invoke_arn
}

# /brackets/{bracketId}/participants/{userId}
resource "aws_api_gateway_resource" "bracket_participant" {
  rest_api_id = aws_api_gateway_rest_api.main.id
  parent_id   = aws_api_gateway_resource.bracket_participants.id
  path_part   = "{userId}"
}

# /brackets/{bracketId}/participants/{userId}/status
resource "aws_api_gateway_resource" "bracket_participant_status" {
  rest_api_id = aws_api_gateway_rest_api.main.id
  parent_id   = aws_api_gateway_resource.bracket_participant.id
  path_part   = "status"
}

# PUT /brackets/{bracketId}/participants/{userId}/status (authenticated)
resource "aws_api_gateway_method" "bracket_participant_status_put" {
  rest_api_id   = aws_api_gateway_rest_api.main.id
  resource_id   = aws_api_gateway_resource.bracket_participant_status.id
  http_method   = "PUT"
  authorization = "COGNITO_USER_POOLS"
  authorizer_id = aws_api_gateway_authorizer.cognito.id
}

resource "aws_api_gateway_integration" "bracket_participant_status_put" {
  rest_api_id             = aws_api_gateway_rest_api.main.id
  resource_id             = aws_api_gateway_resource.bracket_participant_status.id
  http_method             = aws_api_gateway_method.bracket_participant_status_put.http_method
  type                    = "AWS_PROXY"
  integration_http_method = "POST"
  uri                     = aws_lambda_function.handlers["invite"].invoke_arn
}

# /brackets/{bracketId}/participants/{userId}/payment
resource "aws_api_gateway_resource" "bracket_participant_payment" {
  rest_api_id = aws_api_gateway_rest_api.main.id
  parent_id   = aws_api_gateway_resource.bracket_participant.id
  path_part   = "payment"
}

# PUT /brackets/{bracketId}/participants/{userId}/payment (authenticated)
resource "aws_api_gateway_method" "bracket_participant_payment_put" {
  rest_api_id   = aws_api_gateway_rest_api.main.id
  resource_id   = aws_api_gateway_resource.bracket_participant_payment.id
  http_method   = "PUT"
  authorization = "COGNITO_USER_POOLS"
  authorizer_id = aws_api_gateway_authorizer.cognito.id
}

resource "aws_api_gateway_integration" "bracket_participant_payment_put" {
  rest_api_id             = aws_api_gateway_rest_api.main.id
  resource_id             = aws_api_gateway_resource.bracket_participant_payment.id
  http_method             = aws_api_gateway_method.bracket_participant_payment_put.http_method
  type                    = "AWS_PROXY"
  integration_http_method = "POST"
  uri                     = aws_lambda_function.handlers["invite"].invoke_arn
}

# =============================================================================
# API Gateway Resources - Prediction Routes
# =============================================================================

# /brackets/{bracketId}/predictions
resource "aws_api_gateway_resource" "bracket_predictions" {
  rest_api_id = aws_api_gateway_rest_api.main.id
  parent_id   = aws_api_gateway_resource.bracket.id
  path_part   = "predictions"
}

# GET /brackets/{bracketId}/predictions (authenticated)
resource "aws_api_gateway_method" "bracket_predictions_get" {
  rest_api_id   = aws_api_gateway_rest_api.main.id
  resource_id   = aws_api_gateway_resource.bracket_predictions.id
  http_method   = "GET"
  authorization = "COGNITO_USER_POOLS"
  authorizer_id = aws_api_gateway_authorizer.cognito.id
}

resource "aws_api_gateway_integration" "bracket_predictions_get" {
  rest_api_id             = aws_api_gateway_rest_api.main.id
  resource_id             = aws_api_gateway_resource.bracket_predictions.id
  http_method             = aws_api_gateway_method.bracket_predictions_get.http_method
  type                    = "AWS_PROXY"
  integration_http_method = "POST"
  uri                     = aws_lambda_function.handlers["prediction"].invoke_arn
}

# PUT /brackets/{bracketId}/predictions (authenticated)
resource "aws_api_gateway_method" "bracket_predictions_put" {
  rest_api_id   = aws_api_gateway_rest_api.main.id
  resource_id   = aws_api_gateway_resource.bracket_predictions.id
  http_method   = "PUT"
  authorization = "COGNITO_USER_POOLS"
  authorizer_id = aws_api_gateway_authorizer.cognito.id
}

resource "aws_api_gateway_integration" "bracket_predictions_put" {
  rest_api_id             = aws_api_gateway_rest_api.main.id
  resource_id             = aws_api_gateway_resource.bracket_predictions.id
  http_method             = aws_api_gateway_method.bracket_predictions_put.http_method
  type                    = "AWS_PROXY"
  integration_http_method = "POST"
  uri                     = aws_lambda_function.handlers["prediction"].invoke_arn
}

# /brackets/{bracketId}/predictions/{userId}
resource "aws_api_gateway_resource" "bracket_prediction_user" {
  rest_api_id = aws_api_gateway_rest_api.main.id
  parent_id   = aws_api_gateway_resource.bracket_predictions.id
  path_part   = "{userId}"
}

# GET /brackets/{bracketId}/predictions/{userId} (authenticated)
resource "aws_api_gateway_method" "bracket_prediction_user_get" {
  rest_api_id   = aws_api_gateway_rest_api.main.id
  resource_id   = aws_api_gateway_resource.bracket_prediction_user.id
  http_method   = "GET"
  authorization = "COGNITO_USER_POOLS"
  authorizer_id = aws_api_gateway_authorizer.cognito.id
}

resource "aws_api_gateway_integration" "bracket_prediction_user_get" {
  rest_api_id             = aws_api_gateway_rest_api.main.id
  resource_id             = aws_api_gateway_resource.bracket_prediction_user.id
  http_method             = aws_api_gateway_method.bracket_prediction_user_get.http_method
  type                    = "AWS_PROXY"
  integration_http_method = "POST"
  uri                     = aws_lambda_function.handlers["prediction"].invoke_arn
}

# /brackets/{bracketId}/all-predictions
resource "aws_api_gateway_resource" "bracket_all_predictions" {
  rest_api_id = aws_api_gateway_rest_api.main.id
  parent_id   = aws_api_gateway_resource.bracket.id
  path_part   = "all-predictions"
}

# GET /brackets/{bracketId}/all-predictions (authenticated)
resource "aws_api_gateway_method" "bracket_all_predictions_get" {
  rest_api_id   = aws_api_gateway_rest_api.main.id
  resource_id   = aws_api_gateway_resource.bracket_all_predictions.id
  http_method   = "GET"
  authorization = "COGNITO_USER_POOLS"
  authorizer_id = aws_api_gateway_authorizer.cognito.id
}

resource "aws_api_gateway_integration" "bracket_all_predictions_get" {
  rest_api_id             = aws_api_gateway_rest_api.main.id
  resource_id             = aws_api_gateway_resource.bracket_all_predictions.id
  http_method             = aws_api_gateway_method.bracket_all_predictions_get.http_method
  type                    = "AWS_PROXY"
  integration_http_method = "POST"
  uri                     = aws_lambda_function.handlers["prediction"].invoke_arn
}

# =============================================================================
# API Gateway Resources - Leaderboard & Match Routes
# =============================================================================

# /brackets/{bracketId}/results
resource "aws_api_gateway_resource" "bracket_results" {
  rest_api_id = aws_api_gateway_rest_api.main.id
  parent_id   = aws_api_gateway_resource.bracket.id
  path_part   = "results"
}

# /brackets/{bracketId}/results/{matchId}
resource "aws_api_gateway_resource" "bracket_result" {
  rest_api_id = aws_api_gateway_rest_api.main.id
  parent_id   = aws_api_gateway_resource.bracket_results.id
  path_part   = "{matchId}"
}

# POST /brackets/{bracketId}/results/{matchId} (authenticated)
resource "aws_api_gateway_method" "bracket_result_post" {
  rest_api_id   = aws_api_gateway_rest_api.main.id
  resource_id   = aws_api_gateway_resource.bracket_result.id
  http_method   = "POST"
  authorization = "COGNITO_USER_POOLS"
  authorizer_id = aws_api_gateway_authorizer.cognito.id
}

resource "aws_api_gateway_integration" "bracket_result_post" {
  rest_api_id             = aws_api_gateway_rest_api.main.id
  resource_id             = aws_api_gateway_resource.bracket_result.id
  http_method             = aws_api_gateway_method.bracket_result_post.http_method
  type                    = "AWS_PROXY"
  integration_http_method = "POST"
  uri                     = aws_lambda_function.handlers["leaderboard"].invoke_arn
}

# /brackets/{bracketId}/leaderboard
resource "aws_api_gateway_resource" "bracket_leaderboard" {
  rest_api_id = aws_api_gateway_rest_api.main.id
  parent_id   = aws_api_gateway_resource.bracket.id
  path_part   = "leaderboard"
}

# GET /brackets/{bracketId}/leaderboard (authenticated)
resource "aws_api_gateway_method" "bracket_leaderboard_get" {
  rest_api_id   = aws_api_gateway_rest_api.main.id
  resource_id   = aws_api_gateway_resource.bracket_leaderboard.id
  http_method   = "GET"
  authorization = "COGNITO_USER_POOLS"
  authorizer_id = aws_api_gateway_authorizer.cognito.id
}

resource "aws_api_gateway_integration" "bracket_leaderboard_get" {
  rest_api_id             = aws_api_gateway_rest_api.main.id
  resource_id             = aws_api_gateway_resource.bracket_leaderboard.id
  http_method             = aws_api_gateway_method.bracket_leaderboard_get.http_method
  type                    = "AWS_PROXY"
  integration_http_method = "POST"
  uri                     = aws_lambda_function.handlers["leaderboard"].invoke_arn
}

# /brackets/{bracketId}/matches
resource "aws_api_gateway_resource" "bracket_matches" {
  rest_api_id = aws_api_gateway_rest_api.main.id
  parent_id   = aws_api_gateway_resource.bracket.id
  path_part   = "matches"
}

# GET /brackets/{bracketId}/matches (authenticated)
resource "aws_api_gateway_method" "bracket_matches_get" {
  rest_api_id   = aws_api_gateway_rest_api.main.id
  resource_id   = aws_api_gateway_resource.bracket_matches.id
  http_method   = "GET"
  authorization = "COGNITO_USER_POOLS"
  authorizer_id = aws_api_gateway_authorizer.cognito.id
}

resource "aws_api_gateway_integration" "bracket_matches_get" {
  rest_api_id             = aws_api_gateway_rest_api.main.id
  resource_id             = aws_api_gateway_resource.bracket_matches.id
  http_method             = aws_api_gateway_method.bracket_matches_get.http_method
  type                    = "AWS_PROXY"
  integration_http_method = "POST"
  uri                     = aws_lambda_function.handlers["leaderboard"].invoke_arn
}

# =============================================================================
# API Gateway Resources - Invite Accept Route (Public)
# =============================================================================

# /invites
resource "aws_api_gateway_resource" "invites" {
  rest_api_id = aws_api_gateway_rest_api.main.id
  parent_id   = aws_api_gateway_rest_api.main.root_resource_id
  path_part   = "invites"
}

# /invites/{token}
resource "aws_api_gateway_resource" "invite_token" {
  rest_api_id = aws_api_gateway_rest_api.main.id
  parent_id   = aws_api_gateway_resource.invites.id
  path_part   = "{token}"
}

# /invites/{token}/accept
resource "aws_api_gateway_resource" "invite_accept" {
  rest_api_id = aws_api_gateway_rest_api.main.id
  parent_id   = aws_api_gateway_resource.invite_token.id
  path_part   = "accept"
}

# POST /invites/{token}/accept (public - no authorizer)
resource "aws_api_gateway_method" "invite_accept_post" {
  rest_api_id   = aws_api_gateway_rest_api.main.id
  resource_id   = aws_api_gateway_resource.invite_accept.id
  http_method   = "POST"
  authorization = "NONE"
}

resource "aws_api_gateway_integration" "invite_accept_post" {
  rest_api_id             = aws_api_gateway_rest_api.main.id
  resource_id             = aws_api_gateway_resource.invite_accept.id
  http_method             = aws_api_gateway_method.invite_accept_post.http_method
  type                    = "AWS_PROXY"
  integration_http_method = "POST"
  uri                     = aws_lambda_function.handlers["invite"].invoke_arn
}

# =============================================================================
# API Gateway Deployment
# =============================================================================

resource "aws_api_gateway_deployment" "main" {
  rest_api_id = aws_api_gateway_rest_api.main.id

  # Redeploy when any route changes
  triggers = {
    redeployment = sha1(jsonencode([
      aws_api_gateway_resource.auth,
      aws_api_gateway_resource.auth_google,
      aws_api_gateway_resource.auth_me,
      aws_api_gateway_resource.brackets,
      aws_api_gateway_resource.bracket,
      aws_api_gateway_method.bracket_delete,
      aws_api_gateway_resource.bracket_config,
      aws_api_gateway_resource.bracket_lock,
      aws_api_gateway_resource.bracket_group_stage_lock,
      aws_api_gateway_resource.bracket_invites,
      aws_api_gateway_resource.bracket_participants,
      aws_api_gateway_resource.bracket_participant,
      aws_api_gateway_resource.bracket_participant_status,
      aws_api_gateway_resource.bracket_participant_payment,
      aws_api_gateway_resource.bracket_predictions,
      aws_api_gateway_resource.bracket_prediction_user,
      aws_api_gateway_resource.bracket_all_predictions,
      aws_api_gateway_resource.bracket_results,
      aws_api_gateway_resource.bracket_result,
      aws_api_gateway_resource.bracket_leaderboard,
      aws_api_gateway_resource.bracket_matches,
      aws_api_gateway_resource.invites,
      aws_api_gateway_resource.invite_token,
      aws_api_gateway_resource.invite_accept,
    ]))
  }

  lifecycle {
    create_before_destroy = true
  }

  depends_on = [
    aws_api_gateway_integration.auth_google_post,
    aws_api_gateway_integration.auth_me_get,
    aws_api_gateway_integration.brackets_post,
    aws_api_gateway_integration.brackets_get,
    aws_api_gateway_integration.bracket_get,
    aws_api_gateway_integration.bracket_delete,
    aws_api_gateway_integration.bracket_config_put,
    aws_api_gateway_integration.bracket_lock_put,
    aws_api_gateway_integration.bracket_group_stage_lock_put,
    aws_api_gateway_integration.bracket_invites_post,
    aws_api_gateway_integration.bracket_participants_get,
    aws_api_gateway_integration.bracket_participant_status_put,
    aws_api_gateway_integration.bracket_participant_payment_put,
    aws_api_gateway_integration.bracket_predictions_get,
    aws_api_gateway_integration.bracket_predictions_put,
    aws_api_gateway_integration.bracket_prediction_user_get,
    aws_api_gateway_integration.bracket_all_predictions_get,
    aws_api_gateway_integration.bracket_result_post,
    aws_api_gateway_integration.bracket_leaderboard_get,
    aws_api_gateway_integration.bracket_matches_get,
    aws_api_gateway_integration.invite_accept_post,
  ]
}

resource "aws_api_gateway_stage" "main" {
  deployment_id = aws_api_gateway_deployment.main.id
  rest_api_id   = aws_api_gateway_rest_api.main.id
  stage_name    = "api"

  tags = {
    Project     = var.project_name
    Environment = var.environment
  }
}

# =============================================================================
# Lambda Permissions - Allow API Gateway to invoke Lambda functions
# =============================================================================

resource "aws_lambda_permission" "api_gateway" {
  for_each = local.lambda_functions

  statement_id  = "AllowAPIGatewayInvoke-${each.value}"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.handlers[each.key].function_name
  principal     = "apigateway.amazonaws.com"
  source_arn    = "${aws_api_gateway_rest_api.main.execution_arn}/*/*"
}
