import test from "node:test";
import assert from "node:assert/strict";
import { workflowContextFacts } from "./context-facts.mjs";

test('requirements header includes pending rows and never counts their stale confirmed flag',()=>{
  const session={snapshot:{},tender:{run:{state:'waiting',files:[],issues:[]},requirements:[
    {confirmed:true,structure:{state:'active'}},{confirmed:true,structure:{state:'pending'}},
    {confirmed:false,structure:{state:'pending'}},{confirmed:true,structure:{state:'excluded'}},
    {confirmed:true,structure:{state:'superseded'}},
  ]}};
  const before=JSON.stringify(session);
  assert.equal(workflowContextFacts('requirements',session).metric,'\u5df2\u786e\u8ba4 1/3 \u9879');
  assert.equal(JSON.stringify(session),before);
});

test("tender metric uses selected evidence and effective requirements while requests follow the version", () => {
  const session = {
    snapshot: {},
    models: {},
    tender: {
      run: {
        state: "running",
        phase: "verification",
        issues: [{ state: "open" }, { state: "resolved" }],
        files: [
          { role: "tender", state: "verified" },
          { role: "clarification", state: "verifying" },
          { role: "template", state: "verified" },
          { role: "reference", state: "verified" },
          { role: "attachment", state: "verified", excluded: true },
        ],
      },
      requirements: [
        { confirmed: true },
        { confirmed: false, structure: { state: "active" } },
        { confirmed: true, structure: { state: "superseded" } },
      ],
    },
  };
  assert.equal(workflowContextFacts("analysis", session).metric, "\u5df2\u6838\u9a8c 1/2 \u4efd");
  assert.equal(
    workflowContextFacts("requirements", session).metric,
    "\u5df2\u786e\u8ba4 1/2 \u9879",
  );
  assert.equal(workflowContextFacts("analysis", session).state, "verification");
  assert.equal(workflowContextFacts("chapters", session).requests, 1);
  assert.equal(workflowContextFacts("chapters", session).metric, "");
});

test("one saved stage metric respects response scope, unfinished chapters and unresolved review findings", () => {
  const session = {
    snapshot: { status: { items: [{ id: "review", reportReady: true }] } },
    models: {
      planning: {
        plan: { value: { volume: "technical", outline: [{ requirementIds: ["a"] }] } },
        matrix: {
          rows: [
            { id: "a", category: "technical" },
            { id: "b", category: "technical" },
            { id: "c", category: "commercial" },
          ],
        },
      },
      chapters: { writer: { value: { items: [{ state: "done" }, { state: "candidate" }] } } },
      review: {
        review: {
          reports: [{}],
          findings: [{ id: "a" }, { id: "b" }],
          decisions: { a: { state: "dismissed" } },
        },
      },
      export: { delivery: { job: { state: "running", formats: [] } } },
    },
  };
  assert.equal(workflowContextFacts("planning", session).metric, "\u5f85\u8986\u76d6 1 \u9879");
  assert.equal(workflowContextFacts("chapters", session).metric, "\u5df2\u5b8c\u6210 1/2 \u7ae0");
  assert.equal(workflowContextFacts("review", session).metric, "\u5f85\u5904\u7406 1 \u9879");
  assert.equal(workflowContextFacts("export", session).metric, "");
  assert.equal(
    workflowContextFacts("export", {
      ...session,
      models: { export: { delivery: { job: { state: "completed", formats: ["docx", "pdf"] } } } },
    }).metric,
    "DOCX \u00b7 PDF",
  );
});

test("missing, loading or invalidated facts never become a fabricated zero or a current result", () => {
  for (const session of [
    undefined,
    { snapshot: {}, models: {} },
    { snapshot: { loading: true }, models: {} },
    {
      snapshot: { status: { items: [{ id: "analysis", stale: true }] } },
      models: {},
      tender: { run: null, requirements: [], basis: { files: [] } },
    },
  ]) {
    assert.equal(workflowContextFacts("analysis", session).metric, "");
  }
});

test("suspended task evidence overrides the broad running label in the shared header", () => {
  const data = {
    run: { state: "running", phase: "analysis", issues: [], files: [{ id: "main", state: "analyzing" }] },
    progress: { files: [{ fileId: "main", analysis: { state: "running", completed: 4, total: 12, current: { batch: 5, taskState: "suspended", driver: "idle" } } }] },
    requirements: [],
  };
  assert.equal(workflowContextFacts("analysis", { tender: data, snapshot: {}, models: {} }).state, "suspended");
});
