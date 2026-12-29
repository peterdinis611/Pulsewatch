import { decryptSecret, encryptSecret, hashToken } from "./crypto";

describe("crypto helpers", () => {
  it("roundtrips encrypted header values", () => {
    const encrypted = encryptSecret("Bearer secret");
    expect(encrypted).not.toContain("Bearer secret");
    expect(decryptSecret(encrypted)).toBe("Bearer secret");
  });

  it("hashes session tokens", () => {
    expect(hashToken("abc")).toHaveLength(64);
    expect(hashToken("abc")).toBe(hashToken("abc"));
  });
});
