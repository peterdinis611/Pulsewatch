import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { executeJob } from "./checks";

function listen(handler: (req: IncomingMessage, res: ServerResponse) => void): Promise<{
  port: number;
  close: () => Promise<void>;
}> {
  const server = createServer(handler);
  return new Promise((resolve, reject) => {
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        reject(new Error("Server nemá port"));
        return;
      }
      resolve({
        port: address.port,
        close: () =>
          new Promise((done, fail) => {
            server.close((error) => (error ? fail(error) : done()));
          }),
      });
    });
  });
}

describe("HTTP QUERY checks", () => {
  it("sends QUERY and accepts the expected status", async () => {
    const seen: string[] = [];
    const server = await listen((req, res) => {
      seen.push(req.method ?? "");
      res.statusCode = req.method === "QUERY" ? 200 : 405;
      res.end(req.method === "QUERY" ? "ok" : "method");
    });
    try {
      const outcome = await executeJob({
        checkId: "check-query",
        monitorId: "monitor-query",
        sequence: 1,
        type: "HTTP",
        target: `http://127.0.0.1:${server.port}/search`,
        timeoutMs: 2000,
        httpMethod: "QUERY",
        headers: [],
        expectedStatus: 200,
        searchText: "ok",
      });
      expect(seen).toEqual(["QUERY"]);
      expect(outcome.success).toBe(true);
      expect(outcome.statusCode).toBe(200);
    } finally {
      await server.close();
    }
  });
});
