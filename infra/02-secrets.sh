#!/usr/bin/env bash
# STEP 2 - Secrets Manager: store DATABASE_URL, JWT_SECRET, Cloudinary and Turnstile keys.
# Reads infra/secrets.json (git-ignored!). Create it from infra/secrets.example.json first.
set -eo pipefail
source "$(dirname "$0")/config.sh"

SECRETS_FILE="$INFRA_DIR/secrets.json"
[ -f "$SECRETS_FILE" ] || fail "infra/secrets.json not found. Copy infra/secrets.example.json to infra/secrets.json and fill in your real values."
node -e "JSON.parse(require('fs').readFileSync(process.argv[1],'utf8'))" "$SECRETS_FILE" \
  || fail "infra/secrets.json is not valid JSON"
grep -q "USER:PASSWORD" "$SECRETS_FILE" && fail "infra/secrets.json still has the example DATABASE_URL"

info "Secrets Manager secret $SECRET_ID"
if aws secretsmanager describe-secret --secret-id "$SECRET_ID" >/dev/null 2>&1; then
  aws secretsmanager put-secret-value --secret-id "$SECRET_ID" --secret-string "file://$SECRETS_FILE" >/dev/null
  ok "secret updated (new version)"
else
  aws secretsmanager create-secret --name "$SECRET_ID" \
    --description "Campus Marketplace API secrets" --secret-string "file://$SECRETS_FILE" >/dev/null
  ok "secret created"
fi
# Show only the KEY NAMES as evidence, never the values.
aws secretsmanager get-secret-value --secret-id "$SECRET_ID" --query SecretString --output text \
  | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>console.log('  keys:', Object.keys(JSON.parse(s)).join(', ')))"
