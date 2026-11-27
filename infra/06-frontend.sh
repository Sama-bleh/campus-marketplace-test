#!/usr/bin/env bash
# STEP 6 - Build the React app with the API Gateway address and publish it on S3 (Lab 7, Part 4).
set -eo pipefail
source "$(dirname "$0")/config.sh"
[ -n "$API_URL" ] || fail "API_URL unknown. Run infra/05-api-gateway.sh first."

info "Writing frontend/.env.production (public values only)"
cat > "$ROOT_DIR/frontend/.env.production" <<EOF
VITE_API_BASE_URL=$API_URL
VITE_TURNSTILE_SITE_KEY=1x00000000000000000000AA
EOF
ok "VITE_API_BASE_URL=$API_URL"

info "Building the React app (npm run build -> frontend/dist)"
(cd "$ROOT_DIR/frontend" && npm install --no-audit --no-fund >/dev/null && npm run build)

info "S3 bucket $WEB_BUCKET"
aws s3 mb "s3://$WEB_BUCKET" >/dev/null 2>&1 && ok "created" || ok "already exists"

info "Uploading dist/ (only the built website: no source code, no .env)"
# --delete removes old hashed files from earlier builds
aws s3 sync "$ROOT_DIR/frontend/dist" "s3://$WEB_BUCKET" --delete >/dev/null
# Make sure the browser gets the right file types (Windows sometimes guesses wrong - Lab 7 tip)
aws s3 cp "$ROOT_DIR/frontend/dist/index.html" "s3://$WEB_BUCKET/index.html" --content-type "text/html" --cache-control "no-cache" >/dev/null
aws s3 cp "$ROOT_DIR/frontend/dist/assets" "s3://$WEB_BUCKET/assets" --recursive --exclude "*" --include "*.js" --content-type "text/javascript" >/dev/null
aws s3 cp "$ROOT_DIR/frontend/dist/assets" "s3://$WEB_BUCKET/assets" --recursive --exclude "*" --include "*.css" --content-type "text/css" >/dev/null
aws s3 ls "s3://$WEB_BUCKET" --recursive

WEBSITE_URL="$WEBSITE_ORIGIN/$WEB_BUCKET/index.html"
remember WEBSITE_URL "$WEBSITE_URL"
echo
ok "Website: $WEBSITE_URL   (type localhost, not 127.0.0.1; press Ctrl+F5 after a new upload)"
