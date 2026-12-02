import test from "node:test";
import assert from "node:assert/strict";
import { Requirements, PlanSession, DraftSession } from "@bidproposal/workbench/models";
import { WritingWorkspaceSession } from "./session.mjs";
import { workflowRuntime, WORKFLOW_READ_TIMEOUT_MS } from "./runtime.mjs";

function fixture() {
  const docs = new Map<string, { markdown: string; revision: number }>(),
    calls: string[] = [];
  const runtime = {
    review() {},
    configure() {},
    async request(method: string, path: string, body?: { markdown: string; revision: number }) {
      calls.push(method + " " + path);
      if (path.startsWith("/documents/")) {
        const id = path.slice(11),
          old = docs.get(id);
        if (method === "GET")
          return old ? { ok: true, body: { ...old } } : { ok: false, status: 404 };
        if (!body || body.revision !== (old?.revision || 0))
          return { ok: false, status: 409, error: { message: "Conflict" } };
        const next = { markdown: body.markdown, revision: body.revision + 1 };
        docs.set(id, next);
        return { ok: true, body: next };
      }
      if (path === "/project")
        return {
          ok: true,
          body: { projectId: "00000000-0000-4000-a000-000000000777", name: "Retained project" },
        };
      if (path === "/library-selection") return { ok: true, body: { items: [], revision: 0 } };
      if (["/files", "/readings", "/jobs", "/tasks", "/renders"].includes(path))
        return { ok: true, body: { items: [] } };
      return { ok: false, status: 404 };
    },
  };
  const matrix = new Requirements(runtime);
  matrix.rows = [
    {
      id: "r1",
      category: "technical",
      text: "Response",
      quote: "Source",
      location: "Page 1",
      origin: "ai",
      confirmed: true,
    },
  ];
  docs.set("bid_requirements", { revision: 1, markdown: matrix.encode() });
  const chapterId = "00000000-0000-4000-a000-000000000001",
    plan = new PlanSession(runtime);
  Object.assign(plan.value, {
    outline: [{ id: chapterId, title: "Response", requirementIds: ["r1"] }],
  });
  plan.value.requirementsRevision = 1;
  plan.value.approved = true;
  docs.set("bid_plan", { revision: 1, markdown: plan.encode() });
  const draft = new DraftSession(runtime);
  draft.chapters = [{ id: chapterId, title: "Response", body: "Original accepted text" }];
  docs.set("bid_draft", { revision: 1, markdown: draft.encode() });
  docs.set("bid_writing", {
    revision: 1,
    markdown:
      "# Bid writing progress\n\n" +
      JSON.stringify({
        version: 1,
        planRevision: 1,
        requirementsRevision: 1,
        paused: true,
        items: [{ id: chapterId, title: "Response", state: "done", history: [] }],
      }),
  });
  return { docs, calls, runtime, chapterId, session: new WritingWorkspaceSession(runtime) };
}
test("six direct stage sessions open existing artifacts without mounting UI or starting jobs", async () => {
  const f = fixture(),
    before = structuredClone([...f.docs]);
  await f.session.initialize();
  for (const stage of ["analysis", "requirements", "planning", "chapters", "review", "export"]) {
    await f.session.activate(stage);
    assert.equal(f.session.snapshot.error, "", stage);
    assert.equal(f.session.loadedStage, stage);
  }
  assert.deepEqual([...f.docs], before);
  assert.ok(f.calls.every((call) => call.startsWith("GET ")));
});
test('opening writing without a confirmed outline explains its prerequisite in Chinese and performs no writes',async()=>{
  const f=fixture();f.docs.delete('bid_plan');f.docs.delete('bid_writing');
  await f.session.activate('chapters');
  assert.match(f.session.models.chapters!.sourceError,/\u786e\u8ba4\u5e76\u4fdd\u5b58\u76ee\u5f55/);
  assert.doesNotMatch(f.session.models.chapters!.sourceError,/Save and confirm/);
  assert.ok(f.calls.every(call=>call.startsWith('GET ')));
});
test("failed-batch footer recovery submits the current exact decision once and never calls generic resume", async () => {
  const f = fixture(), requests: { path: string; body: any }[] = [];
  let resolveDecision: ((value: any) => void) | undefined, opened = 0;
  Object.assign(f.runtime, { openAssistant: () => { opened++; } });
  const data = { revision: 7, run: { id: "goal", state: "waiting", phase: "analysis", files: [], issues: [{ id: "job-failure", type: "failure", state: "open", jobId: "same-job", choices: ["retry-job"] }] } };
  f.session.tender = data;
  const base = f.runtime.request;
  f.runtime.request = (async (method: string, path: string, body?: any) => {
    if (method === "POST") { requests.push({ path, body }); return new Promise((resolve) => { resolveDecision = resolve; }); }
    if (path === "/tender-execution") return { ok: true, body: data };
    return base(method, path, body);
  }) as typeof base;
  const first = f.session.tenderCommand("recover");
  await f.session.tenderCommand("recover");
  assert.equal(requests.length, 1); assert.equal(requests[0]!.path, "/tender-execution/decision");
  assert.equal(requests[0]!.body.choice, "retry-job"); assert.equal(requests[0]!.body.issueId, "job-failure");
  assert.equal(requests[0]!.body.revision, 7); assert.equal(opened, 1);
  resolveDecision!({ ok: true, body: data }); await first;
  assert.equal(f.session.snapshot.error, "");
});
test("a settling retry retains its actual Chinese reason instead of claiming the page was merely stale", async () => {
  const f = fixture(), base = f.runtime.request;
  f.session.tender = { revision: 3, run: { id: "goal", state: "paused", files: [], issues: [] } };
  f.runtime.request = (async (method: string, path: string, body?: any) => {
    if (path === "/tender-execution/decision") return { ok: false, status: 409, error: { code: "TASK_STILL_SETTLING", message: "\u4e0a\u4e00\u6279\u4ecd\u5728\u505c\u6b62\uff0c\u8bf7\u7b49\u5f85\u6536\u5c3e" } };
    if (path === "/tender-execution") return { ok: true, body: f.session.tender };
    return base(method, path, body);
  }) as typeof base;
  await f.session.tenderCommand("decision", { issueId: "failed", choice: "retry-job", note: "Explicit operational retry" });
  assert.match(f.session.snapshot.error, /\u4e0a\u4e00\u6279\u4ecd\u5728\u505c\u6b62/);
  assert.doesNotMatch(f.session.snapshot.error, /\u8fdb\u5ea6\u5df2\u66f4\u65b0/);
});
test("unsaved content survives attempted stage switches; save and history use the existing concurrency guard", async () => {
  const f = fixture();
  await f.session.activate("chapters");
  f.session.edit = {
    chapterId: f.chapterId,
    base: "Original accepted text",
    text: "Edited accepted text",
  };
  f.session.changed();
  await f.session.activate("requirements");
  assert.equal(f.session.active, "chapters");
  assert.equal(f.session.snapshot.dirty, true);
  await f.session.action("save-text", f.chapterId, f.session.edit.base, f.session.edit.text);
  assert.equal(f.session.snapshot.dirty, false);
  assert.match(f.docs.get("bid_draft")!.markdown, /Edited accepted text/);
  assert.ok([...f.docs.keys()].some((id) => id.startsWith("bid_revision_")));
  f.session.edit = {
    chapterId: f.chapterId,
    base: "Edited accepted text",
    text: "Unsent local text",
  };
  f.session.changed();
  const saved = f.docs.get("bid_draft")!;
  f.docs.set("bid_draft", {
    markdown: saved.markdown.replace("Edited accepted text", "Concurrent text"),
    revision: saved.revision + 1,
  });
  await f.session.action("save-text", f.chapterId, "Edited accepted text", "Unsent local text");
  assert.equal(f.session.snapshot.dirty, true);
  assert.match(f.session.snapshot.error, /another window/);
  assert.match(f.docs.get("bid_draft")!.markdown, /Concurrent text/);
});
test("requirement edits save through the existing matrix and refresh the current validity", async () => {
  const f = fixture();
  await f.session.activate("requirements");
  const matrix = f.session.models.requirements!.matrix;
  matrix.edit("r1", { text: "Changed response" });
  f.session.changed();
  await f.session.action("save");
  assert.equal(f.session.snapshot.dirty, false);
  assert.match(f.docs.get("bid_requirements")!.markdown, /Changed response/);
  assert.equal(
    f.session.snapshot.status?.items.find((item) => item.id === "planning")?.stale,
    true,
  );
  await f.session.action("confirm");
  assert.equal(
    f.session.snapshot.status?.items.find((item) => item.id === "requirements")?.valid,
    true,
  );
});

test("in-flight stage reads do not change the active action target", async () => {
  const f = fixture();
  await f.session.activate("requirements");
  let finish!: () => void;
  const pending = f.session.perform(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );
  await f.session.activate("chapters");
  assert.equal(f.session.active, "requirements");
  finish();
  await pending;
  await f.session.activate("chapters");
  assert.equal(f.session.loadedStage, "chapters");
});

test('a stalled planning read releases navigation and can be retried without AI or writes',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const f=fixture(),versionId='00000000-0000-4000-a000-000000000777';
  let stall=true;
  const runtime=workflowRuntime(versionId,{
    fetcher:async(url:string,options:RequestInit)=>{
      const path=url.split(versionId)[1]!;
      if(stall && path==='/documents/bid_plan')return new Promise<Response>(()=>{});
      const reply=await f.runtime.request(options.method!,path);
      return new Response(JSON.stringify(reply.body || {}),{status:reply.ok?200:reply.status});
    },review(){},configure(){},
  });
  const session=new WritingWorkspaceSession(runtime);
  const pending=session.activate('planning');
  assert.equal(session.snapshot.loading,true);
  t.mock.timers.tick(WORKFLOW_READ_TIMEOUT_MS);await pending;
  assert.equal(session.snapshot.loading,false);assert.equal(session.snapshot.busy,false);
  assert.match(session.snapshot.error,/\u8d85\u65f6/);
  stall=false;await session.activate('planning');
  assert.equal(session.loadedStage,'planning');assert.equal(session.snapshot.error,'');
  assert.ok(f.calls.every(call=>call.startsWith('GET ')));
});

test("unreadable milestone history does not hide saved chapters or overwrite the history", async () => {
  const f = fixture();
  f.docs.set("bid_workflow", { revision: 7, markdown: "Damaged history" });
  await f.session.initialize();
  await f.session.activate("chapters");
  assert.ok(f.session.historyError);
  assert.equal(f.session.snapshot.error, "");
  assert.equal(f.session.models.chapters?.writer.draft?.chapters[0]?.body, "Original accepted text");
  assert.deepEqual(f.docs.get("bid_workflow"), { revision: 7, markdown: "Damaged history" });
});

test("failed initial reads can be explicitly retried without starting work", async () => {
  const f = fixture(),
    request = f.runtime.request;
  let fail = true;
  f.runtime.request = async (...args) =>
    args[1] === "/files" && fail
      ? { ok: false, status: 503, error: { message: "Unavailable" } }
      : request(...args);
  await f.session.activate("analysis");
  assert.match(f.session.snapshot.error, /Unavailable/);
  fail = false;
  await f.session.action("refresh");
  assert.equal(f.session.snapshot.error, "");
  assert.equal(f.session.loadedStage, "analysis");
  assert.ok(f.calls.every((call) => call.startsWith("GET ")));
});

test("chapter instructions persist independently and retain local text on revision conflict", async () => {
  const f = fixture();
  await f.session.activate("chapters");
  f.session.noteEdit = { chapterId: f.chapterId, text: "Keep this instruction" };
  f.session.changed();
  await f.session.action("save-instruction", f.chapterId, f.session.noteEdit.text);
  assert.equal(f.session.snapshot.dirty, false);
  assert.equal(
    JSON.parse(f.docs.get("bid_writing_notes")!.markdown)[f.chapterId],
    "Keep this instruction",
  );
  f.session.noteEdit = { chapterId: f.chapterId, text: "Unsent instruction" };
  f.session.changed();
  f.docs.set("bid_writing_notes", {
    revision: 2,
    markdown: JSON.stringify({ [f.chapterId]: "Concurrent instruction" }),
  });
  await f.session.action("save-instruction", f.chapterId, f.session.noteEdit.text);
  assert.equal(f.session.snapshot.dirty, true);
  assert.equal(f.session.noteEdit?.text, "Unsent instruction");
  assert.match(f.session.snapshot.error, /Conflict/);
  await f.session.action("discard");
  assert.equal(f.session.noteEdit, null);
  assert.equal(f.session.snapshot.dirty, false);
});

test("refresh and unrelated mutations cannot erase an unsaved manuscript", async () => {
  const f = fixture();
  await f.session.activate("chapters");
  f.session.edit = {
    chapterId: f.chapterId,
    base: "Original accepted text",
    text: "Local retained edit",
  };
  f.session.changed();
  const before = f.calls.length;
  await f.session.action("refresh");
  await f.session.action("reset");
  await f.session.tick();
  assert.equal(f.calls.length, before);
  assert.equal(f.session.edit.text, "Local retained edit");
  assert.equal(f.session.snapshot.dirty, true);
});

test("tender-only analysis can refresh its view without an old reading session or starting jobs", async () => {
  const f = fixture();
  Object.assign(f.session.models, { analysis: { tender: true } });
  assert.equal(!!f.session.hasActiveWork(), false);
  await f.session.tick();
  assert.ok(f.calls.includes("GET /tender-execution"));
  assert.ok(f.calls.every((call) => call.startsWith("GET ")));
  assert.equal(f.session.snapshot.busy, false);
});

test("starting W2 opens Xiaoyu and shows submission before the server accepts it; duplicate clicks do not submit", async () => {
  const f = fixture(), request = f.runtime.request;
  let finish!: (value: unknown) => void, opened = 0, posts = 0;
  Object.assign(f.runtime, { openAssistant: () => opened++ });
  const data = { revision: 1, basis: { files: [] }, matrixRevision: 0, run: { id: "goal", state: "running", issues: [], files: [] } };
  f.runtime.request = async (method, path, body) => {
    if (path === "/tender-execution") {
      if (method === "POST") { posts++; return new Promise(resolve => { finish = resolve; }) as never; }
      return { ok: true, body: data } as never;
    }
    return request(method, path, body);
  };
  const pending = f.session.tenderCommand("start");
  assert.equal(opened, 1); assert.equal(f.session.snapshot.tenderAction, "start");
  assert.equal(f.session.tender, null);
  await f.session.tenderCommand("start"); assert.equal(posts, 1);
  finish({ ok: true, body: data }); await pending;
  assert.equal(f.session.snapshot.tenderAction, ""); assert.equal(f.session.getSnapshot().busy, false);
  assert.equal((f.session.tender as { run: { id: string } } | null)?.run.id, "goal");
});

test("a stale human decision refreshes W2 in Chinese without replaying or discarding its input", async () => {
  const f = fixture(), request = f.runtime.request; let posts = 0;
  const data = { revision: 3, basis: { files: [] }, matrixRevision: 0, run: { id: "goal", state: "waiting", issues: [], files: [] } };
  f.session.tender = { ...data, revision: 1 };
  f.runtime.request = async (method, path, body) => {
    if (path === "/tender-execution/decision") { posts++; return { ok: false, status: 409, error: { message: "Tender execution changed; refresh before deciding" } }; }
    if (path === "/tender-execution") return { ok: true, body: data } as never;
    return request(method, path, body);
  };
  const input = { issueId: "retained", choice: "materials", note: "Retain my explanation" };
  await f.session.tenderCommand("decision", input);
  assert.equal(posts, 1); assert.equal(f.session.tender.revision, 3);
  assert.equal(input.note, "Retain my explanation");
  assert.match(f.session.snapshot.error, /\u5df2\u4fdd\u7559/);
  assert.doesNotMatch(f.session.snapshot.error, /Tender execution/);
});

test("progress-only updates and failed/recovered polling notify the UI without changing the goal", async () => {
  const f = fixture(); let done = 1, failed = false;
  f.runtime.request = async () => failed ? { ok: false, status: 503, error: { message: "Upstream unavailable" } } : { ok: true, body: { revision: 2, matrixRevision: 0, basis: {}, run: { id: "retained" }, progress: { completed: done } } } as never;
  await f.session.loadTender(); const first = f.session.snapshot.revision;
  done = 2; await f.session.loadTender();
  assert.ok(f.session.snapshot.revision > first); assert.equal(f.session.tender.progress.completed, 2);
  failed = true; await f.session.loadTender(); assert.ok(f.session.tenderError);
  const errored = f.session.snapshot.revision;
  failed = false; await f.session.loadTender(); assert.equal(f.session.tenderError, "");
  assert.ok(f.session.snapshot.revision > errored); assert.equal(f.session.tender.run.id, "retained");
});

test("a reopened production recovery uses the persisted command identity and does not invent a second restart", async () => {
  const f = fixture(), requestId = crypto.randomUUID(), sent: any[] = [];
  const production = { revision: 7, run: {state:"waiting",phase:"analysis"},
    recovery:{action:"restart-analysis",requestId},files:[] };
  f.session.production = production;
  f.runtime.request = async (method, path, body) => {
    if (path === "/production-execution") {
      if (method === "POST") sent.push(body);
      return {ok:true,body:production} as never;
    }
    return {ok:false,status:404};
  };
  await f.session.productionCommand("restart-analysis");
  assert.equal(sent.length,1); assert.equal(sent[0].requestId,requestId); assert.equal(sent[0].revision,7);
});

test("production read failure and recovery notify subscribers even when saved progress is unchanged", async () => {
  const f = fixture(), value = { revision: 3, run: { id: "retained", state: "running" }, files: [] };
  let failed = false;
  f.runtime.request = async () => failed ? { ok: false, status: 503 } as never : { ok: true, body: value } as never;
  await f.session.loadProduction(); const good = f.session.snapshot.revision;
  failed = true; await f.session.loadProduction();
  assert.equal(f.session.production, value); assert.ok(f.session.productionError);
  assert.ok(f.session.snapshot.revision > good);
  const stale = f.session.snapshot.revision;
  failed = false; await f.session.loadProduction();
  assert.equal(f.session.productionError, ""); assert.ok(f.session.snapshot.revision > stale);
});
