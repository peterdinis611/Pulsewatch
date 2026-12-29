import { liveness, readiness } from "./health";

describe("health payloads", () => {
  it("reports liveness and readiness", () => {
    expect(liveness()).toEqual({ status: "ok" });
    expect(["ready", "starting"]).toContain(readiness().status);
  });
});
