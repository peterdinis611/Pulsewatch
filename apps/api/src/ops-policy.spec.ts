import { isQuietNow, parseHm } from "./ops-policy";

describe("ops policy", () => {
  it("parses quiet hour values", () => {
    expect(parseHm("22:00")).toBe(22 * 60);
    expect(parseHm("7:00")).toBeNull();
  });

  it("treats overnight quiet hours as active after start and before end", () => {
    const workspace = { quietHoursEnabled: true, quietHoursStart: "22:00", quietHoursEnd: "07:00" };
    expect(isQuietNow(workspace, new Date("2026-12-30T22:30:00+01:00"))).toBe(true);
    expect(isQuietNow(workspace, new Date("2026-12-30T06:30:00+01:00"))).toBe(true);
    expect(isQuietNow(workspace, new Date("2026-12-30T12:00:00+01:00"))).toBe(false);
  });
});
