/** Explicit Linux acceptance: actual product layout, conversion and download routes. */
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { createHash } from "node:crypto";
import { productionScenario, productionCall, productionSeed } from "./production-scenario";
import { syntheticRuntime, tenderPrincipal as principal, tenderAccess as access } from "./tender-runtime";
import { serverLayout } from "../app/workbench-server/layout-engine";
import { PlanSession } from "@bidproposal/workbench/models";
import { defaultPageFurniture } from "@bidproposal/shared/page-furniture";
async function main() {
if (process.platform !== "linux") throw Error("Run the production Writer acceptance on Linux");
const root = mkdtempSync(join(tmpdir(), "bid-writer-acceptance-"));
const out = resolve("test-results/production"); mkdirSync(out, { recursive: true });
try {
  const result = await productionScenario(root, serverLayout);
  for (const [format, bytes] of Object.entries(result.files)) writeFileSync(join(out, "automatic-proposal." + format), bytes);
  writeFileSync(join(out, "execution.json"), JSON.stringify(result.view, null, 2));
  const service = syntheticRuntime(root, { manuscript: true, layout: serverLayout });
  try {
    const bytes = result.files.docx!, hash = createHash("sha256").update(bytes).digest("hex");
    const item = await (await productionCall(service, ["library"], "POST", { name: "Layout-template.docx", category: "template_other", base64: bytes.toString("base64") })).json();
    assert.ok(item.id, JSON.stringify(item));
    const path = ["library", item.id, "versions", "1"];
    const preview = await productionCall(service, [...path, "preview"]);
    assert.equal(preview.status, 200); assert.equal(preview.headers.get("content-type"), "application/pdf");
    assert.equal(preview.headers.get("x-original-sha256"), hash);
    writeFileSync(join(out, "uploaded-template-preview.pdf"), Buffer.from(await preview.arrayBuffer()));
    const original = Buffer.from(await (await productionCall(service, [...path, "file"])).arrayBuffer());
    assert.deepEqual(original, bytes, "Preview never replaces the uploaded DOCX");
    await assert.rejects(productionCall(service, ["library", item.id, "versions", "2", "preview"]), { status: 404 });
    const pid = await productionSeed(service);
    const file = await service.run(access, () => service.upload(pid, "Layout-template.docx", bytes, principal));
    const internal = await productionCall(service, ["projects", pid, "files", file.id, "preview"]);
    assert.equal(internal.status, 200); assert.equal(internal.headers.get("x-original-sha256"), hash);
    assert.deepEqual(Buffer.from(await internal.arrayBuffer()), Buffer.from(await (await productionCall(service, [...path, "preview"])).arrayBuffer()));
    // Select the uploaded fixed original as the layout template and drive the same product chain.
    const bridge = { request: async (method: string, path: string, body?: unknown) => {
      const response = await productionCall(service, ["projects", pid, ...path.split("/").slice(1)], method, body);
      return { ok: response.ok, status: response.status, body: await response.json() };
    } };
    const plan = new PlanSession(bridge); await plan.load();
    Object.assign(plan.value, { template: { id: file.id, name: file.name, hash: file.hash } }); await plan.save();
    const settings = service.documents.get(pid, "bidproposal", "bid_delivery_settings")!;
    service.documents.put(pid, "bidproposal", settings.id, JSON.stringify({ ...JSON.parse(settings.markdown), template: plan.value.template, pageFurniture: defaultPageFurniture(true) }), settings.revision);
    // The model remains a declared fixture; the Writer engine, template and files are real.
    service.close();
    const { productionText, productionCommand, driveProduction } = await import("./production-scenario");
    const templated = syntheticRuntime(root, { manuscript: true, transform: productionText, layout: serverLayout });
    try {
      await productionCommand(templated, pid, "start");
      const complete = await driveProduction(templated, pid, (view) => view.run.state === "completed", 1800);
      const render = templated.renders.get(pid, "bidproposal", complete.run!.renderId!)!;
      assert.equal(render.template?.hash, hash);
      for (const format of ["docx", "pdf"]) writeFileSync(join(out, "template-proposal." + format), Buffer.from(templated.renders.file(pid, "bidproposal", render.id, format).base64, "base64"));
    } finally { templated.close(); }
  } finally { service.close(); }
} finally { rmSync(root, { recursive: true, force: true }); }
}
void main().catch((error) => { console.error(error); process.exitCode = 1; });
