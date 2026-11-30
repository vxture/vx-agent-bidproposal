import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import {
  syntheticRuntime,
  tenderAccess as access,
  tenderPrincipal as principal,
} from "../../test-support/tender-runtime";
import {
  Requirements,
  PlanSession,
  DraftSession,
  budgetOutline,
} from "@bidproposal/workbench/models";
import { dispatch } from "./dispatch";
import {
  firstVersion,
  EMPTY_PROPOSAL,
} from "@bidproposal/shared/proposal-configuration";
import type { BidRuntime } from "./service";
const pause = () => new Promise((r) => setTimeout(r, 25));
async function call(
  service: BidRuntime,
  path: string[],
  method = "GET",
  body?: unknown,
) {
  return service.run(access, () =>
    dispatch(
      service,
      access,
      path,
      new Request("https://local.test/api/workbench/" + path.join("/"), {
        method,
        ...(body
          ? {
              headers: { "content-type": "application/json" },
              body: JSON.stringify(body),
            }
          : {}),
      }),
    ),
  );
}
async function seed(service: BidRuntime) {
  const created = await (
    await call(service, ["projects"], "POST", {
      requestId: randomUUID(),
      project: {
        ...EMPTY_PROPOSAL,
        name: "Manuscript test",
        ownerId: principal.sub,
      },
      version: firstVersion(principal.sub),
      inputs: {
        selections: [],
        files: [
          {
            name: "Tender.md",
            role: "tender",
            base64: Buffer.from("Monitor for 24 hours").toString("base64"),
          },
        ],
      },
    })
  ).json();
  const pid = created.selectedId as string;
  const bridge = {
    request: async (method: string, path: string, body?: unknown) => {
      try {
        const r = await call(
          service,
          ["projects", pid, ...path.split("/").slice(1)],
          method,
          body,
        );
        return { ok: r.ok, status: r.status, body: await r.json() };
      } catch (e) {
        return {
          ok: false,
          status: (e as { status?: number }).status || 500,
          error: { message: (e as Error).message },
        };
      }
    },
  };
  const matrix = new Requirements(bridge);
  matrix.rows = [
    {
      id: "r1",
      category: "technical",
      text: "Proposed monitoring method",
      quote: "Monitor for 24 hours",
      location: "Tender 1",
      origin: "manual",
      confirmed: true,
    },
  ];
  await matrix.save();
  const plan = new PlanSession(bridge);
  await plan.load();
  plan.value.pages = 40;
  plan.value.outline = budgetOutline(
    [
      {
        id: randomUUID(),
        title: "Monitoring",
        requirementIds: ["r1"],
        purpose: "Describe a proposed method",
      },
      {
        id: randomUUID(),
        title: "Verification",
        requirementIds: ["r1"],
        purpose: "Describe tests",
      },
    ],
    40,
  );
  plan.value.requirementsRevision = matrix.revision;
  plan.approve(matrix);
  await plan.save();
  return { pid, bridge, plan };
}
async function command(
  service: BidRuntime,
  pid: string,
  action: string,
  payload = {},
) {
  const path = ["projects", pid, "manuscript-execution"];
  const view = await (await call(service, path)).json();
  return (
    await call(service, path, "POST", {
      requestId: randomUUID(),
      revision: view.revision,
      action,
      ...payload,
    })
  ).json();
}
async function advanceUntil(
  service: BidRuntime,
  pid: string,
  predicate: (v: any) => boolean,
) {
  let v: any;
  for (let n = 0; n < 240; n++) {
    await service.manuscript.advance(pid);
    await pause();
    v = await (
      await call(service, ["projects", pid, "manuscript-execution"])
    ).json();
    assert.ok(
      !["error", "stale"].includes(v.run?.state),
      JSON.stringify(v.run),
    );
    if (predicate(v)) return v;
  }
  assert.fail("Manuscript did not reach expected state: " + JSON.stringify(v));
}
test("W4 exact section budgets, real checkpoints, restart, partial update, manual history and scope isolation", async () => {
  const root = mkdtempSync(join(tmpdir(), "w4-runtime-"));
  let service = syntheticRuntime(root, { manuscript: true });
  try {
    const { pid, plan, bridge } = await seed(service),
      path = ["projects", pid, "manuscript-execution"];
    let view = await (await call(service, path)).json();
    assert.equal(view.run, null);
    assert.equal(
      service.jobs.list(pid, "bidproposal").length,
      0,
      "GET must not launch work",
    );
    const input = {
      requestId: randomUUID(),
      revision: view.revision,
      action: "start-writing",
    };
    await call(service, path, "POST", input);
    await call(service, path, "POST", input);
    view = await advanceUntil(service, pid, (v) =>
      v.writing.some((c: any) => c.checkpoints.length),
    );
    const job = service.jobs.list(pid, "bidproposal")[0]!;
    assert.equal(
      job.steps.length,
      2,
      "20 page chapter is two 6000 character sections",
    );
    assert.equal(
      job.steps.reduce(
        (n, s) => n + JSON.parse(s.context!.markdown).targetCharacters,
        0,
      ),
      12000,
    );
    const originalJobId = job.id;
    service.close();
    service = syntheticRuntime(root, { manuscript: true });
    view = await (await call(service, path)).json();
    assert.equal(service.jobs.list(pid, "bidproposal")[0]!.id, originalJobId);
    for (let n = 0; n < 12 && view.run.state !== "completed"; n++) {
      const task = view.writing.flatMap((c: any) => c.checkpoints)[0];
      if (task)
        await command(service, pid, "checkpoint", {
          taskId: task.taskId,
          approve: true,
        });
      view = await advanceUntil(
        service,
        pid,
        (v) =>
          v.writing.some((c: any) => c.checkpoints.length) ||
          v.run.state === "completed",
      );
    }
    assert.equal(view.run.state, "completed");
    const draft = new DraftSession({
      request: async (method: string, path: string, body?: unknown) => {
        const r = await call(
          service,
          ["projects", pid, ...path.split("/").slice(1)],
          method,
          body,
        );
        return { ok: r.ok, status: r.status, body: await r.json() };
      },
    });
    await draft.load();
    assert.equal(draft.chapters.length, 2);
    assert.ok(draft.chapters.every((c: any) => c.body.includes("24 hours")));
    const secondBody = draft.chapters[1].body,
      firstBody = draft.chapters[0].body;
    await command(service, pid, "save-chapter", {
      chapterId: (plan.value.outline as { id: string }[])[0]!.id,
      baseBody: firstBody,
      body: firstBody + "\n\nHuman detail",
    });
    const before = service.documents.get(
      pid,
      "bidproposal",
      "bid_draft",
    )!.markdown;
    await assert.rejects(
      command(service, pid, "save-chapter", {
        chapterId: (plan.value.outline as { id: string }[])[0]!.id,
        baseBody: firstBody,
        body: "stale overwrite",
      }),
      /changed/,
    );
    assert.equal(
      service.documents.get(pid, "bidproposal", "bid_draft")!.markdown,
      before,
    );
    await command(service, pid, "discard-command");
    view = await command(service, pid, "update-chapters", {
      chapterIds: [(plan.value.outline as { id: string }[])[0]!.id],
    });
    for (let n = 0; n < 8 && view.run.state !== "completed"; n++) {
      view = await advanceUntil(
        service,
        pid,
        (v) =>
          v.writing.some((c: any) => c.checkpoints.length) ||
          v.run.state === "completed",
      );
      const task = view.writing.flatMap((c: any) => c.checkpoints)[0];
      if (task)
        await command(service, pid, "checkpoint", {
          taskId: task.taskId,
          approve: true,
        });
    }
    await draft.load();
    assert.equal(
      draft.chapters[1].body,
      secondBody,
      "Unselected manual text is retained",
    );
    const writing = JSON.parse(
      service.documents
        .get(pid, "bidproposal", "bid_writing")!
        .markdown.slice("# Bid writing progress\n\n".length),
    );
    assert.ok(writing.items[0].history.length >= 2);
    await assert.rejects(
      call(service, ["projects", pid, "documents", "bid_draft"], "PUT", {
        revision: draft.revision,
        markdown: "tamper",
      }),
      /workflow/,
    );
    const other = await seed(service);
    assert.equal(
      (
        await (
          await call(service, ["projects", other.pid, "manuscript-execution"])
        ).json()
      ).run,
      null,
    );
    assert.equal(service.jobs.list(other.pid, "bidproposal").length, 0);
  } finally {
    service.close();
    assert.ok(root.startsWith(join(tmpdir(), "w4-runtime-")));
    rmSync(root, { recursive: true, force: true });
  }
});
test("W5 report with findings is not passed; revision adoption triggers review of actual changed body", async () => {
  const root = mkdtempSync(join(tmpdir(), "w5-runtime-"));
  const service = syntheticRuntime(root, { manuscript: true });
  try {
    const { pid, plan, bridge } = await seed(service);
    const draft = new DraftSession(bridge);
    draft.chapters = plan.value.outline.map((c: any) => ({
      id: c.id,
      title: c.title,
      body: "Proposed monitoring for 24 hours. NEEDS_REVISION",
    }));
    await draft.save();
    await command(service, pid, "start-review");
    let view = await advanceUntil(
      service,
      pid,
      (v) => v.run.state === "completed",
    );
    assert.equal(view.review.ready, true);
    assert.equal(view.review.passed, false);
    assert.ok(view.review.open >= 2);
    const row = service.documents.get(pid, "bidproposal", "bid_review")!,
      old = JSON.parse(row.markdown);
    const job = service.jobs.get(pid, "bidproposal", old.spec.id)!;
    const findingId = job.id + ":" + job.steps[0].id + ":0";
    await assert.rejects(
      command(service, pid, "decide-finding", {
        findingId,
        decision: { state: "dismissed", note: "" },
      }),
      /1600/,
    );
    await command(service, pid, "discard-command");
    await command(service, pid, "decide-finding", {
      findingId,
      decision: {
        state: "dismissed",
        note: "Accepted non-blocking wording for this review",
      },
    });
    const decision = JSON.parse(
      service.documents.get(pid, "bidproposal", "bid_review_decisions")!
        .markdown,
    )[findingId];
    assert.equal(decision.by, principal.sub);
    assert.equal(decision.jobId, old.spec.id);
    assert.deepEqual(decision.binding, old.spec.sources);
    await command(service, pid, "decide-finding", {
      findingId,
      decision: { state: "open", note: "Improve wording" },
    });
    await command(service, pid, "revise-finding", { findingId });
    for (let n = 0; n < 10; n++) {
      view = await advanceUntil(
        service,
        pid,
        (v) =>
          v.writing.some((c: any) => c.checkpoints.length) ||
          v.run.phase === "review",
      );
      if (view.run.phase === "review") break;
      const task = view.writing.flatMap((c: any) => c.checkpoints)[0];
      if (task)
        await command(service, pid, "checkpoint", {
          taskId: task.taskId,
          approve: true,
        });
    }
    view = await advanceUntil(
      service,
      pid,
      (v) => v.run.phase === "review" && v.run.state === "completed",
    );
    assert.notEqual(view.run.revisionLink.recheckId, old.spec.id);
    assert.equal(view.review.stale, false);
    assert.ok(view.review.open >= 1, "Unchanged chapter finding remains open");
    assert.ok(
      service.documents.list(pid, "bidproposal", "bid_review_archive_").length,
    );
    assert.equal(view.review.passed, false);
    const readiness = await (
      await call(service, ["projects", pid, "delivery-readiness"])
    ).json();
    assert.equal(readiness.ready, false);
    assert.equal(
      readiness.checks.find((c: any) => c.id === "review").ok,
      false,
    );
    await assert.rejects(
      command(service, pid, "confirm-delivery", {
        renderId: randomUUID(),
        note: "Test",
      }),
      /Unknown output/,
    );
  } finally {
    service.close();
    assert.ok(root.startsWith(join(tmpdir(), "w5-runtime-")));
    rmSync(root, { recursive: true, force: true });
  }
});
test("W6 draft render remains downloadable, confirmation binds actual output, later body changes retain historical bytes", async () => {
  const root = mkdtempSync(join(tmpdir(), "w6-runtime-"));
  let layouts = 0;
  const service = syntheticRuntime(root, {
    manuscript: true,
    layout: async () => {
      layouts++;
      return {
        docx: Buffer.from("synthetic-docx-" + layouts),
        pdf: Buffer.from("%PDF-synthetic-" + layouts),
        pages: 2,
        warnings: [],
        engine: "synthetic-layout-v1",
      };
    },
  });
  try {
    const { pid, plan, bridge } = await seed(service),
      draft = new DraftSession(bridge);
    draft.chapters = plan.value.outline.map((c: any) => ({
      id: c.id,
      title: c.title,
      body: "Proposed monitoring for 24 hours with roles, records and verification.",
    }));
    await draft.save();
    const renderCommand = {
      requestId: randomUUID(),
      revision: 0,
      action: "render",
    };
    await call(
      service,
      ["projects", pid, "manuscript-execution"],
      "POST",
      renderCommand,
    );
    await call(
      service,
      ["projects", pid, "manuscript-execution"],
      "POST",
      renderCommand,
    );
    await advanceUntil(service, pid, (v) => v.run.state === "completed");
    assert.equal(layouts, 1);
    let readiness = await (
      await call(service, ["projects", pid, "delivery-readiness"])
    ).json();
    assert.equal(readiness.ready, false);
    assert.equal(readiness.confirmation, null);
    const renderId = readiness.renderId;
    const bytes = await (
      await call(service, [
        "projects",
        pid,
        "renders",
        renderId,
        "files",
        "pdf",
      ])
    ).json();
    assert.ok(bytes.base64);
    assert.equal(
      service.documents.get(
        pid,
        "bidproposal",
        "bid_delivery_confirmation_" + renderId,
      ),
      undefined,
    );
    await assert.rejects(
      command(service, pid, "confirm-delivery", {
        renderId,
        note: "Review not complete",
      }),
      /checks are incomplete/,
    );
    const failedCommand = await (
      await call(service, ["projects", pid, "manuscript-execution"])
    ).json();
    await service.manuscript.advance(pid);
    assert.equal(
      (
        await (
          await call(service, ["projects", pid, "manuscript-execution"])
        ).json()
      ).revision,
      failedCommand.revision,
      "A failed command waits for explicit recovery; scheduled ticks cannot race the recovery revision",
    );
    await command(service, pid, "discard-command");
    await command(service, pid, "start-review");
    await advanceUntil(service, pid, (v) => v.run.state === "completed");
    const review = JSON.parse(
      service.documents.get(pid, "bidproposal", "bid_review")!.markdown,
    );
    const job = service.jobs.get(pid, "bidproposal", review.spec.id)!;
    // Manually authored bodies have no fabricated historical enterprise source record.
    for (const step of job.steps)
      await command(service, pid, "decide-finding", {
        findingId: job.id + ":" + step.id + ":0",
        decision: {
          state: "dismissed",
          note: "Manually authored proposed method; no historical enterprise assertion is made",
        },
      });
    await command(service, pid, "render");
    await advanceUntil(service, pid, (v) => v.run.state === "completed");
    readiness = await (
      await call(service, ["projects", pid, "delivery-readiness"])
    ).json();
    assert.equal(readiness.ready, true, JSON.stringify(readiness.checks));
    const currentId = readiness.renderId;
    await command(service, pid, "confirm-delivery", {
      renderId: currentId,
      note: "Verified current body and the selected output for this test",
    });
    readiness = await (
      await call(service, ["projects", pid, "delivery-readiness"])
    ).json();
    assert.equal(readiness.confirmationCurrent, true);
    assert.equal(readiness.confirmation.by, principal.sub);
    const record = service.documents.get(
      pid,
      "bidproposal",
      "bid_delivery_confirmation_" + currentId,
    )!;
    await assert.rejects(
      call(service, ["projects", pid, "documents", record.id], "PUT", {
        revision: record.revision,
        markdown: "forged",
      }),
      /workflow/,
    );
    const body = service.documents.get(pid, "bidproposal", "bid_draft")!;
    service.documents.put(
      pid,
      "bidproposal",
      "bid_draft",
      body.markdown + "\nNew actual body change",
      body.revision,
    );
    readiness = await (
      await call(service, ["projects", pid, "delivery-readiness"])
    ).json();
    assert.equal(readiness.ready, false);
    assert.equal(readiness.confirmationCurrent, false);
    assert.equal(
      service.documents.get(
        pid,
        "bidproposal",
        "bid_delivery_confirmation_" + currentId,
      )!.markdown,
      record.markdown,
    );
    assert.deepEqual(
      await (
        await call(service, [
          "projects",
          pid,
          "renders",
          renderId,
          "files",
          "pdf",
        ])
      ).json(),
      bytes,
    );
  } finally {
    service.close();
    assert.ok(root.startsWith(join(tmpdir(), "w6-runtime-")));
    rmSync(root, { recursive: true, force: true });
  }
});
