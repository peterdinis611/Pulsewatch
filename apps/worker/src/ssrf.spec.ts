import { isAllowedAddress, parseAllowedCidrs } from "./ssrf";

describe("ssrf", () => {
  it("allows loopback from the default local CIDR list", () => {
    expect(parseAllowedCidrs("127.0.0.0/8,::1/128")).toContain("127.0.0.0/8");
    expect(isAllowedAddress("127.0.0.1")).toBe(true);
  });

  it("blocks metadata and private ranges outside the allow list", () => {
    const previous = process.env["SSRF_ALLOWED_CIDRS"];
    process.env["SSRF_ALLOWED_CIDRS"] = "";
    expect(isAllowedAddress("169.254.169.254")).toBe(false);
    expect(isAllowedAddress("10.0.0.8")).toBe(false);
    expect(isAllowedAddress("8.8.8.8")).toBe(true);
    if (previous === undefined) {
      delete process.env["SSRF_ALLOWED_CIDRS"];
    } else {
      process.env["SSRF_ALLOWED_CIDRS"] = previous;
    }
  });
});
