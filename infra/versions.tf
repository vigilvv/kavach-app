terraform {
  required_version = ">= 1.9"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.74"
    }
    cloudflare = {
      source  = "cloudflare/cloudflare"
      version = "~> 5.29"
    }
  }
}

provider "aws" {
  region  = var.aws_region
  profile = var.aws_profile

  default_tags {
    tags = {
      Project = "kavach"
    }
  }
}

# Passed explicitly: in this repo CLOUDFLARE_API_TOKEN means the Workers AI token, not this one.
provider "cloudflare" {
  api_token = var.cloudflare_api_token
}
