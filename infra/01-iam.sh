#!/usr/bin/env bash
# STEP 1 - IAM: one execution role per Lambda function (least privilege, Lab 8 Idea 4).
#
# Each role has TWO parts:
#   - trust policy:  WHO may use the role       -> only the Lambda service
#   - inline policy: WHAT the function may do   -> write its OWN logs, read ONE secret,
#                                                  send to ONE queue. Never "Resource": "*".
# (Floci stores these but does not enforce them; real AWS enforces every line.)
set -eo pipefail
source "$(dirname "$0")/config.sh"

cat > "$BUILD_DIR/trust-policy.json" <<'EOF'
{
  "Version": "2012-10-17",
  "Statement": [{ "Effect": "Allow", "Principal": { "Service": "lambda.amazonaws.com" }, "Action": "sts:AssumeRole" }]
}
EOF

for SVC in "${SERVICES[@]}"; do
  ROLE="$(role_name "$SVC")"
  FN="$(fn_name "$SVC")"
  info "IAM role $ROLE (for $FN)"

  if aws iam get-role --role-name "$ROLE" >/dev/null 2>&1; then
    ok "role exists"
  else
    aws iam create-role --role-name "$ROLE" \
      --assume-role-policy-document "file://$BUILD_DIR/trust-policy.json" >/dev/null
    ok "role created"
  fi

  cat > "$BUILD_DIR/policy-$SVC.json" <<EOF
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "OwnLogsOnly",
      "Effect": "Allow",
      "Action": ["logs:CreateLogStream", "logs:PutLogEvents"],
      "Resource": "arn:aws:logs:$REGION:$ACCOUNT_ID:log-group:/aws/lambda/$FN:*"
    },
    {
      "Sid": "ReadAppSecretOnly",
      "Effect": "Allow",
      "Action": "secretsmanager:GetSecretValue",
      "Resource": "arn:aws:secretsmanager:$REGION:$ACCOUNT_ID:secret:$SECRET_ID-*"
    },
    {
      "Sid": "PublishEventsOnly",
      "Effect": "Allow",
      "Action": ["sqs:SendMessage", "sqs:GetQueueUrl"],
      "Resource": "arn:aws:sqs:$REGION:$ACCOUNT_ID:$QUEUE_NAME"
    }
  ]
}
EOF
  aws iam put-role-policy --role-name "$ROLE" --policy-name "$FN-policy" \
    --policy-document "file://$BUILD_DIR/policy-$SVC.json"
  ok "inline policy $FN-policy attached (logs, 1 secret, 1 queue)"
done
