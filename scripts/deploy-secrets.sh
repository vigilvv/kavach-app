#!/bin/bash
# Copies the server's app config (.env.production) into AWS Parameter Store as SecureStrings
# under /kavach/prod/. Skips DEPLOY_* (laptop-only) and TUNNEL_TOKEN (Terraform owns it).
# Never prints values. Run again whenever a key changes, then scripts/deploy.sh.
#   scripts/deploy-secrets.sh [path/to/.env.production]
set -euo pipefail
. "$(dirname "$0")/lib/deploy-env.sh"
file="${1:-$REPO_ROOT/.env.production}"
[ -f "$file" ] || { echo "No $file. Copy .env.example to .env.production and fill in the real keys." >&2; exit 1; }

PARSED=$(python3 - "$file" <<'PY'
import json, re, sys
out = {}
for raw in open(sys.argv[1], encoding="utf-8"):
    line = raw.strip()
    if not line or line.startswith("#") or "=" not in line:
        continue
    key, val = line.split("=", 1)
    key, val = key.strip(), val.strip()
    if len(val) >= 2 and val[0] == val[-1] and val[0] in "'\"":
        val = val[1:-1]
    if key.startswith("DEPLOY_") or key == "TUNNEL_TOKEN":
        continue
    if not val or re.match(r"^your[-_]", val, re.I):
        continue  # unset: Parameter Store can't hold empty values; the app uses its default
    out[key] = val
problems = []
if not re.fullmatch(r"[A-Za-z0-9]{16,}", out.get("POSTGRES_PASSWORD", "")):
    problems.append("POSTGRES_PASSWORD: 16+ letters/digits (it goes into DATABASE_URL), e.g. openssl rand -hex 24")
if len(out.get("JWT_SECRET", "")) < 32:
    problems.append("JWT_SECRET: 32+ characters, fixed, so logins survive restarts (openssl rand -hex 32)")
if out.get("MOCK_PROVIDERS", "false").lower() in ("1", "true", "yes", "on"):
    problems.append("MOCK_PROVIDERS must be false on the live server")
if problems:
    sys.stderr.write("Fix .env.production first:\n  " + "\n  ".join(problems) + "\n")
    sys.exit(1)
print(json.dumps(out))
PY
)

keys=$(PARSED="$PARSED" python3 -c 'import json,os; print("\n".join(json.loads(os.environ["PARSED"])))')
tmp=$(mktemp "${TMPDIR:-/tmp}/kavach-param.XXXXXX"); chmod 600 "$tmp"; trap 'rm -f "$tmp"' EXIT
for key in $keys; do
  # Value goes through a 600 temp file, not the command line (visible in ps).
  PARSED="$PARSED" KEY="$key" python3 -c 'import json,os; v=json.loads(os.environ["PARSED"])[os.environ["KEY"]]; print(json.dumps({"Name":"/kavach/prod/"+os.environ["KEY"],"Type":"SecureString","Overwrite":True,"Value":v}))' > "$tmp"
  aws_cli ssm put-parameter --cli-input-json "file://$tmp" --output text --query Version >/dev/null
  echo "  set /kavach/prod/$key"
done

# Keys still in Parameter Store that the file no longer has (not deleted automatically).
existing=$(aws_cli ssm get-parameters-by-path --path /kavach/prod/ --query 'Parameters[].Name' --output text | tr '\t' '\n')
for name in $existing; do
  k="${name##*/}"
  [ "$k" = TUNNEL_TOKEN ] && continue
  grep -qx "$k" <<<"$keys" || echo "  note: $name is in Parameter Store but not in $(basename "$file") (delete with: aws ssm delete-parameter --name $name)"
done
echo "Done. Run scripts/deploy.sh to apply on the server."
