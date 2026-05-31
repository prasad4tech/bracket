#!/bin/bash
# Deploy the React SPA to S3 and invalidate CloudFront cache.
# Usage: ./scripts/deploy-frontend.sh
#
# Prerequisites:
#   - AWS CLI configured with correct profile
#   - Terraform outputs available (run from repo root)
#   - packages/frontend/.env.production configured
set -e

echo "📦 Fetching deployment info from Terraform..."
cd infra
S3_BUCKET=$(terraform output -raw s3_bucket_name)
CF_DISTRIBUTION=$(terraform output -raw cloudfront_distribution_id 2>/dev/null || echo "")
cd ..

if [ -z "$S3_BUCKET" ]; then
  echo "❌ Could not get S3 bucket name from Terraform outputs."
  echo "   Make sure you've run 'terraform apply' first."
  exit 1
fi

echo "   S3 Bucket: $S3_BUCKET"
echo "   CloudFront: ${CF_DISTRIBUTION:-not found}"

echo ""
echo "🔨 Building frontend..."
cd packages/frontend
npm run build
cd ../..

echo ""
echo "🚀 Uploading to S3..."
aws s3 sync packages/frontend/dist/ "s3://$S3_BUCKET" \
  --delete \
  --cache-control "max-age=31536000,immutable" \
  --exclude "index.html"

# Upload index.html with no-cache (so CloudFront always fetches the latest)
aws s3 cp packages/frontend/dist/index.html "s3://$S3_BUCKET/index.html" \
  --cache-control "no-cache"

echo "   ✅ Upload complete"

if [ -n "$CF_DISTRIBUTION" ]; then
  echo ""
  echo "🔄 Invalidating CloudFront cache..."
  aws cloudfront create-invalidation \
    --distribution-id "$CF_DISTRIBUTION" \
    --paths "/*" \
    --query 'Invalidation.Id' \
    --output text
  echo "   ✅ Invalidation created"
fi

echo ""
echo "✅ Deploy complete!"
if [ -n "$CF_DISTRIBUTION" ]; then
  CF_DOMAIN=$(cd infra && terraform output -raw cloudfront_domain 2>/dev/null || echo "")
  if [ -n "$CF_DOMAIN" ]; then
    echo "   🌐 https://$CF_DOMAIN"
  fi
fi
