# infra/ (parked)

**Not in use.** This Terraform (AWS EC2 + Cloudflare Tunnel) and the scripts in `scripts/` (`tf.sh`,
`deploy-secrets.sh`, `deploy.sh`, `server-deploy.sh`) automate the live-demo deployment. They are written but
parked: the live demo is currently deployed by hand. Don't run them until the project owner decides to switch.

Not yet run: `terraform validate` and the provider lock file (`.terraform.lock.hcl`).
Its `DEPLOY_*` settings are left out of `.env.example` while it is parked.
