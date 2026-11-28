import { Router } from "express";
import { LANGUAGES } from "../config/languages.js";

export function languagesRouter() {
  const r = Router();
  r.get("/languages", (_req, res) => {
    res.set("Cache-Control", "public, max-age=3600").json({ languages: LANGUAGES });
  });
  return r;
}
