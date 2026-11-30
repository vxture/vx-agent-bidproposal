import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";
import {
  syntheticRuntime,
  tenderAccess as access,
  tenderPrincipal as principal,
} from "../../test-support/tender-runtime";
import { dispatch } from "./dispatch";
import { firstVersion, EMPTY_PROPOSAL } from "@bidproposal/shared/proposal-configuration";
import { Requirements, DraftSession } from "@bidproposal/workbench/models";
import type { BidRuntime } from "./service";
import { readPlan, encodePlan } from "./compilations";
import { availableBranchStages } from "./compilation-branch";
const pause = () => new Promise((resolve) => setTimeout(resolve, 35));
async function call(service: BidRuntime, path: string[], method = "GET", body?: unknown) {
  return service.run(access, () =>
    dispatch(
      service,
      access,
      path,
      new Request("https://local.test/api/workbench/" + path.join("/"), {
        method,
        ...(body
          ? { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }
          : {}),
      }),
    ),
  );
}
async function seed(service: BidRuntime) {
  const project = await (
    await call(service, ["projects"], "POST", {
      requestId: randomUUID(),
      project: { ...EMPTY_PROPOSAL, name: "Planning test", ownerId: principal.sub },
      version: firstVersion(principal.sub),
      inputs: {
        selections: [],
        files: [
          {
            name: "Tender.md",
            role: "tender",
            base64: Buffer.from("Monitoring must run for 24 hours.").toString("base64"),
          },
        ],
      },
    })
  ).json();
  const pid = project.selectedId as string;
  const matrix = new Requirements({});
  matrix.rows = [
    {
      id: "r1",
      text: "Monitoring",
      quote: "Monitoring must run for 24 hours.",
      location: "Tender page 1",
      category: "technical",
      origin: "manual",
      confirmed: true,
    },
  ];
  service.documents.put(pid, "bidproposal", "bid_requirements", matrix.encode(), 0);
  return pid;
}
test("W3 persists one goal, waits for the real human checkpoint, then adopts once after restart", async () => {
  const root = mkdtempSync(join(tmpdir(), "w3-runtime-"));
  let service = syntheticRuntime(root);
  try {
    const pid = await seed(service),
      path = ["projects", pid, "planning-execution"];
    const originalMatrix = service.documents.get(pid, "bidproposal", "bid_requirements")!;
    const matrix = new Requirements({});
    matrix.rows = Requirements.decode(originalMatrix.markdown);
    matrix.rows.push({
      id: "historical",
      text: "Old term",
      quote: "Old",
      location: "Old tender",
      category: "technical",
      origin: "manual",
      confirmed: false,
      structure: { schema: 1, state: "superseded", scope: "shared", attributes: [], relations: [] },
    });
    service.documents.put(
      pid,
      "bidproposal",
      "bid_requirements",
      matrix.encode(),
      originalMatrix.revision,
    );
    assert.ok(
      availableBranchStages(service, pid).includes("planning"),
      "Superseded history is not an active confirmation blocker",
    );
    const originalId = randomUUID(),
      row = service.documents.get(pid, "bidproposal", "bid_plan")!;
    service.documents.put(
      pid,
      "bidproposal",
      "bid_plan",
      encodePlan({
        ...readPlan(row.markdown),
        outline: [{ id: originalId, title: "Original response", requirementIds: ["r1"] }],
      }),
      row.revision,
    );
    const savedDraft = new DraftSession({});
    savedDraft.chapters = [
      { id: originalId, title: "Original response", body: "Original human body" },
    ];
    const originalText = savedDraft.encode();
    service.documents.put(pid, "bidproposal", "bid_draft", originalText, 0);
    let view = await (await call(service, path)).json();
    assert.equal(view.run, null);
    assert.equal(service.jobs.list(pid, "bidproposal").length, 0);
    const start = { requestId: randomUUID(), revision: view.revision, action: "start" };
    await call(service, path, "POST", start);
    await call(service, path, "POST", start);
    for (let i = 0; i < 200; i++) {
      await service.planning.advance(pid);
      await pause();
      view = await (await call(service, path)).json();
      assert.ok(!["error", "stale"].includes(view.run.state), JSON.stringify(view.run));
      if (view.run.state === "waiting") break;
    }
    assert.equal(view.run.state, "waiting", JSON.stringify(view.run));
    assert.ok(view.candidate.report.valid);
    assert.equal(view.plan.approved, false);
    assert.equal(view.candidate.outline[0].pageBudget, 80);
    assert.equal(view.candidate.outline[0].sections.length, 8);
    assert.equal(service.jobs.list(pid, "bidproposal").length, 1);
    assert.ok(service.jobs.list(pid, "bidproposal")[0]!.contextApproval);
    const candidateId = view.candidate.outline[0].id;
    assert.equal(candidateId, originalId);
    service.close();
    service = syntheticRuntime(root);
    view = await (await call(service, path)).json();
    assert.equal(view.candidate.outline[0].id, candidateId);
    const accept = { requestId: randomUUID(), revision: view.revision, action: "accept" };
    await call(service, path, "POST", accept);
    await call(service, path, "POST", accept);
    for (let i = 0; i < 160; i++) {
      await service.planning.advance(pid);
      await pause();
      view = await (await call(service, path)).json();
      if (view.run.state === "completed") break;
      assert.notEqual(view.run.state, "error", JSON.stringify(view.run));
    }
    assert.equal(view.run.state, "completed", JSON.stringify(view.run));
    assert.equal(view.plan.approved, true);
    assert.equal(view.plan.outline[0].id, candidateId);
    assert.equal(view.plan.confirmation.by, principal.sub);
    assert.equal(service.documents.get(pid, "bidproposal", "bid_draft")!.markdown, originalText);
    assert.equal(service.jobs.list(pid, "bidproposal").length, 1);
    assert.doesNotMatch(JSON.stringify(view), /local-w2-session|runtime_auth_/);
    const other = { ...access, principal: { ...principal, sub: "other" } };
    await assert.rejects(
      service.run(other, () =>
        service.planning.command(
          pid,
          { requestId: randomUUID(), revision: view.revision, action: "start" },
          other.principal,
        ),
      ),
      /original member/,
    );
  } finally {
    service.close();
    assert.ok(root.startsWith(join(tmpdir(), "w3-runtime-")));
    rmSync(root, { recursive: true, force: true });
  }
});
test("manual outline writes reject concurrent revisions and preserve saved plans and draft bodies", async () => {
  const root = mkdtempSync(join(tmpdir(), "w3-runtime-")),
    service = syntheticRuntime(root);
  try {
    const pid = await seed(service),
      path = ["projects", pid, "planning-execution"];
    let view = await (await call(service, path)).json();
    const chapter = { id: randomUUID(), title: "Retained", requirementIds: ["r1"] };
    const draft = new DraftSession({});
    draft.chapters = [{ ...chapter, body: "Original human manuscript" }];
    const originalDraft = draft.encode();
    service.documents.put(pid, "bidproposal", "bid_draft", originalDraft, 0);
    const input = {
      requestId: randomUUID(),
      revision: view.revision,
      action: "save-outline",
      planRevision: view.planRevision,
      matrixRevision: view.matrixRevision,
      outline: [chapter],
    };
    view = await (await call(service, path, "POST", input)).json();
    assert.equal(view.plan.outline[0].id, chapter.id);
    await assert.rejects(
      call(service, path, "POST", { ...input, requestId: randomUUID(), revision: view.revision }),
      /changed/,
    );
    const confirm = {
      requestId: randomUUID(),
      revision: view.revision,
      action: "confirm-outline",
      planRevision: view.planRevision,
      matrixRevision: view.matrixRevision,
    };
    view = await (await call(service, path, "POST", confirm)).json();
    assert.equal(view.plan.approved, true);
    assert.equal(view.plan.outline[0].sections.length, 8);
    assert.equal(service.jobs.list(pid, "bidproposal").length, 0);
    assert.equal(service.documents.get(pid, "bidproposal", "bid_draft")!.markdown, originalDraft);
    const runtimeDocuments = service.documents,
      put = runtimeDocuments.put.bind(runtimeDocuments);
    let inject = true;
    runtimeDocuments.put = ((id, product, key, markdown, revision) => {
      if (key === "bid_planning_execution" && inject) {
        const run = JSON.parse(markdown);
        if (!run.pendingWrite && run.commands?.at(-1)?.action === "save-outline") {
          inject = false;
          throw Error("Simulated response interruption after saving the plan");
        }
      }
      return put(id, product, key, markdown, revision);
    }) as typeof runtimeDocuments.put;
    const pending = {
      requestId: randomUUID(),
      revision: view.revision,
      action: "save-outline",
      planRevision: view.planRevision,
      matrixRevision: view.matrixRevision,
      outline: view.plan.outline.map((chapter: { title: string }) => ({
        ...chapter,
        title: "Retained after interrupted save",
      })),
    };
    await assert.rejects(call(service, path, "POST", pending), /interruption/);
    runtimeDocuments.put = put;
    const savedRevision = service.documents.get(pid, "bidproposal", "bid_plan")!.revision;
    view = await (await call(service, path, "POST", pending)).json();
    assert.equal(view.plan.outline[0].title, "Retained after interrupted save");
    assert.equal(
      view.planRevision,
      savedRevision,
      "Retry finalizes the receipt without a second plan write",
    );
    assert.equal(view.run.pendingWrite, undefined);
    assert.equal(service.documents.get(pid, "bidproposal", "bid_draft")!.markdown, originalDraft);
  } finally {
    service.close();
    assert.ok(root.startsWith(join(tmpdir(), "w3-runtime-")));
    rmSync(root, { recursive: true, force: true });
  }
});

test("paused goals do no work and changed sources cannot apply a late candidate to another version", async () => {
  const root = mkdtempSync(join(tmpdir(), "w3-runtime-")),
    service = syntheticRuntime(root);
  try {
    const pid = await seed(service),
      other = await seed(service),
      path = ["projects", pid, "planning-execution"];
    let view = await (await call(service, path)).json();
    view = await (
      await call(service, path, "POST", {
        requestId: randomUUID(),
        revision: view.revision,
        action: "start",
      })
    ).json();
    view = await (
      await call(service, path, "POST", {
        requestId: randomUUID(),
        revision: view.revision,
        action: "pause",
      })
    ).json();
    await service.planning.advance(pid);
    assert.equal((await (await call(service, path)).json()).run.state, "paused");
    assert.equal(
      (await (await call(service, ["projects", other, "planning-execution"])).json()).run,
      null,
    );
    view = await (
      await call(service, path, "POST", {
        requestId: randomUUID(),
        revision: view.revision,
        action: "resume",
      })
    ).json();
    for (let i = 0; i < 160; i++) {
      await service.planning.advance(pid);
      await pause();
      view = await (await call(service, path)).json();
      if (view.run.state === "waiting") break;
      assert.ok(!["error", "stale"].includes(view.run.state), JSON.stringify(view.run));
    }
    assert.equal(view.run.state, "waiting");
    const original = service.documents.get(pid, "bidproposal", "bid_plan")!;
    const row = service.documents.get(pid, "bidproposal", "bid_requirements")!;
    const changed = row.markdown.replace("Monitoring |", "Changed monitoring |");
    service.documents.put(pid, "bidproposal", "bid_requirements", changed, row.revision);
    await service.planning.advance(pid);
    view = await (await call(service, path)).json();
    assert.equal(view.run.state, "stale");
    assert.equal(view.candidate, null);
    await assert.rejects(
      call(service, path, "POST", {
        requestId: randomUUID(),
        revision: view.revision,
        action: "accept",
      }),
      /decision/,
    );
    assert.equal(
      service.documents.get(pid, "bidproposal", "bid_plan")!.markdown,
      original.markdown,
    );
    assert.equal(service.jobs.list(other, "bidproposal").length, 0);
  } finally {
    service.close();
    assert.ok(root.startsWith(join(tmpdir(), "w3-runtime-")));
    rmSync(root, { recursive: true, force: true });
  }
});
