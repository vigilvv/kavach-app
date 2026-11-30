#!/bin/bash
# Releases the pushed code: tells the server (via SSM Run Command, no SSH) to pull DEPLOY_GIT_REF,
# rebuild .env from Parameter Store, rebuild the containers and wait until healthy.
#   git push && scripts/deploy.sh
set -euo pipefail
. "$(dirname "$0")/lib/deploy-env.sh"

instance=$(terraform -chdir="$REPO_ROOT/infra" output -raw instance_id)
echo "Deploying to $instance ($AWS_REGION_DEPLOY)…"
cmd=$(aws_cli ssm send-command \
  --instance-ids "$instance" \
  --document-name AWS-RunShellScript \
  --comment "kavach deploy" \
  --timeout-seconds 600 \
  --parameters 'commands=["/usr/local/bin/kavach-deploy"],executionTimeout=["1800"]' \
  --query Command.CommandId --output text)

# Poll (the CLI waiter gives up after ~100 s; a rebuild takes several minutes).
for _ in $(seq 1 180); do
  sleep 10
  status=$(aws_cli ssm get-command-invocation --command-id "$cmd" --instance-id "$instance" --query Status --output text 2>/dev/null || echo Pending)
  case "$status" in
    Pending|InProgress|Delayed) printf '.' ;;
    *) break ;;
  esac
done
echo
aws_cli ssm get-command-invocation --command-id "$cmd" --instance-id "$instance" --query StandardOutputContent --output text | tail -n 25
if [ "$status" != Success ]; then
  echo "--- errors ---" >&2
  aws_cli ssm get-command-invocation --command-id "$cmd" --instance-id "$instance" --query StandardErrorContent --output text | tail -n 25 >&2
  echo "Deploy finished with status: $status" >&2
  exit 1
fi
echo "Live: https://$(env_get DEPLOY_HOSTNAME)"
