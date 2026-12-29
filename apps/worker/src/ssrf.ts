import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

export interface ResolvedTarget {
  hostname: string;
  addresses: string[];
}

export async function resolveSafeHost(hostname: string): Promise<ResolvedTarget> {
  const addresses = isIP(hostname)
    ? [hostname]
    : (await lookup(hostname, { all: true })).map((item) => item.address);
  if (addresses.length === 0) {
    throw Object.assign(new Error(`DNS nenašlo ${hostname}`), { code: "DNS" });
  }
  for (const address of addresses) {
    if (!isAllowedAddress(address)) {
      throw Object.assign(new Error(`Cieľ ${hostname} (${address}) je blokovaný SSRF ochranou`), { code: "SSRF" });
    }
  }
  return { hostname, addresses };
}

export function isAllowedAddress(address: string): boolean {
  if (allowedCidrs().some((cidr) => ipInCidr(address, cidr))) {
    return true;
  }
  return !isBlockedAddress(address);
}

export function parseAllowedCidrs(raw = process.env["SSRF_ALLOWED_CIDRS"] ?? "127.0.0.0/8,::1/128"): string[] {
  return raw
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function allowedCidrs(): string[] {
  return parseAllowedCidrs();
}

function isBlockedAddress(address: string): boolean {
  const value = address.toLowerCase();
  if (value === "0.0.0.0" || value === "::" || value === "::1") {
    return true;
  }
  if (value.startsWith("127.") || value.startsWith("10.") || value.startsWith("192.168.") || value.startsWith("169.254.")) {
    return true;
  }
  if (value.startsWith("172.")) {
    const second = Number(value.split(".")[1]);
    if (second >= 16 && second <= 31) {
      return true;
    }
  }
  if (value.startsWith("fc") || value.startsWith("fd") || value.startsWith("fe80:")) {
    return true;
  }
  return false;
}

function ipInCidr(address: string, cidr: string): boolean {
  const [base, bitsRaw] = cidr.split("/");
  if (!base) {
    return false;
  }
  if (!bitsRaw) {
    return address === base;
  }
  const bits = Number(bitsRaw);
  if (isIP(address) === 4 && isIP(base) === 4) {
    const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
    return (ipv4(address) & mask) === (ipv4(base) & mask);
  }
  return address.toLowerCase() === base.toLowerCase();
}

function ipv4(address: string): number {
  return address.split(".").reduce((sum, part) => (sum << 8) + Number(part), 0) >>> 0;
}
