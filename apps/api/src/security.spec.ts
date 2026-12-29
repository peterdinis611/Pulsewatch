import { normalizeDisplayName, normalizeEmail } from "./security";

describe("identity normalization", () => {
  it("folds compatibility characters and case in emails", () => {
    expect(normalizeEmail(" Tina.R@Example.COM ")).toBe("tina.r@example.com");
  });

  it("rejects lookalike or non-ascii emails", () => {
    expect(normalizeEmail("tina.r@exаmple.com")).toBeNull();
    expect(normalizeEmail("tina.r@example.com\u200b")).toBeNull();
  });

  it("strips zero-width characters from display names", () => {
    expect(normalizeDisplayName("Tina\u200b R.")).toBe("Tina R.");
  });
});
