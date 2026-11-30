import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { syntheticRuntime, tenderAccess as access, tenderPrincipal as principal } from "./tender-runtime";
import { firstVersion, EMPTY_PROPOSAL } from "@bidproposal/shared/proposal-configuration";
import { dispatch } from "../app/workbench-server/dispatch";
import type { BidRuntime } from "../app/workbench-server/service";

export function productionCall(service: BidRuntime, path: string[], method = "GET", body?: unknown) {
  return service.run(access, () => dispatch(service, access, path, new Request("https://local.test/api/workbench/" + path.join("/"), { method, ...(body ? { headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {}) })));
}
export async function productionSeed(service: BidRuntime) {
  const result = await (await productionCall(service, ["projects"], "POST", {
    requestId: randomUUID(),
    project: { ...EMPTY_PROPOSAL, name: "\u667a\u6167\u56ed\u533a\u76d1\u6d4b\u670d\u52a1", ownerId: principal.sub },
    version: { ...firstVersion(principal.sub), requirements: { ...firstVersion(principal.sub).requirements, pages: 6 } },
    inputs: { selections: [], files: [{ name: "Tender.md", role: "tender", base64: Buffer.from("Monitor for 24 hours").toString("base64") }] },
  })).json();
  assert.ok(result.selectedId, JSON.stringify(result));
  return result.selectedId as string;
}
export async function productionCommand(service: BidRuntime, pid: string, action: string) {
  const path = ["projects", pid, "production-execution"], view = await (await productionCall(service, path)).json();
  return (await productionCall(service, path, "POST", { action, revision: view.revision, requestId: randomUUID() })).json();
}
export async function driveProduction(service: BidRuntime, pid: string, until: (view: any) => boolean = (view) => view.run.state === "completed", count = 700) {
  for (let n = 0; n < count; n++) {
    await service.tender.advance(pid); await service.planning.advance(pid); await service.manuscript.advance(pid);
    for (const job of service.jobs.list(pid, "bidproposal")) await service.jobs.tick(pid, "bidproposal", job.id);
    await new Promise((resolve) => setTimeout(resolve, 20));
    const view = await service.run(access, () => service.production.view(pid));
    if (until(view)) return view;
    assert.equal(view.run?.state, "running", JSON.stringify({ view, plan: await service.planning.view(pid), manuscript: await service.manuscript.view(pid), tender: await service.tender.view(pid) }));
  }
  assert.fail("Production did not settle: " + JSON.stringify(await service.production.view(pid)));
}
export async function productionScenario(root: string, layout: ConstructorParameters<typeof BidRuntime>[0]["layout"]) {
  const service = syntheticRuntime(root, { manuscript: true, layout, transform: productionText });
  try {
    const pid = await productionSeed(service);
    const view = await service.run(access, () => service.production.view(pid));
    assert.equal(view.run, null); assert.equal(service.jobs.list(pid, "bidproposal").length, 0);
    const start = { revision: 0, requestId: randomUUID(), action: "start" };
    const first = await (await productionCall(service, ["projects", pid, "production-execution"], "POST", start)).json();
    const replay = await (await productionCall(service, ["projects", pid, "production-execution"], "POST", start)).json();
    assert.equal(replay.run.id, first.run.id);
    await assert.rejects(service.run(access, () => service.production.command(pid, { revision: replay.revision, requestId: randomUUID(), action: "pause" }, { ...principal, sub: "another-member" })), { code: "PRODUCTION_OWNER" });
    const complete = await driveProduction(service, pid, (view) => view.run.state === "completed", 1800);
    assert.equal(complete.files.length, 2);
    assert.ok(complete.run!.approvals.length >= 2);
    const plan = service.documents.get(pid, "bidproposal", "bid_plan")!;
    assert.match(plan.markdown, /automatic/); assert.match(plan.markdown, /xiaoyu:production-v1/);
    const draft = service.documents.get(pid, "bidproposal", "bid_draft")!.markdown;
    assert.ok(!/^## Response 1\s*$/m.test(draft), "A sole section must not repeat the chapter heading");
    assert.equal(service.documents.get(pid, "bidproposal", "bid_delivery_confirmation_" + complete.run!.renderId), undefined, "Automation must never fabricate a human delivery confirmation");
    const files: Record<string, Buffer> = {};
    for (const format of ["docx", "pdf"]) {
      const ticket = await (await productionCall(service, ["projects", pid, "renders", complete.run!.renderId!, "downloads", format], "POST", {})).json();
      assert.ok(ticket.path, JSON.stringify(ticket));
      const response = await productionCall(service, ticket.path.replace("/api/workbench/", "").split("/"));
      assert.equal(response.status, 200); files[format] = Buffer.from(await response.arrayBuffer());
    }
    assert.equal(service.renders.list(pid, "bidproposal").length, 1);
    return { files, view: complete };
  } finally { service.close(); }
}
export function productionText(request: any, output: any) {
  if (request.capability === "proposal_generation" && output.kind === "content") {
    const context = request.context.find((item: any) => item.origin.kind === "connector");
    const input = JSON.parse(context.content.text), result = JSON.parse(output.content);
    if (input.chapterId && input.chapter && input.targetCharacters) {
      const paragraph = "\u5c06\u76d1\u6d4b\u4efb\u52a1\u5206\u4e3a\u91c7\u96c6\u3001\u5de1\u68c0\u3001\u5f02\u5e38\u54cd\u5e94\u548c\u590d\u6838\u56db\u4e2a\u73af\u8282\uff0c\u6309\u4efb\u52a1\u6e05\u5355\u8bb0\u5f55\u68c0\u67e5\u65f6\u95f4\u3001\u8d23\u4efb\u5c97\u4f4d\u548c\u5904\u7f6e\u7ed3\u679c\u3002\u4ee5\u4e0b\u662f\u8f6f\u4ef6\u9a8c\u8bc1\u4f7f\u7528\u7684\u5408\u6210\u65b9\u6cd5\uff0c\u4e0d\u4ee3\u8868\u4efb\u4f55\u4f01\u4e1a\u7684\u8d44\u8d28\u6216\u5b9e\u65bd\u7ecf\u5386\u3002";
      for (let n = 0; result.markdown.length < input.targetCharacters; n++) result.markdown += "\n\n" + (n + 1) + ". " + paragraph;
      return { ...output, content: JSON.stringify(result) };
    }
  }
  return output;
}
