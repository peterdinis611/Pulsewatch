import { liveness, readiness } from "./health";

describe("health payloads", () => {
  it("reports liveness and readiness", () => {
    expect(liveness()).toEqual({ status: "ok" });
    expect(readiness()).toEqual({ status: "ready" });
  });
});
