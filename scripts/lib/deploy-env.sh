# Shared by the laptop-side deploy scripts. Reads DEPLOY_* values from .env without `source`-ing it
# (values may contain characters the shell would interpret). Never prints values.
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"

# env_get KEY [default]: value from the environment, else from .env, else the default.
env_get() {
  local key="$1" def="${2-}" val
  if [ -n "${!key-}" ]; then printf '%s' "${!key}"; return; fi
  if [ -f "$REPO_ROOT/.env" ]; then
    val=$(grep -E "^${key}=" "$REPO_ROOT/.env" | tail -n1 | cut -d= -f2-)
    val="${val%\"}"; val="${val#\"}"; val="${val%\'}"; val="${val#\'}"
    if [ -n "$val" ]; then printf '%s' "$val"; return; fi
  fi
  printf '%s' "$def"
}

# env_need KEY: like env_get, but stops with a message when the value is missing.
env_need() {
  local v; v=$(env_get "$1")
  if [ -z "$v" ] || [[ "$v" == your-* ]]; then echo "Set $1 in .env (the DEPLOY_* settings are listed in the deployment notes)" >&2; exit 1; fi
  printf '%s' "$v"
}

AWS_REGION_DEPLOY=$(env_get DEPLOY_AWS_REGION ap-south-1)
AWS_PROFILE_DEPLOY=$(env_get DEPLOY_AWS_PROFILE)
aws_cli() {
  if [ -n "$AWS_PROFILE_DEPLOY" ]; then aws --region "$AWS_REGION_DEPLOY" --profile "$AWS_PROFILE_DEPLOY" "$@"
  else aws --region "$AWS_REGION_DEPLOY" "$@"; fi
}
