const BLOCKED_KEYS = new Set(["__proto__", "constructor", "prototype"]);

export function sanitizeJson(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeJson(item));
  }
  if (value && typeof value === "object") {
    const output: Record<string, unknown> = Object.create(null);
    for (const [key, nested] of Object.entries(value)) {
      if (BLOCKED_KEYS.has(key)) {
        continue;
      }
      output[key] = sanitizeJson(nested);
    }
    return output;
  }
  return value;
}
