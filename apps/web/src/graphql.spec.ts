import { fetchTypename } from "./graphql";

describe("fetchTypename", () => {
  it("reads the query root name", async () => {
    const original = globalThis.fetch;
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ data: { __typename: "Query" } }), {
        status: 200,
        headers: { "content-type": "application/json" },
      })) as typeof fetch;

    await expect(fetchTypename("http://example.test/graphql")).resolves.toBe("Query");
    globalThis.fetch = original;
  });
});
