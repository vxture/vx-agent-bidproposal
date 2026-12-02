import test from "node:test";
import assert from "node:assert/strict";
import { workflowRuntime, WORKFLOW_READ_TIMEOUT_MS } from "./runtime.mjs";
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

for (const phase of ['headers','body']) test(`stalled UI ${phase} reads fail in Chinese and explicit retry recovers`, async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  let stalled=true,calls=0,signal:AbortSignal|undefined;
  const runtime=workflowRuntime('00000000-0000-4000-a000-000000000777',{
    fetcher:async(_url:string,options:RequestInit)=>{
      calls++;signal=options.signal as AbortSignal;
      if(!stalled)return new Response(JSON.stringify({revision:7}));
      if(phase==='headers')return new Promise<Response>(()=>{});
      return new Response(new ReadableStream<Uint8Array>({start(){}}));
    },review(){},configure(){},
  });
  const pending=runtime.request('GET','/documents/bid_plan');
  const rejected=assert.rejects(pending,/\u8bfb\u53d6\u672c\u7248\u5185\u5bb9\u8d85\u65f6/);
  await Promise.resolve();t.mock.timers.tick(WORKFLOW_READ_TIMEOUT_MS);await rejected;
  assert.equal(signal!.aborted,true);assert.equal(calls,1,'timeouts never replay reads');
  stalled=false;
  const recovered=await runtime.request('GET','/documents/bid_plan');
  assert.equal(recovered.ok,true);assert.equal(recovered.body.revision,7);assert.equal(calls,2);
  t.mock.timers.tick(WORKFLOW_READ_TIMEOUT_MS);
  assert.equal(signal!.aborted,false,'successful reads clear their deadline');
});

test('a UI read deadline never cancels or repeats an in-flight mutation',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  let finish!:(response:Response)=>void,calls=0,options:RequestInit|undefined;
  const runtime=workflowRuntime('00000000-0000-4000-a000-000000000777',{
    fetcher:(_url:string,input:RequestInit)=>{calls++;options=input;return new Promise<Response>(resolve=>{finish=resolve;});},
    review(){},configure(){},
  });
  const pending=runtime.request('POST','/tender-execution/decision',{requestId:'explicit-decision'});
  t.mock.timers.tick(WORKFLOW_READ_TIMEOUT_MS*3);
  assert.equal(options!.signal,undefined);assert.equal(calls,1);
  finish(new Response(JSON.stringify({revision:8})));
  assert.equal((await pending).body.revision,8);assert.equal(calls,1);
});
