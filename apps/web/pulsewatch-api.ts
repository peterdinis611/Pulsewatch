import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = fileURLToPath(new URL("../..", import.meta.url));
const portFile = join(repoRoot, "packages/db/.pulsewatch-api-port");
const candidates = [3000, 3100, 3101];

export async function isPulsewatchApi(port: number): Promise<boolean> {
  try {
    const response = await fetch(`http://127.0.0.1:${port}/health`, {
      signal: AbortSignal.timeout(1500),
    });
    const type = response.headers.get("content-type") ?? "";
    const body = await response.text();
    return response.ok && type.includes("json") && body.includes("status");
  } catch {
    return false;
  }
}

export async function resolvePulsewatchApiOrigin(): Promise<string> {
  const explicit = process.env["PULSEWATCH_API_ORIGIN"]?.trim();
  if (explicit) {
    return explicit.replace(/\/$/, "");
  }
  const seen = new Set<number>();
  if (existsSync(portFile)) {
    const port = Number(readFileSync(portFile, "utf8").trim());
    if (Number.isInteger(port) && port > 0) {
      seen.add(port);
      if (await isPulsewatchApi(port)) {
        return `http://127.0.0.1:${port}`;
      }
    }
  }
  for (const port of candidates) {
    if (seen.has(port)) {
      continue;
    }
    if (await isPulsewatchApi(port)) {
      return `http://127.0.0.1:${port}`;
    }
  }
  return "http://127.0.0.1:3000";
}
