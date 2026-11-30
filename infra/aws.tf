# One EC2 server running the same docker compose as the judges, plus cloudflared.
# No inbound ports: traffic arrives through the Cloudflare Tunnel, shell access through Session Manager.

data "aws_caller_identity" "current" {}

data "aws_ssm_parameter" "ubuntu_ami" {
  name = "/aws/service/canonical/ubuntu/server/24.04/stable/current/arm64/hvm/ebs-gp3/ami-id"
}

data "aws_vpc" "default" {
  default = true
}

data "aws_subnets" "default" {
  filter {
    name   = "vpc-id"
    values = [data.aws_vpc.default.id]
  }
  filter {
    name   = "default-for-az"
    values = ["true"]
  }
}

resource "aws_security_group" "server" {
  name        = "kavach-server"
  description = "Kavach: no inbound, all outbound"
  vpc_id      = data.aws_vpc.default.id
}

resource "aws_vpc_security_group_egress_rule" "all_ipv4" {
  security_group_id = aws_security_group.server.id
  ip_protocol       = "-1"
  cidr_ipv4         = "0.0.0.0/0"
}

# --- IAM: Session Manager + read the app's keys from Parameter Store ---

data "aws_iam_policy_document" "ec2_assume" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["ec2.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "server" {
  name               = "kavach-server"
  assume_role_policy = data.aws_iam_policy_document.ec2_assume.json
}

resource "aws_iam_role_policy_attachment" "ssm_core" {
  role       = aws_iam_role.server.name
  policy_arn = "arn:aws:iam::aws:policy/AmazonSSMManagedInstanceCore"
}

locals {
  param_path = "/kavach/prod"
  param_arn  = "arn:aws:ssm:${var.aws_region}:${data.aws_caller_identity.current.account_id}:parameter${local.param_path}"
}

# SecureStrings use the AWS-managed aws/ssm key, which every principal in the account may
# decrypt with, so no kms:Decrypt grant is needed (AWS docs: sysman-paramstore-access).
data "aws_iam_policy_document" "read_params" {
  statement {
    actions   = ["ssm:GetParametersByPath", "ssm:GetParameter", "ssm:GetParameters"]
    resources = [local.param_arn, "${local.param_arn}/*"]
  }
}

resource "aws_iam_role_policy" "read_params" {
  name   = "kavach-read-prod-params"
  role   = aws_iam_role.server.id
  policy = data.aws_iam_policy_document.read_params.json
}

resource "aws_iam_instance_profile" "server" {
  name = "kavach-server"
  role = aws_iam_role.server.name
}

# --- Tunnel token: written by Terraform, read by the server on each deploy ---

resource "aws_ssm_parameter" "tunnel_token" {
  name  = "${local.param_path}/TUNNEL_TOKEN"
  type  = "SecureString"
  value = data.cloudflare_zero_trust_tunnel_cloudflared_token.app.token
}

# --- The server ---

resource "aws_instance" "server" {
  ami                    = data.aws_ssm_parameter.ubuntu_ami.insecure_value
  instance_type          = var.instance_type
  subnet_id              = sort(data.aws_subnets.default.ids)[0]
  vpc_security_group_ids = [aws_security_group.server.id]
  iam_instance_profile   = aws_iam_instance_profile.server.name

  # Public IPv4 kept on purpose: api.elevenlabs.io and github.com have no IPv6 (D-62).
  associate_public_ip_address = true

  metadata_options {
    http_tokens                 = "required" # IMDSv2 only
    http_put_response_hop_limit = 1          # containers can't reach the instance role
    http_endpoint               = "enabled"
  }

  root_block_device {
    volume_size = 20
    volume_type = "gp3"
    encrypted   = true
  }

  user_data = templatefile("${path.module}/user-data.sh.tftpl", {
    aws_region = var.aws_region
    git_ref    = var.git_ref
    repo_url   = var.repo_url
  })

  tags = {
    Name = "kavach"
  }

  # A new Ubuntu image or an edited boot script must not replace the server (and its database).
  # Releases go through scripts/deploy.sh instead.
  lifecycle {
    ignore_changes = [ami, user_data]
  }

  # The first boot reads the tunnel token, and the role must exist before it asks.
  depends_on = [
    aws_ssm_parameter.tunnel_token,
    aws_iam_role_policy.read_params,
    aws_iam_role_policy_attachment.ssm_core,
    cloudflare_zero_trust_tunnel_cloudflared_config.app,
  ]
}
