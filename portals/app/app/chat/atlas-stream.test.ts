import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { createServer, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { fetchChatCompletion, AtlasError, AtlasTransportError, type AtlasCallObservation } from "./atlas-client";
import { ATLAS_STREAM_IDLE_MS, readAtlasStream, AtlasStreamError } from "./atlas-stream";
import { resetS2STokenCache } from "../lib/s2s-token";

const envKeys = ["OIDC_ISSUER", "OIDC_CLIENT_ID", "OIDC_CLIENT_SECRET"], saved = new Map<string, string | undefined>();
const identity = { subjectToken: "synthetic-only" }, messages = [{ role: "user" as const, content: "fixture" }];
const done = { type: "done", modelCode: "deepseek-fixture", finishReason: "stop", usage: { promptTokens: 1, completionTokens: 2, totalTokens: 3 } };
const sse = (value: unknown) => "data: " + JSON.stringify(value) + "\n\n";
let server: Server, base: string, calls: Record<string, unknown>[];
let respond: (res: ServerResponse) => Promise<void> | void;
beforeEach(async () => {
  for (const key of envKeys) saved.set(key, process.env[key]);
  resetS2STokenCache(); calls = [];
  respond = res => { res.setHeader("content-type", "text/event-stream"); res.end(sse({ type: "text", delta: "answer" }) + sse(done) + "data: [DONE]\n\n"); };
  server = createServer(async (req, res) => {
    const parts: Buffer[] = []; for await (const part of req) parts.push(Buffer.from(part));
    if (req.url === "/oidc/token") {
      const claims = Buffer.from(JSON.stringify({ tenant_id: "7f1d1a1e-0000-4000-8000-00000000abcd", workspace_id: "fixture" })).toString("base64url");
      res.setHeader("content-type", "application/json"); res.end(JSON.stringify({ access_token: `test.${claims}.signature`, expires_in: 300 })); return;
    }
    calls.push(JSON.parse(Buffer.concat(parts).toString()));
    await respond(res);
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  Object.assign(process.env, { OIDC_ISSUER: base, OIDC_CLIENT_ID: "bidproposal", OIDC_CLIENT_SECRET: "synthetic-only" });
});
afterEach(async () => {
  server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); resetS2STokenCache();
  for (const key of envKeys) { const old = saved.get(key); if (old === undefined) delete process.env[key]; else process.env[key] = old; }
});

test("continuous real model events have no total-duration cutoff or extra paid request", async (t) => {
  const realDuration = process.env.BID_REAL_STREAM_LATENCY === "1";
  const observations: AtlasCallObservation[] = [], limits: number[] = [];
  const timeout = AbortSignal.timeout.bind(AbortSignal);
  t.mock.method(AbortSignal, "timeout", (ms: number) => { limits.push(ms); return timeout(ms); });
  respond = async res => {
    res.setHeader("content-type", "text/event-stream"); res.flushHeaders();
    for (let i = 0; i < (realDuration ? 26 : 12); i++) {
      res.write(sse({ type: "text", delta: "\u7b54" }));
      await new Promise(resolve => setTimeout(resolve, realDuration ? 10000 : 25));
    }
    res.end(sse(done) + "data: [DONE]\n\n");
  };
  const result = await fetchChatCompletion({ baseUrl: base }, identity, messages, { taskId: "stream-test", stream: true, observe: event => observations.push(event) });
  assert.equal(calls.length, 1); assert.equal(calls[0]!.stream, true); assert.equal(calls[0]!.timeoutMs, undefined);
  assert.deepEqual(limits, [10000], "streaming never starts a total request timer");
  assert.equal(result.message.content.length, realDuration ? 26 : 12);
  assert.equal(observations.at(-1)!.stream!.textChars, realDuration ? 26 : 12);
  assert.ok(observations.filter(event => event.stream).every(event => !JSON.stringify(event).includes("\u7b54")));
  assert.equal(result.requestId, calls[0]!.requestId);
});

for (const headers of [false, true]) test(`silence ${headers ? "with heartbeat comments and empty deltas" : "before headers"} expires once`, async (t) => {
  const nativeTimeout = globalThis.setTimeout;
  t.mock.method(globalThis, "setTimeout", (callback: (...args: any[]) => void, ms?: number, ...args: any[]) => nativeTimeout(callback, ms === ATLAS_STREAM_IDLE_MS ? 120 : ms, ...args));
  respond = res => {
    if (!headers) return;
    res.setHeader("content-type", "text/event-stream"); res.flushHeaders();
    const heartbeat = setInterval(() => res.write(": keepalive\n\n" + sse({ type: "text", delta: "" })), 15);
    res.on("close", () => clearInterval(heartbeat));
  };
  const events: AtlasCallObservation[] = [];
  await assert.rejects(fetchChatCompletion({ baseUrl: base }, identity, messages, { taskId: "silent-stream", stream: true, observe: event => events.push(event) }),
    (error: unknown) => error instanceof AtlasTransportError && !error.retryable && error.code === "CALL_TIMEOUT" && error.requestId === calls[0]!.requestId);
  assert.equal(calls.length, 1); assert.equal(events.filter(event => event.stream).length, 0);
});

test("explicit cancellation closes the real stream without accepting partial output", async () => {
  const controller = new AbortController(); let closed!: () => void;
  const disconnected = new Promise<void>(resolve => { closed = resolve; });
  respond = res => {
    res.setHeader("content-type", "text/event-stream"); res.flushHeaders();
    res.write(sse({ type: "text", delta: "partial" })); res.on("close", closed);
  };
  await assert.rejects(fetchChatCompletion({ baseUrl: base }, identity, messages, { taskId: "cancel-stream", stream: true, signal: controller.signal,
    observe: event => { if (event.stream) controller.abort(); } }),
    (error: unknown) => error instanceof AtlasTransportError && error.code === "CALL_ABORTED" && !error.retryable);
  await disconnected; assert.equal(calls.length, 1);
});

for (const partial of [false, true]) test(`a real socket close ${partial ? "after output" : "before headers"} retains correlation without replay`, async () => {
  const events: AtlasCallObservation[] = [];
  respond = async res => {
    if (partial) {
      res.setHeader("content-type", "text/event-stream"); res.flushHeaders();
      res.write(sse({ type: "reasoning", delta: "private partial reasoning" }));
    }
    await new Promise(resolve => setTimeout(resolve, 35));
    res.destroy();
  };
  await assert.rejects(fetchChatCompletion({ baseUrl: base }, identity, messages, { taskId: "disconnect", stream: true, observe: event => events.push(event) }),
    (error: unknown) => {
      assert.ok(error instanceof AtlasTransportError);
      assert.equal(error.code, "CALL_CONNECTION_LOST"); assert.equal(error.retryable, false);
      assert.equal(error.requestId, calls[0]!.requestId);
      assert.equal(error.phase, partial ? "streaming" : "requesting");
      assert.doesNotMatch(error.message, /private|socket|UND_ERR|terminated/);
      return true;
    });
  assert.equal(calls.length, 1);
  assert.equal(events.some(event => event.stream), partial);
});

test("split UTF-8 frames keep body text, tool calls and opaque reasoning separate", async () => {
  const reasoning = { text: "private chain", vendor: { signature: "opaque", nested: [1, "keep"] } };
  const call = { id: "tool-1", name: "read_file", arguments: { path: "fixture" } };
  const wire = sse({ type: "reasoning", delta: "private chain" }) + sse({ type: "text", delta: "\u4f60\u597d\ud83d\ude00" }) + sse({ type: "tool_call", toolCall: call }) +
    sse({ ...done, finishReason: "tool_calls", reasoning }) + "data: [DONE]\n\n";
  const bytes = new TextEncoder().encode(wire), progress: unknown[] = [];
  const body = new ReadableStream<Uint8Array>({ start(controller) { for (const byte of bytes) controller.enqueue(Uint8Array.of(byte)); controller.close(); } });
  const result = await readAtlasStream(new Response(body, { headers: { "content-type": "text/event-stream" } }), event => progress.push(event));
  assert.equal(result.message.content, "\u4f60\u597d\ud83d\ude00"); assert.deepEqual(result.message.reasoning, reasoning); assert.deepEqual(result.message.toolCalls, [call]);
  assert.equal((progress.at(-1) as { textChars: number }).textChars, 3);
  assert.doesNotMatch(JSON.stringify(progress), /private chain|opaque|read_file|fixture/);
});

test("only a valid done and final marker can produce an accepted result", async () => {
  for (const wire of [sse({ type: "text", delta: "partial" }), "data: [DONE]\n\n", sse(done), "data: {broken}\n\n", sse({ type: "done", modelCode: null }) + "data: [DONE]\n\n"]) {
    await assert.rejects(readAtlasStream(new Response(wire, { headers: { "content-type": "text/event-stream" } }), () => {}), AtlasStreamError);
  }
  respond = res => { res.setHeader("content-type", "text/event-stream"); res.end(sse({ type: "error", code: "DEADLINE_EXCEEDED", message: "private provider details", retryable: false })); };
  await assert.rejects(fetchChatCompletion({ baseUrl: base }, identity, messages, { taskId: "error-stream", stream: true }),
    (error: unknown) => error instanceof AtlasError && error.status === 200 && error.envelope.code === "DEADLINE_EXCEEDED" && !error.retryable && !error.message.includes("private provider"));
  assert.equal(calls.length, 1);
});

test("malformed UTF-8 is a correlated non-retryable protocol error, never an unclassified socket failure", async () => {
  respond = res => {
    res.setHeader("content-type", "text/event-stream");
    res.end(Buffer.concat([Buffer.from('data: {"type":"text","delta":"'), Buffer.from([0xc3,0x28]), Buffer.from('"}\n\n')]));
  };
  await assert.rejects(fetchChatCompletion({baseUrl:base},identity,messages,{taskId:"invalid-utf8",stream:true}),
    (error: unknown) => error instanceof AtlasError && error.envelope.code === "INVALID_STREAM" &&
      !error.retryable && error.envelope.requestId === calls[0]!.requestId);
  assert.equal(calls.length,1);
});

test("reasoning-only progress stays alive beyond four minutes without storing private reasoning", async t => {
  t.mock.timers.enable({apis:["Date","setTimeout"]});
  const nativeFetch = globalThis.fetch;
  let controller!: ReadableStreamDefaultController<Uint8Array>, entered!: () => void;
  const ready = new Promise<void>(resolve => { entered = resolve; });
  let signal: AbortSignal;
  t.mock.method(globalThis,"fetch",async (input: RequestInfo | URL, init?: RequestInit) => {
    if (String(input).endsWith("/oidc/token")) return nativeFetch(input,init);
    calls.push(JSON.parse(String(init?.body))); signal = init!.signal as AbortSignal;
    const body = new ReadableStream<Uint8Array>({start(value) {controller=value; entered();}});
    signal.addEventListener("abort",()=>controller.error(signal.reason),{once:true});
    return new Response(body,{headers:{"content-type":"text/event-stream"}});
  });
  const events: AtlasCallObservation[] = [];
  const pending = fetchChatCompletion({baseUrl:base},identity,messages,{taskId:"long-thinking",stream:true,observe:event=>events.push(event)});
  await ready;
  for (let n=0;n<6;n++) {
    t.mock.timers.tick(60000);
    controller.enqueue(new TextEncoder().encode(sse({type:"reasoning",delta:"private reasoning"})));
    await new Promise<void>(resolve=>setImmediate(resolve));
    assert.equal(signal!.aborted,false);
  }
  controller.enqueue(new TextEncoder().encode(sse({type:"text",delta:"verified complete answer"})+sse(done)+"data: [DONE]\n\n"));
  controller.close();
  const reply = await pending;
  assert.equal(reply.latencyMs,360000); assert.equal(calls.length,1);
  assert.equal(events.at(-1)!.stream!.reasoningChars,6*"private reasoning".length);
  assert.equal(reply.message.reasoning,undefined);
  assert.doesNotMatch(JSON.stringify(events),/private reasoning/);
});

test("explicit cancellation settles even when stream transport cleanup never resolves", async () => {
  const abort = new AbortController(); let entered!: () => void, cleaned = false;
  const ready = new Promise<void>(resolve => { entered = resolve; });
  const body = new ReadableStream<Uint8Array>({
    pull() { entered(); },
    cancel() { cleaned = true; return new Promise<void>(() => {}); },
  });
  const pending = readAtlasStream(new Response(body, { headers: { "content-type": "text/event-stream" } }), () => {}, abort.signal);
  await ready; abort.abort();
  let timer: ReturnType<typeof setTimeout>;
  try {
    await assert.rejects(Promise.race([pending, new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("Cancellation did not settle")), 200);
    })]), (error: unknown) => error instanceof DOMException && error.name === "AbortError");
    assert.equal(cleaned, true);
  } finally { clearTimeout(timer!); }
});

for (const [code,status] of [["NOT_ENTITLED",403],["QUOTA_EXCEEDED",429],["MODEL_NOT_ROUTABLE",404]] as const)
  test(`explicit ${code} stops once with safe correlation`,async()=>{
    respond=res=>{res.statusCode=status;res.setHeader("content-type","application/json");res.end(JSON.stringify({code,retryable:false,message:"fixture refusal"}));};
    await assert.rejects(fetchChatCompletion({baseUrl:base},identity,messages,{taskId:"refused",stream:true}),
      (error:unknown)=>error instanceof AtlasError && error.envelope.code===code && !error.retryable &&
        error.envelope.requestId===calls[0]!.requestId);
    assert.equal(calls.length,1);
  });
