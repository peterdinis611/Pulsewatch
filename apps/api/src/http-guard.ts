import type { NextFunction, Request, Response } from "express";

export function applyHttpGuards(req: Request, res: Response, next: NextFunction): void {
  const transferEncoding = req.headers["transfer-encoding"];
  const contentLength = req.headers["content-length"];
  if (transferEncoding && contentLength) {
    res.status(400).json({ error: "ambiguous_request" });
    return;
  }
  if (Array.isArray(contentLength) || Array.isArray(transferEncoding)) {
    res.status(400).json({ error: "ambiguous_request" });
    return;
  }
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Vary", "Origin, Cookie");
  next();
}

export function trustProxySetting(): boolean | number {
  const raw = process.env["TRUST_PROXY"]?.trim();
  if (!raw || raw === "false" || raw === "0") {
    return false;
  }
  if (raw === "true") {
    return 1;
  }
  const hops = Number(raw);
  return Number.isInteger(hops) && hops > 0 ? hops : false;
}
