import { execFile } from "node:child_process";
import { connect as netConnect } from "node:net";
import { connect as tlsConnect, type PeerCertificate } from "node:tls";
import { promisify } from "node:util";
import { resolveSafeHost } from "./ssrf";

const execFileAsync = promisify(execFile);

export interface LeasedJob {
  checkId: string;
  monitorId: string;
  sequence: number;
  type: "HTTP" | "TCP" | "PING" | "SSL" | "HEARTBEAT";
  target: string;
  timeoutMs: number;
  httpMethod?: string | null;
  headers: Array<{ name: string; value: string }>;
  expectedStatus?: number | null;
  searchText?: string | null;
}

export interface CheckOutcome {
  success: boolean;
  latencyMs: number | null;
  statusCode: number | null;
  errorCode: string | null;
  errorMessage: string | null;
  sslDaysRemaining: number | null;
  sslFingerprint: string | null;
  sslNotAfter: string | null;
  checkedAt: string;
}

export async function executeJob(job: LeasedJob): Promise<CheckOutcome> {
  const started = Date.now();
  try {
    if (job.type === "HTTP") {
      return await runHttp(job, started);
    }
    if (job.type === "TCP") {
      return await runTcp(job, started);
    }
    if (job.type === "PING") {
      return await runPing(job, started);
    }
    if (job.type === "SSL") {
      return await runSsl(job, started);
    }
    return fail(started, "UNSUPPORTED", `Typ ${job.type} worker nekontroluje`);
  } catch (error) {
    const err = error as Error & { code?: string };
    return fail(started, err.code ?? "CHECK_FAILED", publicCheckError(err.message));
  }
}

async function runHttp(job: LeasedJob, started: number, redirects = 0): Promise<CheckOutcome> {
  const url = new URL(job.target);
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return fail(started, "BAD_TARGET", "HTTP kontrola potrebuje http alebo https URL");
  }
  await resolveSafeHost(url.hostname);
  const maxRedirects = Number(process.env["HTTP_MAX_REDIRECTS"] ?? 3);
  const headers = Object.fromEntries(job.headers.map((header) => [header.name, header.value]));
  const response = await fetch(url, {
    method: job.httpMethod ?? "GET",
    headers,
    redirect: "manual",
    signal: AbortSignal.timeout(job.timeoutMs),
  });
  if (response.status >= 300 && response.status < 400 && response.headers.get("location")) {
    if (redirects >= maxRedirects) {
      return fail(started, "REDIRECT", "Príliš veľa redirectov", response.status);
    }
    const next = new URL(response.headers.get("location") ?? "", url).toString();
    return runHttp({ ...job, target: next }, started, redirects + 1);
  }
  const body = job.searchText ? await response.text() : "";
  const expected = job.expectedStatus ?? 200;
  const statusOk = response.status === expected;
  const textOk = job.searchText ? body.includes(job.searchText) : true;
  return {
    success: statusOk && textOk,
    latencyMs: Date.now() - started,
    statusCode: response.status,
    errorCode: statusOk && textOk ? null : "HTTP_ASSERT",
    errorMessage: statusOk && textOk ? null : `Očakávaný stav ${expected}, prišlo ${response.status}`,
    sslDaysRemaining: null,
    sslFingerprint: null,
    sslNotAfter: null,
    checkedAt: new Date().toISOString(),
  };
}

async function runTcp(job: LeasedJob, started: number): Promise<CheckOutcome> {
  const { host, port } = parseHostPort(job.target, 80);
  await resolveSafeHost(host);
  await connectTcp(host, port, job.timeoutMs);
  return ok(started);
}

async function runPing(job: LeasedJob, started: number): Promise<CheckOutcome> {
  const host = job.target.replace(/^ping:\/\//, "");
  await resolveSafeHost(host);
  const timeoutSec = Math.max(1, Math.ceil(job.timeoutMs / 1000));
  const args = process.platform === "darwin" ? ["-c", "1", "-t", String(timeoutSec), host] : ["-c", "1", "-W", String(timeoutSec), host];
  await execFileAsync("ping", args, { timeout: job.timeoutMs + 500 });
  return ok(started);
}

async function runSsl(job: LeasedJob, started: number): Promise<CheckOutcome> {
  const url = job.target.includes("://") ? new URL(job.target) : null;
  const host = url?.hostname ?? parseHostPort(job.target, 443).host;
  const port = url ? Number(url.port || 443) : parseHostPort(job.target, 443).port;
  await resolveSafeHost(host);
  const cert = await readCertificate(host, port, job.timeoutMs);
  const notAfter = new Date(cert.valid_to);
  const daysRemaining = Math.floor((notAfter.getTime() - Date.now()) / 86_400_000);
  const warnDays = Number(process.env["SSL_EXPIRY_WARNING_DAYS"] ?? 14);
  return {
    success: daysRemaining > 0,
    latencyMs: Date.now() - started,
    statusCode: null,
    errorCode: daysRemaining > 0 ? (daysRemaining <= warnDays ? "SSL_EXPIRING" : null) : "SSL_EXPIRED",
    errorMessage: daysRemaining > 0 ? null : "Certifikát vypršal",
    sslDaysRemaining: daysRemaining,
    sslFingerprint: cert.fingerprint256 ?? cert.fingerprint ?? null,
    sslNotAfter: notAfter.toISOString(),
    checkedAt: new Date().toISOString(),
  };
}

function parseHostPort(target: string, fallbackPort: number): { host: string; port: number } {
  if (target.includes("://")) {
    const url = new URL(target);
    return { host: url.hostname, port: Number(url.port || fallbackPort) };
  }
  const [host, port] = target.split(":");
  return { host: host ?? target, port: port ? Number(port) : fallbackPort };
}

function connectTcp(host: string, port: number, timeoutMs: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const socket = netConnect({ host, port });
    const timer = setTimeout(() => {
      socket.destroy();
      reject(Object.assign(new Error("TCP timeout"), { code: "TIMEOUT" }));
    }, timeoutMs);
    socket.once("connect", () => {
      clearTimeout(timer);
      socket.end();
      resolve();
    });
    socket.once("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
  });
}

function readCertificate(host: string, port: number, timeoutMs: number): Promise<PeerCertificate> {
  return new Promise((resolve, reject) => {
    const socket = tlsConnect({ host, port, servername: host, rejectUnauthorized: false });
    const timer = setTimeout(() => {
      socket.destroy();
      reject(Object.assign(new Error("SSL timeout"), { code: "TIMEOUT" }));
    }, timeoutMs);
    socket.once("secureConnect", () => {
      const cert = socket.getPeerCertificate();
      clearTimeout(timer);
      socket.end();
      if (!cert || !cert.valid_to) {
        reject(Object.assign(new Error("Certifikát sa nepodarilo načítať"), { code: "SSL" }));
        return;
      }
      resolve(cert);
    });
    socket.once("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
  });
}

function ok(started: number): CheckOutcome {
  return {
    success: true,
    latencyMs: Date.now() - started,
    statusCode: null,
    errorCode: null,
    errorMessage: null,
    sslDaysRemaining: null,
    sslFingerprint: null,
    sslNotAfter: null,
    checkedAt: new Date().toISOString(),
  };
}

function publicCheckError(message: string): string {
  if (/openssl|SSL routines|packet length/i.test(message)) {
    return "TLS spojenie zlyhalo";
  }
  if (message === "fetch failed") {
    return "HTTP požiadavka zlyhala";
  }
  return message;
}

function fail(started: number, code: string, message: string, statusCode: number | null = null): CheckOutcome {
  return {
    success: false,
    latencyMs: Date.now() - started,
    statusCode,
    errorCode: code,
    errorMessage: message,
    sslDaysRemaining: null,
    sslFingerprint: null,
    sslNotAfter: null,
    checkedAt: new Date().toISOString(),
  };
}
