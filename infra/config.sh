#!/usr/bin/env bash
# =====================================================================
# Shared settings for every infra script. Every script starts with:
#     source "$(dirname "$0")/config.sh"
# Change names HERE only, never inside the other scripts.
# =====================================================================

# Same two lines as Lab 7, Part 1
export AWS_PROFILE="${AWS_PROFILE:-floci}"   # the profile that points the AWS CLI at Floci
export MSYS_NO_PATHCONV=1                     # stop Git Bash turning /api/... into C:/Program Files/Git/api/...
export AWS_PAGER=""                           # never open "less" for long outputs

REGION="us-east-1"
ACCOUNT_ID="000000000000"                     # Floci's fake account. On real AWS: aws sts get-caller-identity
PROJECT="campus-marketplace"

# --- one Lambda function per service (each student owns one) ---
SERVICES=(accounts listings requests)
fn_name()   { echo "campus-$1-api"; }             # campus-accounts-api ...
role_name() { echo "campus-$1-lambda-role"; }      # one IAM role per function = least privilege
RUNTIME="nodejs24.x"                               # Lab 6/7 used Node.js 24 on Floci. Real AWS: nodejs22.x is safe too.
HANDLER="src/lambda.handler"
MEMORY=512
TIMEOUT=15

# --- other AWS resources ---
SECRET_ID="$PROJECT/config"                         # Secrets Manager (like Lab 8's social-app/config)
QUEUE_NAME="$PROJECT-events"                        # SQS queue for business events
DLQ_NAME="$PROJECT-events-dlq"                      # dead-letter queue for messages that keep failing
API_NAME="$PROJECT-http-api"                        # API Gateway HTTP API (v2), like Lab 7
WEB_BUCKET="$PROJECT-web"                           # S3 bucket for the React build. Real AWS: must be globally unique
LOG_RETENTION_DAYS=14

# Where the website will be opened from (CORS allow-list for the API)
WEBSITE_ORIGIN="http://localhost:4566"
CORS_ORIGINS="http://localhost:5173,$WEBSITE_ORIGIN"

# Non-secret application settings (become Lambda environment variables)
ALLOWED_EMAIL_DOMAINS="bue.edu.eg"
MAX_ACTIVE_LISTINGS=10
AUTO_HIDE_REPORT_THRESHOLD=3

# How Lambda gets its secrets:
#   secretsmanager = read from AWS Secrets Manager at cold start (recommended, +1 AWS service)
#   env            = copy them into Lambda environment variables (fallback if Secrets Manager
#                    cannot be reached from inside Floci's Lambda containers)
SECRETS_MODE="${SECRETS_MODE:-secretsmanager}"

# If the AWS SDK inside Lambda cannot find Floci (SQS / Secrets Manager calls time out),
# set the address Floci uses INSIDE Docker here (check your Lab 6/7 project), e.g.
#   LAMBDA_AWS_ENDPOINT="http://floci:4566"
LAMBDA_AWS_ENDPOINT="${LAMBDA_AWS_ENDPOINT:-}"

# --- paths ---
# "pwd -W" gives C:/Users/... in Git Bash. The AWS CLI is a Windows program and cannot
# read Git Bash paths like /c/Users/... (because MSYS_NO_PATHCONV=1 stops the conversion).
winpwd() { pwd -W 2>/dev/null || pwd; }
INFRA_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && winpwd)"
ROOT_DIR="$(cd "$INFRA_DIR/.." && winpwd)"
BUILD_DIR="$INFRA_DIR/.build"            # generated JSON files (git-ignored)
VARS_FILE="$INFRA_DIR/.build/vars.sh"    # remembers API_ID / API_URL between scripts
mkdir -p "$BUILD_DIR"
[ -f "$VARS_FILE" ] && source "$VARS_FILE"

# --- small helpers ---
info() { printf '\033[36m==> %s\033[0m\n' "$*"; }
ok()   { printf '\033[32m  OK  %s\033[0m\n' "$*"; }
warn() { printf '\033[33m  WARN %s\033[0m\n' "$*"; }
fail() { printf '\033[31m  FAIL %s\033[0m\n' "$*"; exit 1; }
remember() { grep -v "^$1=" "$VARS_FILE" 2>/dev/null > "$VARS_FILE.tmp" || true; echo "$1=\"$2\"" >> "$VARS_FILE.tmp"; mv "$VARS_FILE.tmp" "$VARS_FILE"; export "$1=$2"; }
