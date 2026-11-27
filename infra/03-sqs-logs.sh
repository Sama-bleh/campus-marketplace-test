#!/usr/bin/env bash
# STEP 3 - SQS event queue (+ dead-letter queue) and CloudWatch log groups.
set -eo pipefail
source "$(dirname "$0")/config.sh"

info "SQS dead-letter queue $DLQ_NAME"
DLQ_URL=$(aws sqs create-queue --queue-name "$DLQ_NAME" --query QueueUrl --output text)
DLQ_ARN=$(aws sqs get-queue-attributes --queue-url "$DLQ_URL" --attribute-names QueueArn --query Attributes.QueueArn --output text)
ok "$DLQ_ARN"

info "SQS queue $QUEUE_NAME (messages kept 4 days; after 5 failed reads -> DLQ)"
cat > "$BUILD_DIR/queue-attributes.json" <<EOF
{
  "MessageRetentionPeriod": "345600",
  "RedrivePolicy": "{\"deadLetterTargetArn\":\"$DLQ_ARN\",\"maxReceiveCount\":\"5\"}"
}
EOF
QUEUE_URL=$(aws sqs create-queue --queue-name "$QUEUE_NAME" --attributes "file://$BUILD_DIR/queue-attributes.json" --query QueueUrl --output text)
ok "$QUEUE_URL"
remember QUEUE_URL "$QUEUE_URL"

for SVC in "${SERVICES[@]}"; do
  GROUP="/aws/lambda/$(fn_name "$SVC")"
  info "CloudWatch log group $GROUP"
  aws logs create-log-group --log-group-name "$GROUP" 2>/dev/null && ok "created" || ok "already exists"
  # Cost + privacy habit: do not keep logs forever.
  aws logs put-retention-policy --log-group-name "$GROUP" --retention-in-days "$LOG_RETENTION_DAYS" 2>/dev/null \
    && ok "retention $LOG_RETENTION_DAYS days" || warn "retention not supported by this Floci version (fine)"
done
