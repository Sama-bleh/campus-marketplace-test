#!/usr/bin/env bash
# Runs steps 1-6 in order. Floci must be running first:
#   docker compose -f infra/floci/docker-compose.yml up -d
set -eo pipefail
DIR="$(dirname "$0")"
source "$DIR/config.sh"

aws sts get-caller-identity --query Account --output text >/dev/null 2>&1 \
  || fail "The AWS CLI cannot reach Floci. Is Docker Desktop running and Floci started? Is the 'floci' profile configured?"

bash "$DIR/01-iam.sh"
bash "$DIR/02-secrets.sh"
bash "$DIR/03-sqs-logs.sh"
bash "$DIR/04-lambdas.sh"
bash "$DIR/05-api-gateway.sh"
bash "$DIR/06-frontend.sh"
bash "$DIR/check.sh"
