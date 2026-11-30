output "site_url" {
  value = "https://${var.hostname}"
}

output "instance_id" {
  description = "For scripts/deploy.sh and: aws ssm start-session --target <id>"
  value       = aws_instance.server.id
}

output "public_ip" {
  description = "Outbound only; every inbound port should refuse connections"
  value       = aws_instance.server.public_ip
}

output "tunnel_id" {
  value = cloudflare_zero_trust_tunnel_cloudflared.app.id
}
