#!/usr/bin/env bash
# STEP 5 - API Gateway HTTP API (v2): the single public "front door" (Lab 7, Part 3).
#   - one integration per Lambda function
#   - one route per endpoint, pointing at the function that owns it
#   - every other method/path is answered 404 by API Gateway itself (our code never runs)
# Git Bash only: Floci Dash cannot show HTTP APIs (Lab 7 note). Safe to run again.
set -eo pipefail
source "$(dirname "$0")/config.sh"

# ----- the API contract: "METHOD /path" per service -----
ROUTES_accounts=(
  "GET /api/health" "GET /api/health/db"
  "POST /api/auth/register" "POST /api/auth/login"
  "GET /api/users/me" "PATCH /api/users/me" "PATCH /api/users/me/password"
  "GET /api/admin/stats" "GET /api/admin/reports" "PATCH /api/admin/reports/{id}"
  "GET /api/admin/users" "PATCH /api/admin/users/{id}/status"
)
ROUTES_listings=(
  "GET /api/listings" "POST /api/listings" "GET /api/listings/mine"
  "GET /api/listings/{id}" "PUT /api/listings/{id}" "DELETE /api/listings/{id}"
  "PATCH /api/listings/{id}/status" "POST /api/uploads/signatures"
)
ROUTES_requests=(
  "POST /api/requests" "GET /api/requests" "GET /api/requests/{id}" "PATCH /api/requests/{id}/status"
  "GET /api/requests/{id}/messages" "POST /api/requests/{id}/messages" "POST /api/reports"
)

info "HTTP API $API_NAME"
API_ID=$(aws apigatewayv2 get-apis --query "Items[?Name=='$API_NAME'].ApiId | [0]" --output text)
if [ -z "$API_ID" ] || [ "$API_ID" = "None" ]; then
  API_ID=$(aws apigatewayv2 create-api --name "$API_NAME" --protocol-type HTTP --query ApiId --output text)
  ok "created $API_ID"
else
  ok "exists $API_ID"
fi
remember API_ID "$API_ID"

EXISTING_ROUTES=$(aws apigatewayv2 get-routes --api-id "$API_ID" --query "Items[].RouteKey" --output text | tr '\t' '\n')

for SVC in "${SERVICES[@]}"; do
  FN="$(fn_name "$SVC")"
  FN_ARN="arn:aws:lambda:$REGION:$ACCOUNT_ID:function:$FN"
  info "Integration + routes for $FN"

  INTEGRATION_ID=$(aws apigatewayv2 get-integrations --api-id "$API_ID" \
    --query "Items[?IntegrationUri=='$FN_ARN'].IntegrationId | [0]" --output text)
  if [ -z "$INTEGRATION_ID" ] || [ "$INTEGRATION_ID" = "None" ]; then
    INTEGRATION_ID=$(aws apigatewayv2 create-integration --api-id "$API_ID" \
      --integration-type AWS_PROXY --payload-format-version 2.0 \
      --integration-uri "$FN_ARN" --query IntegrationId --output text)
  fi
  ok "integration $INTEGRATION_ID"

  # Routes + one OPTIONS route per path (the browser's CORS preflight, answered by Express cors()).
  declare -n LIST="ROUTES_$SVC"
  ALL=("${LIST[@]}")
  for R in "${LIST[@]}"; do ALL+=("OPTIONS ${R#* }"); done
  while IFS= read -r ROUTE; do
    if grep -qxF "$ROUTE" <<< "$EXISTING_ROUTES"; then continue; fi   # already there: skip
    aws apigatewayv2 create-route --api-id "$API_ID" --route-key "$ROUTE" \
      --target "integrations/$INTEGRATION_ID" >/dev/null
    echo "    + $ROUTE"
  done < <(printf '%s\n' "${ALL[@]}" | sort -u)
  unset -n LIST

  # Resource policy ON the function: only THIS API may invoke it (Lab 7, Step 5).
  aws lambda add-permission --function-name "$FN" --statement-id apigw-invoke \
    --action lambda:InvokeFunction --principal apigateway.amazonaws.com \
    --source-arn "arn:aws:execute-api:$REGION:$ACCOUNT_ID:$API_ID/*" >/dev/null 2>&1 \
    && ok "invoke permission added" || ok "invoke permission already exists"
done

info "Stage \$default (auto-deploy)"
aws apigatewayv2 create-stage --api-id "$API_ID" --stage-name '$default' --auto-deploy >/dev/null 2>&1 \
  && ok "created" || ok "already exists"

# On Floci we build the address ourselves (Lab 7 red box). On real AWS use the ApiEndpoint value.
API_URL="http://$API_ID.execute-api.localhost.floci.io:4566"
remember API_URL "$API_URL"

aws apigatewayv2 get-routes --api-id "$API_ID" --query "length(Items)" --output text | xargs echo "  total routes:"
echo
ok "API URL: $API_URL"
echo "  Test it now in the browser:  $API_URL/api/health   and   $API_URL/api/health/db"
