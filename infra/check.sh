#!/usr/bin/env bash
# Checks the deployment like Lab 7's check-lab7.sh. Paste the output into the report as evidence.
source "$(dirname "$0")/config.sh"
PASS=0; FAILED=0
check() { if [ "$2" = "$3" ]; then printf '  \033[32mPASS\033[0m %s\n' "$1"; PASS=$((PASS+1)); else printf '  \033[31mFAIL\033[0m %s (expected %s, got %s)\n' "$1" "$2" "$3"; [ -n "$4" ] && echo "       fix: $4"; FAILED=$((FAILED+1)); fi; }
code() { curl -s -o /dev/null -w "%{http_code}" "$@"; }

[ -n "$API_URL" ] || fail "API_URL unknown: run infra/05-api-gateway.sh"
info "Cloud resources"
for SVC in "${SERVICES[@]}"; do
  check "Lambda $(fn_name "$SVC") is Active" "Active" \
    "$(aws lambda get-function --function-name "$(fn_name "$SVC")" --query Configuration.State --output text 2>/dev/null)" "bash infra/04-lambdas.sh"
done
check "SQS queue $QUEUE_NAME exists" "0" "$(aws sqs get-queue-url --queue-name "$QUEUE_NAME" >/dev/null 2>&1; echo $?)" "bash infra/03-sqs-logs.sh"
check "Secret $SECRET_ID exists" "0" "$(aws secretsmanager describe-secret --secret-id "$SECRET_ID" >/dev/null 2>&1; echo $?)" "bash infra/02-secrets.sh"

info "API ($API_URL)"
check "T1 GET /api/health answers 200" "200" "$(code "$API_URL/api/health")" "aws logs tail /aws/lambda/campus-accounts-api --since 10m"
curl -s "$API_URL/api/health" | grep -q '"runtime":"lambda"' && check "T1 runtime is lambda" ok ok || check "T1 runtime is lambda" lambda other
check "T2 GET /api/health/db reaches Neon" "200" "$(code "$API_URL/api/health/db")" "DATABASE_URL wrong, or Lambda has no internet / cannot read the secret (see logs)"
check "T3 GET /api/listings without token = 401" "401" "$(code "$API_URL/api/listings")" "aws logs tail /aws/lambda/campus-listings-api --since 10m"
check "T4 GET /api/requests without token = 401" "401" "$(code "$API_URL/api/requests")" "aws logs tail /aws/lambda/campus-requests-api --since 10m"
check "T5 POST /api/auth/login with bad body = 400" "400" "$(code -X POST -H 'Content-Type: application/json' -d '{"email":"x"}' "$API_URL/api/auth/login")"
check "T6 DELETE /api/users/me = 404 from API Gateway (no such route)" "404" "$(code -X DELETE "$API_URL/api/users/me")"
ALLOW=$(curl -s -o /dev/null -D - -X OPTIONS -H "Origin: $WEBSITE_ORIGIN" -H "Access-Control-Request-Method: POST" "$API_URL/api/listings" | tr -d '\r' | grep -i '^access-control-allow-origin' | cut -d' ' -f2)
check "T7 CORS allows the website origin" "$WEBSITE_ORIGIN" "$ALLOW" "CORS_ORIGINS in infra/config.sh, then bash infra/04-lambdas.sh"
EVIL=$(curl -s -o /dev/null -D - -X OPTIONS -H "Origin: http://evil.example" -H "Access-Control-Request-Method: POST" "$API_URL/api/listings" | tr -d '\r' | grep -ic '^access-control-allow-origin')
check "T8 CORS refuses another origin" "0" "$EVIL"

info "Website"
if [ -n "$WEBSITE_URL" ]; then
  check "W1 index.html is served from S3" "200" "$(code "$WEBSITE_URL")" "bash infra/06-frontend.sh"
  check "W2 no .env in the bucket" "404" "$(code "$WEBSITE_ORIGIN/$WEB_BUCKET/.env")"
else
  echo "  (skipped: run infra/06-frontend.sh)"
fi
echo; echo "Result: $PASS passed, $FAILED failed"
[ "$FAILED" -eq 0 ]
