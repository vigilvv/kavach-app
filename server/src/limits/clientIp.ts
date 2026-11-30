import { isIP } from "node:net";
import type { RequestHandler } from "express";

/**
 * Behind the Cloudflare Tunnel every request reaches the app from the cloudflared container, so
 * `req.ip` (trust proxy 1) is not the visitor. Cloudflare puts the visitor's address in
 * CF-Connecting-IP; use it as `req.ip` so rate limits count per real visitor.
 * Only mounted when TRUST_CF_CONNECTING_IP=true: anyone who can reach the app directly could set it.
 */
export const cfConnectingIp: RequestHandler = (req, _res, next) => {
  const ip = req.get("cf-connecting-ip")?.trim();
  if (ip && isIP(ip)) Object.defineProperty(req, "ip", { value: ip, configurable: true, enumerable: true });
  next();
};
