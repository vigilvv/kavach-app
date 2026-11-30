#!/bin/bash
# Runs ON THE SERVER as root (first boot, then via scripts/deploy.sh → /usr/local/bin/kavach-deploy).
# Builds .env and tunnel.env from Parameter Store, rebuilds the containers, waits for the app to be healthy.
set -euo pipefail
. /etc/kavach/deploy.env
cd /opt/kavach

# App keys and POSTGRES_PASSWORD → .env; TUNNEL_TOKEN → tunnel.env (cloudflared only). Mode 600.
umask 077
params=$(aws ssm get-parameters-by-path --region "$AWS_REGION" --path /kavach/prod/ --with-decryption --output json)
PARAMS="$params" python3 - <<'PY'
import json, os
items = json.loads(os.environ["PARAMS"])["Parameters"]
def line(key, value):
    # Single quotes: compose takes the value literally (no $ interpolation, # is not a comment).
    if "'" not in value and "\n" not in value:
        return f"{key}='{value}'\n"
    return key + "=" + json.dumps(value) + "\n"
app, tunnel = [], []
for p in sorted(items, key=lambda p: p["Name"]):
    key = p["Name"].rsplit("/", 1)[-1]
    (tunnel if key == "TUNNEL_TOKEN" else app).append(line(key, p["Value"]))
open(".env", "w").writelines(app)
open("tunnel.env", "w").writelines(tunnel)
print(f"Wrote .env ({len(app)} keys) and tunnel.env ({len(tunnel)} key)")
PY
grep -q '^POSTGRES_PASSWORD=' .env || { echo "POSTGRES_PASSWORD missing in Parameter Store (run scripts/deploy-secrets.sh)" >&2; exit 1; }
grep -q '^TUNNEL_TOKEN=' tunnel.env || { echo "TUNNEL_TOKEN missing in Parameter Store (terraform apply writes it)" >&2; exit 1; }

compose() { docker compose -f docker-compose.yml -f docker-compose.prod.yml "$@"; }
compose up -d --build --remove-orphans
docker image prune -f

# Wait for the app's own healthcheck (/api/health, see Dockerfile).
for _ in $(seq 1 60); do
  status=$(docker inspect --format '{{.State.Health.Status}}' "$(compose ps -q app)" 2>/dev/null || echo starting)
  if [ "$status" = healthy ]; then
    compose ps
    echo "Kavach is healthy."
    exit 0
  fi
  sleep 5
done
compose ps
compose logs --tail 50 app
echo "App did not become healthy within 5 minutes." >&2
exit 1
