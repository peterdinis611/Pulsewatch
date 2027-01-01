import { daysUntil, sslTone } from "./ssl";

describe("ssl days", () => {
  it("counts remaining days from notAfter", () => {
    const now = new Date("2027-01-01T00:00:00.000Z");
    expect(daysUntil(new Date("2027-01-19T00:00:00.000Z"), now)).toBe(18);
    expect(daysUntil(new Date("2026-12-31T12:00:00.000Z"), now)).toBe(-1);
  });

  it("marks expiry bands", () => {
    expect(sslTone(-2)).toBe("expired");
    expect(sslTone(6)).toBe("critical");
    expect(sslTone(18)).toBe("soon");
    expect(sslTone(40)).toBe("ok");
  });
});
