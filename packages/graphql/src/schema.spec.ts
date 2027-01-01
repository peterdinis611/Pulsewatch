import { buildSchema } from "graphql";
import { readSchema } from "./index";

describe("GraphQL contracts", () => {
  it("parses the public, internal, and notifier schemas", () => {
    expect(() => buildSchema(readSchema("api.public"))).not.toThrow();
    expect(() => buildSchema(readSchema("api.internal"))).not.toThrow();
    expect(() => buildSchema(readSchema("notifier"))).not.toThrow();
  });

  it("exposes worker and notifier operations from the original RPC list", () => {
    const internal = readSchema("api.internal");
    const notifier = readSchema("notifier");
    expect(internal).toContain("leaseJobs");
    expect(internal).toContain("reportCheckResult");
    expect(internal).toContain("workerHeartbeat");
    expect(internal).toContain("QUERY");
    expect(readSchema("api.public")).toContain("QUERY");
    expect(notifier).toContain("sendNotification");
    expect(notifier).toContain("sendTestEmail");
  });
});
