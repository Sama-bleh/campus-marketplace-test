#!/usr/bin/env bash
# Deletes everything the scripts created (use on real AWS so nothing keeps costing money).
source "$(dirname "$0")/config.sh"
read -r -p "Delete ALL Campus Marketplace cloud resources in profile '$AWS_PROFILE'? Type yes: " ANSWER
[ "$ANSWER" = "yes" ] || exit 0
[ -n "$API_ID" ] && aws apigatewayv2 delete-api --api-id "$API_ID" && ok "API deleted"
for SVC in "${SERVICES[@]}"; do
  aws lambda delete-function --function-name "$(fn_name "$SVC")" 2>/dev/null && ok "function $(fn_name "$SVC") deleted"
  aws iam delete-role-policy --role-name "$(role_name "$SVC")" --policy-name "$(fn_name "$SVC")-policy" 2>/dev/null
  aws iam delete-role --role-name "$(role_name "$SVC")" 2>/dev/null && ok "role $(role_name "$SVC") deleted"
done
aws s3 rb "s3://$WEB_BUCKET" --force 2>/dev/null && ok "bucket deleted"
for Q in "$QUEUE_NAME" "$DLQ_NAME"; do
  URL=$(aws sqs get-queue-url --queue-name "$Q" --query QueueUrl --output text 2>/dev/null) && aws sqs delete-queue --queue-url "$URL" && ok "queue $Q deleted"
done
aws secretsmanager delete-secret --secret-id "$SECRET_ID" --force-delete-without-recovery 2>/dev/null && ok "secret deleted"
rm -f "$VARS_FILE"
