import test from "node:test";
import assert from "node:assert/strict";
import type { AIGatewayPort } from "@vxture/ruyin-core";
import { TransientError } from "@vxture/ruyin-core";
import { AtlasError } from "../chat/atlas-client";
import { WorkbenchError } from "./identity";
import { executionGateway } from "./execution-gateway";
import { tenderPrincipal as principal, tenderAccess } from "../../test-support/tender-runtime";

const request = { workspace: "isolated-project", product: "bidproposal", taskId: "task-isolated", capability: "requirement_analysis", objective: "Read isolated fixture", constraints: [], context: [], messages: [], tools: [] } as Parameters<AIGatewayPort["turn"]>[0];

test("the default gateway boundary captures missing scope and auth rejection before any AI call", async () => {
  for (const missing of [true, false]) {
    let diagnostic: any, calls = 0;
    const authError = new WorkbenchError(401, "AUTH_REQUIRED", "private token and session");
    const gateway = executionGateway({ principal: () => missing ? undefined : principal, diagnostic: (_r, value) => { diagnostic = value; } }, {
      authorize: async () => { throw authError; },
      resolver: () => ({ mode: "atlas", turn: async () => { calls++; return { kind: "content", content: "unused" }; } }),
    });
    await assert.rejects(gateway.turn(request), { code: missing ? "TASK_SCOPE_REQUIRED" : "AUTH_REQUIRED" });
    assert.equal(calls, 0); assert.equal(diagnostic.plane, "access");
    assert.equal(diagnostic.code, missing ? "TASK_SCOPE_REQUIRED" : "AUTH_REQUIRED");
    assert.doesNotMatch(JSON.stringify(diagnostic), /private|token|session/);
  }
});

test("an actual turn failure is retained safely and cleared before a subsequent successful turn", async () => {
  let diagnostic: any, fail = true, authorized = 0;
  const error = new AtlasError(503, { code: "PROVIDER_UNAVAILABLE", message: "private source", retryable: true });
  const gateway = executionGateway({ principal: () => principal, diagnostic: (_r, value) => { diagnostic = value; } }, {
    authorize: async (pinned) => { assert.deepEqual(pinned, principal); authorized++; return tenderAccess.caller; },
    resolver: () => ({ mode: "atlas", turn: async (input, capability, caller) => {
      assert.equal(diagnostic, null, "discard earlier turn failures before new execution");
      assert.equal(input.projectId, request.workspace); assert.equal(capability, request.capability); assert.equal(caller.sub, principal.sub);
      if (fail) throw error;
      return { kind: "content", content: "completed" };
    } }),
  });
  await assert.rejects(gateway.turn(request), TransientError);
  assert.equal(diagnostic.code, "PROVIDER_UNAVAILABLE"); assert.equal(diagnostic.status, 503);
  assert.doesNotMatch(JSON.stringify(diagnostic), /private source/);
  fail = false;
  assert.deepEqual(await gateway.turn(request), { kind: "content", content: "completed" });
  assert.equal(diagnostic, null); assert.equal(authorized, 2);
});

test("diagnostic storage failure never replaces the actual execution error or success", async () => {
  let fail = true;
  const error = new AtlasError(502, { code: "INCOMPLETE_COMPLETION", message: "private", retryable: false });
  const gateway = executionGateway({ principal: () => principal, diagnostic: () => { throw Error("storage failure"); }, trace: () => { throw Error("trace storage failure"); } }, {
    authorize: async () => tenderAccess.caller,
    resolver: () => ({ mode: "atlas", turn: async () => { if (fail) throw error; return { kind: "content", content: "completed" }; } }),
  });
  await assert.rejects(gateway.turn(request), (actual) => actual === error);
  fail = false;
  assert.deepEqual(await gateway.turn(request), { kind: "content", content: "completed" });
});

test("a pending real turn reports authorization then calling, and a fresh turn has a new correlation ID", async () => {
  let authorize!: (value: typeof tenderAccess.caller) => void;
  let respond!: (value: { kind: "content"; content: string }) => void;
  const auth = new Promise<typeof tenderAccess.caller>((resolve) => { authorize = resolve; });
  const reply = new Promise<{ kind: "content"; content: string }>((resolve) => { respond = resolve; });
  const traces: import("./execution-trace").ExecutionTrace[] = [];
  const gateway = executionGateway({ principal: () => principal, diagnostic() {}, trace: (_r, value) => traces.push(value) }, {
    authorize: () => auth, resolver: () => ({ mode: "atlas", turn: () => reply }),
  });
  const pending = gateway.turn(request);
  assert.deepEqual(traces.map((entry) => entry.phase), ["authorizing"]);
  authorize(tenderAccess.caller);
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(traces.map((entry) => entry.phase), ["authorizing", "calling"]);
  respond({ kind: "content", content: "private result" }); await pending;
  assert.deepEqual(traces.map((entry) => entry.phase), ["authorizing", "calling", "returned"]);
  assert.equal(traces[0]!.events.length, 1); assert.equal(traces[2]!.events.length, 3);
  assert.ok(traces[2]!.elapsedMs >= 0); assert.doesNotMatch(JSON.stringify(traces), /private|token|session/);
  await gateway.turn(request);
  assert.notEqual(traces[0]!.id, traces[3]!.id);
});

test("gateway retains the observed route and payload count without inferring the selected model", async () => {
  const traces: import("./execution-trace").ExecutionTrace[] = [];
  const gateway = executionGateway({ principal: () => principal, diagnostic() {}, trace: (_r, value) => traces.push(value) }, {
    authorize: async () => tenderAccess.caller,
    resolver: () => ({ mode: "atlas", turn: async (_input, _capability, _caller, observe) => {
      observe?.({ phase: "requesting", requestId: "12345678-1234-4234-8234-123456789abc", attempt: 1, endpointCode: "chat/extract", requestBytes: 25903 });
      return { kind: "content", content: "private result" };
    } }),
  });
  await gateway.turn(request);
  assert.equal(traces.at(-1)!.capability, "requirement_analysis");
  assert.equal(traces.at(-1)!.endpointCode, "chat/extract");
  assert.equal(traces.at(-1)!.requestBytes, 25903);
  assert.doesNotMatch(JSON.stringify(traces), /private result|deepseek|subjectToken/);
});

test("existing task cancellation aborts its in-flight resolver signal", async () => {
  let cancelled = false;
  const gateway = executionGateway({ principal: () => principal, diagnostic() {}, cancelled: () => cancelled }, {
    authorize: async () => tenderAccess.caller,
    resolver: () => ({ mode: "atlas", turn: async (_input, _capability, _caller, _observe, signal) => {
      cancelled = true;
      return new Promise((_resolve, reject) => signal!.addEventListener("abort", () => reject(new DOMException("Stopped", "AbortError")), { once: true }));
    } }),
  });
  let limit: ReturnType<typeof setTimeout>;
  const guard = new Promise((_resolve, reject) => { limit = setTimeout(() => reject(Error("Cancellation was not forwarded")), 3000); });
  try { await assert.rejects(Promise.race([gateway.turn(request), guard]), error => error instanceof TransientError && error.cause instanceof DOMException && error.cause.name === "AbortError"); }
  finally { clearTimeout(limit!); }
});
