#!/bin/bash
# Runs terraform in infra/ with inputs from the DEPLOY_* values in .env.
#   scripts/tf.sh init | plan | apply | output | destroy
set -euo pipefail
. "$(dirname "$0")/lib/deploy-env.sh"

export TF_VAR_hostname; TF_VAR_hostname=$(env_need DEPLOY_HOSTNAME)
export TF_VAR_cloudflare_zone; TF_VAR_cloudflare_zone=$(env_need DEPLOY_CLOUDFLARE_ZONE)
export TF_VAR_cloudflare_api_token; TF_VAR_cloudflare_api_token=$(env_need DEPLOY_CLOUDFLARE_API_TOKEN)
export TF_VAR_cloudflare_account_id; TF_VAR_cloudflare_account_id=$(env_need CLOUDFLARE_ACCOUNT_ID)
export TF_VAR_aws_region="$AWS_REGION_DEPLOY"
export TF_VAR_aws_profile; TF_VAR_aws_profile=$(env_need DEPLOY_AWS_PROFILE)
export TF_VAR_alert_email; TF_VAR_alert_email=$(env_need DEPLOY_ALERT_EMAIL)
export TF_VAR_git_ref; TF_VAR_git_ref=$(env_get DEPLOY_GIT_REF main)

exec terraform -chdir="$REPO_ROOT/infra" "$@"
