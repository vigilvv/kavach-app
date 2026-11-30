# Set by scripts/tf.sh from the DEPLOY_* values in .env (or put them in infra/terraform.tfvars).

variable "hostname" {
  description = "Public address of the live demo (DEPLOY_HOSTNAME), e.g. kavach-app.elsorlabs.com"
  type        = string
}

variable "cloudflare_zone" {
  description = "Cloudflare zone that holds the hostname (DEPLOY_CLOUDFLARE_ZONE)"
  type        = string
}

variable "cloudflare_api_token" {
  description = "Cloudflare deploy token: Account > Cloudflare Tunnel: Edit, Zone > DNS: Edit (DEPLOY_CLOUDFLARE_API_TOKEN)"
  type        = string
  sensitive   = true
}

variable "cloudflare_account_id" {
  description = "Cloudflare account id (CLOUDFLARE_ACCOUNT_ID)"
  type        = string
}

variable "aws_region" {
  description = "AWS region (DEPLOY_AWS_REGION)"
  type        = string
  default     = "ap-south-1"
}

variable "aws_profile" {
  description = "AWS CLI profile (DEPLOY_AWS_PROFILE)"
  type        = string
}

variable "alert_email" {
  description = "Email for AWS budget alerts (DEPLOY_ALERT_EMAIL)"
  type        = string
}

variable "git_ref" {
  description = "Branch or tag the server runs (DEPLOY_GIT_REF)"
  type        = string
  default     = "main"
}

variable "repo_url" {
  description = "Public git repository the server clones"
  type        = string
  default     = "https://github.com/vigilvv/kavach-app.git"
}

variable "instance_type" {
  description = "EC2 instance type (arm64)"
  type        = string
  default     = "t4g.small"
}

variable "monthly_budget_usd" {
  description = "AWS budget that triggers the alert emails"
  type        = number
  default     = 20
}
