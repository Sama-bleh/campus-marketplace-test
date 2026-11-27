#!/usr/bin/env bash
# STEP 4 - Build backend/lambda.zip once and deploy it as THREE Lambda functions.
# Same zip, different SERVICE_NAME -> each function only mounts its own routes.
# Safe to run again: it updates code + settings of functions that already exist.
set -eo pipefail
source "$(dirname "$0")/config.sh"

info "Building backend/lambda.zip"
(cd "$ROOT_DIR/backend" && npm install --no-audit --no-fund >/dev/null && npm run zip)
ZIP="$ROOT_DIR/backend/lambda.zip"
[ -f "$ZIP" ] || fail "lambda.zip was not created"

for SVC in "${SERVICES[@]}"; do
  FN="$(fn_name "$SVC")"
  ROLE_ARN="arn:aws:iam::$ACCOUNT_ID:role/$(role_name "$SVC")"
  info "Lambda $FN (SERVICE_NAME=$SVC)"

  # Environment variables written as JSON (values with commas, like CORS_ORIGINS, break the short syntax).
  SECRETS_MODE="$SECRETS_MODE" SVC="$SVC" SECRET_ID="$SECRET_ID" QUEUE_NAME="$QUEUE_NAME" CORS_ORIGINS="$CORS_ORIGINS" \
  ALLOWED_EMAIL_DOMAINS="$ALLOWED_EMAIL_DOMAINS" MAX_ACTIVE_LISTINGS="$MAX_ACTIVE_LISTINGS" \
  AUTO_HIDE_REPORT_THRESHOLD="$AUTO_HIDE_REPORT_THRESHOLD" LAMBDA_AWS_ENDPOINT="$LAMBDA_AWS_ENDPOINT" \
  node -e "
    const fs = require('fs'); const e = process.env;
    const vars = {
      NODE_ENV: 'production', SERVICE_NAME: e.SVC, EVENTS_QUEUE_NAME: e.QUEUE_NAME, CORS_ORIGINS: e.CORS_ORIGINS,
      ALLOWED_EMAIL_DOMAINS: e.ALLOWED_EMAIL_DOMAINS, MAX_ACTIVE_LISTINGS: e.MAX_ACTIVE_LISTINGS,
      AUTO_HIDE_REPORT_THRESHOLD: e.AUTO_HIDE_REPORT_THRESHOLD,
    };
    if (e.LAMBDA_AWS_ENDPOINT) vars.AWS_ENDPOINT_URL = e.LAMBDA_AWS_ENDPOINT;
    if (e.SECRETS_MODE === 'env') Object.assign(vars, JSON.parse(fs.readFileSync(process.argv[1], 'utf8')));
    else vars.SECRET_ID = e.SECRET_ID;
    fs.writeFileSync(process.argv[2], JSON.stringify({ Variables: vars }, null, 2));
  " "$INFRA_DIR/secrets.json" "$BUILD_DIR/env-$SVC.json"

  if aws lambda get-function --function-name "$FN" >/dev/null 2>&1; then
    aws lambda update-function-code --function-name "$FN" --zip-file "fileb://$ZIP" >/dev/null
    aws lambda wait function-updated-v2 --function-name "$FN"
    aws lambda update-function-configuration --function-name "$FN" \
      --environment "file://$BUILD_DIR/env-$SVC.json" --timeout "$TIMEOUT" --memory-size "$MEMORY" >/dev/null
    aws lambda wait function-updated-v2 --function-name "$FN"
    ok "code and settings updated"
  else
    aws lambda create-function --function-name "$FN" --runtime "$RUNTIME" --handler "$HANDLER" \
      --role "$ROLE_ARN" --zip-file "fileb://$ZIP" --timeout "$TIMEOUT" --memory-size "$MEMORY" \
      --environment "file://$BUILD_DIR/env-$SVC.json" \
      --description "Campus Marketplace - $SVC service" >/dev/null
    aws lambda wait function-active-v2 --function-name "$FN"
    ok "created"
  fi
done

[ "$SECRETS_MODE" = "env" ] && warn "SECRETS_MODE=env: secrets are in Lambda environment variables. Use Secrets Manager when possible."
aws lambda list-functions --query "Functions[?starts_with(FunctionName,'campus-')].[FunctionName,Runtime,Handler,State]" --output table
