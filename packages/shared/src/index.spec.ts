import {
  DEFAULT_FAILURES_TO_DOWN,
  DEFAULT_INTERVAL_SECONDS,
  DEFAULT_SUCCESSES_TO_UP,
  DEFAULT_TIMEOUT_MS,
  isGraphqlErrorCode,
} from "./index";

describe("shared constants", () => {
  it("uses the specified monitor defaults", () => {
    expect(DEFAULT_INTERVAL_SECONDS).toBe(60);
    expect(DEFAULT_TIMEOUT_MS).toBe(10_000);
    expect(DEFAULT_FAILURES_TO_DOWN).toBe(3);
    expect(DEFAULT_SUCCESSES_TO_UP).toBe(2);
  });

  it("recognises GraphQL error codes used instead of gRPC statuses", () => {
    expect(isGraphqlErrorCode("UNAUTHENTICATED")).toBe(true);
    expect(isGraphqlErrorCode("NOT_A_CODE")).toBe(false);
  });
});
