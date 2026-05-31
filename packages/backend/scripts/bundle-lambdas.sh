#!/bin/bash
# Bundle each Lambda handler into its own directory under dist/
# Each gets a single index.js file with all dependencies bundled (except AWS SDK)
set -e

HANDLERS="auth bracket prediction leaderboard invite"
DIST_DIR="dist"

rm -rf "$DIST_DIR"

for handler in $HANDLERS; do
  echo "Bundling $handler..."
  mkdir -p "$DIST_DIR/$handler"
  npx esbuild "src/handlers/$handler.ts" \
    --bundle \
    --platform=node \
    --target=node20 \
    --outfile="$DIST_DIR/$handler/index.js" \
    --external:@aws-sdk/* \
    --external:aws-sdk
done

# Copy tournament data into each handler that needs it (leaderboard uses matches)
for handler in leaderboard prediction; do
  mkdir -p "$DIST_DIR/$handler/data"
  cp ../shared/src/data/worldcup.json "$DIST_DIR/$handler/data/" 2>/dev/null || true
  cp ../shared/src/data/worldcup.teams_meta.json "$DIST_DIR/$handler/data/" 2>/dev/null || true
done

echo "Done! Bundled $HANDLERS into $DIST_DIR/"
