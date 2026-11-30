import test from "node:test";
import assert from "node:assert/strict";
import { workflowRuntime } from "./runtime.mjs";
import { writingPath, readWritingPath } from "./routes";
test("App Router workflow paths preserve version identity and reject unknown stages", () => {
  const path = writingPath("root", "version", "chapters");
  assert.equal(path, "/projects/root/versions/version/chapters");
  assert.deepEqual(readWritingPath(path), {
    rootId: "root",
    versionId: "version",
    stage: "chapters",
  });
  assert.equal(readWritingPath("/projects/root/versions/version/unknown"), undefined);
  assert.throws(() => writingPath("root", "version", "unknown"));
});
test("direct adapter uses product cookie transport and revision errors without window messages", async () => {
  const calls: unknown[][] = [];
  const runtime = workflowRuntime("00000000-0000-4000-a000-000000000777", {
    fetcher: async (...args: unknown[]) => {
      calls.push(args);
      return new Response(JSON.stringify({ message: "Conflict" }), { status: 409 });
    },
    review() {},
    configure() {},
  });
  const response = await runtime.request("PUT", "/documents/bid_draft", {
    revision: 3,
    markdown: "retained",
  });
  assert.equal(response.status, 409);
  const [path, options] = calls[0]! as [string, RequestInit];
  assert.equal(
    path,
    "/api/workbench/projects/00000000-0000-4000-a000-000000000777/documents/bid_draft",
  );
  assert.equal(options.credentials, "same-origin");
  assert.equal(options.redirect, "error");
  assert.deepEqual(JSON.parse(options.body as string), { revision: 3, markdown: "retained" });
  await assert.rejects(runtime.request("GET", "//foreign/path", undefined));
  assert.equal(
    runtime.downloadUrl("/api/workbench/downloads/" + "a".repeat(64)),
    "/api/workbench/downloads/" + "a".repeat(64),
  );
  assert.throws(() => runtime.downloadUrl("https://foreign.example/file"));
  assert.throws(() => workflowRuntime("foreign", { fetcher: fetch, review() {}, configure() {} }));
});

test("task inspection and business review retain different callbacks", () => {
  const seen: string[] = [];
  const runtime = workflowRuntime("00000000-0000-4000-a000-000000000777", { fetcher: fetch,
    review: (id: string) => seen.push("review:" + id), inspectTask: (id: string) => seen.push("inspect:" + id), configure() {},
  });
  runtime.inspectTask!("running-task"); runtime.review("pending-checkpoint");
  assert.deepEqual(seen, ["inspect:running-task", "review:pending-checkpoint"]);
});
