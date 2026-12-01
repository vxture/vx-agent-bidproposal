import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { AtlasError, AtlasTransportError, ATLAS_CALL_TIMEOUT_MS, fetchChatCompletion, getAtlasClientConfig, type AtlasCallObservation } from "./atlas-client";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { resetS2STokenCache } from "../lib/s2s-token";

// These pin the parts of the Atlas contract that fail QUIETLY rather than
// loudly: a non-UUID tenantId that works until a grant lapses and then reports a
// payload error, usage zeros that are not really zero, and an error body shape
// that yields `undefined` for the whole request-validation class.

const ENV = {
  OIDC_ISSUER: "http://accounts.internal",
  OIDC_CLIENT_ID: "bidproposal",
  OIDC_CLIENT_SECRET: "s3cret",
  ATLAS_API_URL: "http://worker-02:3100",
};
const saved: Record<string, string | undefined> = {};
const realFetch = globalThis.fetch;
const IDENTITY = { subjectToken: "user-access-token" };
const MESSAGES = [{ role: "user" as const, content: "hi" }];

const TENANT = "7f1d1a1e-0000-4000-8000-00000000abcd";
const TASK_ID = "bidproposal-task-under-test";

/** Minted claims are read from the JWT payload, so the stub must produce a real one. */
function jwtWith(claims: Record<string, unknown>): string {
  const payload = Buffer.from(JSON.stringify(claims)).toString("base64url");
  return `header.${payload}.sig`;
}

interface Capture {
  url: string;
  body: Record<string, unknown>;
}

function stub(response: unknown, status = 200, claims: Record<string, unknown> = { tenant_id: TENANT }): Capture[] {
  const calls: Capture[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.endsWith("/oidc/token")) {
      return new Response(JSON.stringify({ access_token: jwtWith(claims), expires_in: 300 }), { status: 200 });
    }
    calls.push({ url, body: init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {} });
    return new Response(JSON.stringify(response), { status, headers: { "content-type": "application/json" } });
  }) as typeof globalThis.fetch;
  return calls;
}

const OK_RESPONSE = {
  id: "req-1",
  modelCode: "doubao-seed-2-0-lite-260428",
  message: { role: "assistant", content: "hello" },
  usage: { promptTokens: 10, completionTokens: 20, totalTokens: 30 },
  latencyMs: 900,
  finishReason: "stop",
};

beforeEach(() => {
  for (const k of Object.keys(ENV)) saved[k] = process.env[k];
  Object.assign(process.env, ENV);
  resetS2STokenCache();
});

afterEach(() => {
  for (const k of Object.keys(ENV)) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
  globalThis.fetch = realFetch;
  resetS2STokenCache();
});

test("config needs only a base URL", () => {
  assert.ok(getAtlasClientConfig());
  delete process.env.ATLAS_API_URL;
  assert.equal(getAtlasClientConfig(), null);
});

test("tenantId is the tenant UUID from the token, never the product code", async () => {
  const calls = stub(OK_RESPONSE);
  await fetchChatCompletion(getAtlasClientConfig()!, IDENTITY, MESSAGES, { taskId: TASK_ID, endpointCode: "chat/default" });

  assert.equal(calls[0].url, "http://worker-02:3100/v1/chat");
  // Sending "bidproposal" here validates fine and works while a product grant exists,
  // then fails 400 INVALID_TENANT_ID the moment it does not - and writes NULL
  // into the request log in the meantime, so the traffic vanishes from rollups.
  assert.equal(calls[0].body.tenantId, TENANT);
  assert.notEqual(calls[0].body.tenantId, "bidproposal");
  assert.equal(calls[0].body.endpointCode, "chat/default");
  assert.ok(calls[0].body.requestId, "requestId is also the C3 idempotency key");
  // Required since Atlas v0.15.0 - a call without it is 400 TASK_ID_REQUIRED,
  // and it is what lets a turn that also called Runos be totalled as one task.
  assert.equal(calls[0].body.taskId, TASK_ID);
});

test("org_id stands in when the workspace has no tenant row", async () => {
  const calls = stub(OK_RESPONSE, 200, { tenant_id: null, org_id: "org-abc" });
  await fetchChatCompletion(getAtlasClientConfig()!, IDENTITY, MESSAGES, { taskId: TASK_ID });
  assert.equal(calls[0].body.tenantId, "org-abc");
});

test("with no tenant claim at all the field is omitted, never sent empty", async () => {
  const calls = stub(OK_RESPONSE, 200, { workspace_id: "ws-1" });
  await fetchChatCompletion(getAtlasClientConfig()!, IDENTITY, MESSAGES, { taskId: TASK_ID });
  // An empty string trips "must be a non-empty string", which reads as a client
  // bug; omitting it lets Atlas answer with its real "no tenant anywhere" 400.
  assert.equal("tenantId" in calls[0].body, false);
});

test("the resolved model is reported, not the one requested", async () => {
  stub(OK_RESPONSE);
  const out = await fetchChatCompletion(getAtlasClientConfig()!, IDENTITY, MESSAGES, { taskId: TASK_ID, endpointCode: "chat/pro" });
  // Endpoint fallback means what served can differ from what was asked for.
  assert.equal(out.modelCode, "doubao-seed-2-0-lite-260428");
  assert.equal(out.message.content, "hello");
  assert.equal(out.latencyMs, 900);
  assert.deepEqual(out.usage, { promptTokens: 10, completionTokens: 20, totalTokens: 30 });
});

test("unreported usage is null, not zero", async () => {
  stub({ ...OK_RESPONSE, usage: { promptTokens: 0, completionTokens: 0, totalTokens: 0 } });
  const out = await fetchChatCompletion(getAtlasClientConfig()!, IDENTITY, MESSAGES, { taskId: TASK_ID });
  // Atlas returns zeros when the upstream reported nothing while recording NULL
  // internally; summing those as real counts understates consumption silently.
  assert.equal(out.usage, null);
});

test("a routing error surfaces its Atlas code", async () => {
  stub({ code: "ENDPOINT_NOT_ROUTABLE", message: "no live endpoint named chat/nope" }, 404);
  await assert.rejects(
    () => fetchChatCompletion(getAtlasClientConfig()!, IDENTITY, MESSAGES, { taskId: TASK_ID, endpointCode: "chat/nope" }),
    (err: unknown) => err instanceof AtlasError && err.envelope.code === "ENDPOINT_NOT_ROUTABLE" && !err.retryable,
  );
});

test("a request-validation error carries a real code, and a bodiless one degrades", async () => {
  // Atlas answers every /v1 error with a `code` now, request validation
  // included - the bare Nest `{statusCode, message, error}` shape is gone.
  stub({ code: "TASK_ID_REQUIRED", message: "taskId is required on every /v1 call", retryable: false }, 400);
  await assert.rejects(
    () => fetchChatCompletion(getAtlasClientConfig()!, IDENTITY, MESSAGES, { taskId: TASK_ID }),
    (err: unknown) => err instanceof AtlasError && err.envelope.code === "TASK_ID_REQUIRED" && !err.retryable,
  );

  resetS2STokenCache();
  stub("not json at all", 502);
  await assert.rejects(
    () => fetchChatCompletion(getAtlasClientConfig()!, IDENTITY, MESSAGES, { taskId: TASK_ID }),
    (err: unknown) => err instanceof AtlasError && err.envelope.code === "UNKNOWN",
  );
});

test("the callee's own retryable answer wins over any status-based guess", async () => {
  // A commercial ceiling can arrive as 429 and must NOT be retried - only the
  // body can tell it apart from a capacity gate that clears on its own.
  stub({ code: "QUOTA_EXCEEDED", message: "no quota left", retryable: false }, 429);
  await assert.rejects(
    () => fetchChatCompletion(getAtlasClientConfig()!, IDENTITY, MESSAGES, { taskId: TASK_ID }),
    (err: unknown) => err instanceof AtlasError && !err.retryable,
  );

  resetS2STokenCache();
  stub({ code: "RATE_LIMITED", message: "slow down", retryable: true, retryAfterMs: 1500 }, 429);
  await assert.rejects(
    () => fetchChatCompletion(getAtlasClientConfig()!, IDENTITY, MESSAGES, { taskId: TASK_ID }),
    (err: unknown) => err instanceof AtlasError && err.retryable && err.retryAfterMs === 1500,
  );
});

test("a 501 is never retryable, even though the status range says 5xx", async () => {
  // The capability simply does not exist upstream; retrying re-pays the timeout
  // forever. A status-range test cannot express this, which is why there is a
  // code table behind it.
  stub({ code: "MODEL_NOT_IMPLEMENTED", message: "no model serves this" }, 501);
  await assert.rejects(
    () => fetchChatCompletion(getAtlasClientConfig()!, IDENTITY, MESSAGES, { taskId: TASK_ID }),
    (err: unknown) => err instanceof AtlasError && !err.retryable,
  );

  resetS2STokenCache();
  stub({ code: "PROVIDER_UNAVAILABLE", message: "provider down" }, 503);
  await assert.rejects(
    () => fetchChatCompletion(getAtlasClientConfig()!, IDENTITY, MESSAGES, { taskId: TASK_ID }),
    (err: unknown) => err instanceof AtlasError && err.retryable,
  );
});

test("a 401 re-mints once and retries rather than replaying a stale token", async () => {
  let atlasCalls = 0;
  let mints = 0;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    if (String(input).endsWith("/oidc/token")) {
      mints += 1;
      return new Response(JSON.stringify({ access_token: jwtWith({ tenant_id: TENANT }), expires_in: 300 }), {
        status: 200,
      });
    }
    atlasCalls += 1;
    if (atlasCalls === 1) return new Response(JSON.stringify({ code: "S2S_TOKEN_INVALID", message: "nope" }), { status: 401 });
    return new Response(JSON.stringify(OK_RESPONSE), { status: 200 });
  }) as typeof globalThis.fetch;

  const out = await fetchChatCompletion(getAtlasClientConfig()!, IDENTITY, MESSAGES, { taskId: TASK_ID });
  assert.equal(out.message.content, "hello");
  assert.equal(atlasCalls, 2, "one retry, not more");
  assert.equal(mints, 2, "the cached token was dropped and re-minted");
});

test("token-exchange timeout remains distinct from an Atlas request and retains its safe request ID", async () => {
  const events: AtlasCallObservation[] = [];
  globalThis.fetch = (async () => { throw new DOMException("Private endpoint/token", "TimeoutError"); }) as typeof fetch;
  await assert.rejects(fetchChatCompletion(getAtlasClientConfig()!, IDENTITY, MESSAGES, { taskId: TASK_ID, observe: event => events.push(event) }),
    (error: unknown) => error instanceof AtlasTransportError && error.plane === "identity" && error.code === "TOKEN_EXCHANGE_TIMEOUT" && error.requestId === events[0]!.requestId);
  assert.deepEqual(events.map(event => event.phase), ["exchanging"]);
  assert.doesNotMatch(JSON.stringify(events), /Private|token|http/);
});

for (const partialBody of [false, true]) test(`real HTTP ${partialBody ? "response body" : "response header"} timeout retains Atlas phase and UUID`, async (t) => {
  const events: AtlasCallObservation[] = [];
  let receivedId = "", mintCount = 0;
  const server = createServer(async (req, res) => {
    const chunks = []; for await (const chunk of req) chunks.push(Buffer.from(chunk));
    if (req.url === "/oidc/token") {
      mintCount++; res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ access_token: jwtWith({ tenant_id: TENANT, workspace_id: "workspace-under-test" }), expires_in: 300 })); return;
    }
    receivedId = JSON.parse(Buffer.concat(chunks).toString()).requestId;
    if (partialBody) { res.writeHead(200, { "content-type": "application/json" }); res.flushHeaders(); res.write('{"message":'); }
    // Intentionally no reply; use the real fetch cancellation and body reader.
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const base = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
  const realTimeout = AbortSignal.timeout.bind(AbortSignal);
  t.mock.method(AbortSignal, "timeout", (ms: number) => realTimeout(ms === ATLAS_CALL_TIMEOUT_MS ? 100 : ms));
  process.env.OIDC_ISSUER = base; globalThis.fetch = realFetch;
  try {
    await assert.rejects(fetchChatCompletion({ baseUrl: base }, IDENTITY, MESSAGES, { taskId: TASK_ID, observe: event => events.push(event) }),
      (error: unknown) => error instanceof AtlasTransportError && error.plane === "atlas" && error.code === "CALL_TIMEOUT" &&
        error.requestId === receivedId && error.phase === (partialBody ? "receiving" : "requesting"));
    assert.equal(mintCount, 1); assert.ok(receivedId);
    assert.deepEqual(events.map(event => event.phase), partialBody ? ["exchanging", "requesting", "receiving"] : ["exchanging", "requesting"]);
    if (partialBody) assert.equal(events.at(-1)!.status, 200);
  } finally { server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); }
});

test("a delayed nonstreaming success survives the former deadline within one complete-call budget", async (t) => {
  const realDelay = process.env.BID_REAL_LATENCY_TEST === "1";
  const events: AtlasCallObservation[] = [], timeouts: number[] = [];
  let calls = 0;
  const server = createServer(async (req, res) => {
    for await (const _chunk of req) { /* Drain the actual request. */ }
    res.setHeader("content-type", "application/json");
    if (req.url === "/oidc/token") {
      res.end(JSON.stringify({ access_token: jwtWith({ tenant_id: TENANT, workspace_id: "workspace-under-test" }), expires_in: 300 })); return;
    }
    calls++;
    await new Promise(resolve => setTimeout(resolve, realDelay ? 137437 : 175));
    res.end(JSON.stringify(OK_RESPONSE));
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const base = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
  const realTimeout = AbortSignal.timeout.bind(AbortSignal);
  t.mock.method(AbortSignal, "timeout", (ms: number) => {
    timeouts.push(ms);
    return realTimeout(realDelay || ms === 10000 ? ms : ms / 1000);
  });
  process.env.OIDC_ISSUER = base; globalThis.fetch = realFetch;
  try {
    const result = await fetchChatCompletion({ baseUrl: base }, IDENTITY, MESSAGES, { taskId: TASK_ID, observe: event => events.push(event) });
    assert.equal(result.message.content, "hello"); assert.equal(calls, 1);
    assert.deepEqual(timeouts, [10000, 240000], "identity keeps its short bound; one model request can finish past 90s");
    assert.deepEqual(events.map(event => event.phase), ["exchanging", "requesting", "receiving"]);
  } finally { server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); }
});

test("effective route and UTF-8 payload bytes describe the request actually sent", async () => {
  const events: AtlasCallObservation[] = [];
  const calls = stub(OK_RESPONSE);
  await fetchChatCompletion({ baseUrl: "http://worker-02:3100", endpointCode: "chat/cheap" }, IDENTITY,
    [{ role: "user", content: "\u8bf7\u6838\u5bf9\u62db\u6807\u539f\u6587" }],
    { taskId: TASK_ID, endpointCode: "chat/extract", observe: event => events.push(event) });
  assert.equal(calls.length, 1);
  assert.equal(calls[0]!.body.endpointCode, "chat/extract");
  assert.ok(events.every(event => event.endpointCode === "chat/extract"));
  assert.equal(events[0]!.requestBytes, undefined, "no payload has been serialized at token exchange");
  const actualBytes = Buffer.byteLength(JSON.stringify(calls[0]!.body), "utf8");
  assert.ok(actualBytes > JSON.stringify(calls[0]!.body).length, "count UTF-8 bytes rather than characters");
  assert.ok(events.filter(event => event.phase !== "exchanging").every(event => event.requestBytes === actualBytes));
  assert.doesNotMatch(JSON.stringify(events), /\u8bf7\u6838\u5bf9|user-access-token|s3cret/);
});

test("permission rejection returns its actual status and is never confused with timeout", async () => {
  const events: AtlasCallObservation[] = [];
  const calls = stub({ code: "NOT_ENTITLED", message: "Private permission detail", retryable: false }, 403);
  await assert.rejects(fetchChatCompletion(getAtlasClientConfig()!, IDENTITY, MESSAGES, { taskId: TASK_ID, observe: event => { events.push(event); throw Error("observer failed"); } }),
    (error: unknown) => error instanceof AtlasError && error.status === 403 && error.envelope.code === "NOT_ENTITLED" && !error.retryable);
  assert.equal(calls.length, 1); assert.equal(events.at(-1)!.status, 403);
  assert.deepEqual(events.map(event => event.phase), ["exchanging", "requesting", "receiving"]);
});
