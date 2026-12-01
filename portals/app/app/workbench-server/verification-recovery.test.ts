import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";
import { syntheticRuntime, tenderAccess as access, tenderPrincipal as principal } from "../../test-support/tender-runtime";
import { firstVersion, EMPTY_PROPOSAL } from "@bidproposal/shared/proposal-configuration";
import { dispatch } from "./dispatch";
import { verificationRecoveryKey } from "./verification-recovery";
import type { BidRuntime } from "./service";

for (const mode of ["pass", "negative", "prose", "restart", "inflight-restart", "changed", "paused", "wrong-owner"]) {
  test(`verification-only recovery preserves the generated output: ${mode}`, async (t) => {
    const root = mkdtempSync(join(tmpdir(), "bid-review-only-"));
    let service: BidRuntime, stopped = false, repairCalls = 0, release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    const generated: string[] = [];
    const options = {transform: async (request: any, result: any) => {
      if (!request.capability.startsWith("verify:")) { generated.push(JSON.stringify(result)); return result; }
      if (request.capability !== "verify:tender_relation_check") return result;
      if (!stopped) { stopped = true; return {kind:"content",content:"A relationship JSON instead of a verdict"}; }
      repairCalls++;
      if (["changed", "paused", "inflight-restart"].includes(mode)) await gate;
      if (mode === "negative") return {kind:"verdict",passed:false,reason:"Source does not support the result"};
      if (mode === "prose") return {kind:"content",content:"Looks fine"};
      return {kind:"verdict",passed:true,reason:"Pinned evidence supports the saved result"};
    }};
    service = syntheticRuntime(root, options);
    const manualDriver = () => t.mock.method(service.tender as unknown as {schedule:()=>void},'schedule',()=>{});
    manualDriver();
    const call = (path: string[], method="GET", body?: unknown) => service.run(access, () => dispatch(service, access, path,
      new Request("https://local.test/api/workbench/" + path.join("/"), {method,...(body ? {headers:{"content-type":"application/json"},body:JSON.stringify(body)} : {})})));
    try {
      const created = await (await call(["projects"], "POST", {requestId:randomUUID(),project:{...EMPTY_PROPOSAL,name:"Review recovery",ownerId:principal.sub},
        version:firstVersion(principal.sub),inputs:{selections:[],files:[{name:"Tender.md",role:"tender",base64:Buffer.from("Monitor for 24 hours.").toString("base64")}]}})).json();
      const pid = created.selectedId;
      const view = () => service.run(access, () => service.tender.view(pid));
      await call(["projects",pid,"tender-execution"],"POST",{requestId:randomUUID(),revision:(await view()).revision,action:"start"});
      // Stop before the controller sees the malformed review checkpoint.
      for (let i=0;i<300;i++) {
        if (stopped) break;
        await service.tender.advance(pid);
        for (const job of service.jobs.list(pid,"bidproposal")) await service.jobs.tick(pid,"bidproposal",job.id);
        await new Promise(resolve => setTimeout(resolve,10));
      }
      for (let i=0;i<100 && service.tasks.isRunning((await service.runtime.listTaskInstances(pid)).at(-1)!.id);i++)
        await new Promise(resolve => setTimeout(resolve,5));
      const job = service.jobs.list(pid,"bidproposal").find(j => j.steps.some(s => s.taskId === "reconcile_tender_requirements"))!;
      assert.ok(job, JSON.stringify((await view()).run));
      await service.jobs.tick(pid,"bidproposal",job.id);
      const waiting = service.jobs.get(pid,"bidproposal",job.id)!;
      const taskId = waiting.steps.find(s => s.state !== "done")!.taskInstanceId!;
      const originalTask = (await service.runtime.listTaskInstances(pid)).find(t => t.id === taskId)!;
      assert.equal(originalTask.state,"waiting_human");
      const originalOutputs = structuredClone(originalTask.capabilityOutputs);
      const previous = service.jobs.list(pid,"bidproposal").filter(j => j.id !== job.id)
        .flatMap(j => j.steps.map(s => [s.taskInstanceId,service.documents.get(pid,"bidproposal",s.resultDocument!)!.markdown]));
      const count = generated.length;
      const recover = () => service.projectMutation(pid, () => service.tender.verificationRecovery.recover(pid,waiting,mode === "wrong-owner" ? {...principal,sub:"other"} : principal));
      if (mode === "inflight-restart") {
        assert.equal((await recover())?.state,"processing");
        for(let i=0;i<100 && !repairCalls;i++)await new Promise(resolve=>setTimeout(resolve,5));
        assert.equal(repairCalls,1);
        const old=service.tender.verificationRecovery;
        service.close();service=syntheticRuntime(root,options);manualDriver();
        assert.equal((await recover())?.code,'REVIEW_INTERRUPTED');
        release();await old.settled();
      } else if (mode === "restart") {
        assert.equal((await recover())?.state,"processing");
        await service.tender.verificationRecovery.settled();
        for (let i=0;i<100 && service.tasks.isRunning(taskId);i++) await new Promise(resolve => setTimeout(resolve,5));
        service.close(); service = syntheticRuntime(root, options);
        manualDriver();
      } else {
        const status = await recover();
        assert.equal(status?.state, mode === "wrong-owner" ? undefined : "processing",JSON.stringify(originalTask));
        if(mode==='pass')await Promise.all([recover(),recover()]);
        if (["changed","paused"].includes(mode)) {
          const doc = service.documents.get(pid,"bidproposal","bid_tender_execution")!;
          const run = JSON.parse(doc.markdown);
          if (mode === "changed") run.basisDigest = "changed"; else run.state = "paused";
          service.documents.put(pid,"bidproposal",doc.id,JSON.stringify(run),doc.revision);
          release();
        }
        await service.tender.verificationRecovery.settled();
      }
      const next = (await service.runtime.listTaskInstances(pid)).find(t => t.id === taskId)!;
      assert.deepEqual(next.capabilityOutputs,originalOutputs);
      assert.equal(generated.length,count,"format repair must never regenerate a deliverable");
      assert.deepEqual(service.jobs.list(pid,"bidproposal").filter(j => j.id !== job.id)
        .flatMap(j => j.steps.map(s => [s.taskInstanceId,service.documents.get(pid,"bidproposal",s.resultDocument!)!.markdown])),previous);
      if (["pass","restart"].includes(mode)) {
        assert.equal(next.checkpoints.at(-1)?.decision?.by,"xiaoyu:verification-recovery-v1");
        assert.ok(next.verification.every(v => v.status === "passed"));
        assert.equal(repairCalls,1);
      } else {
        assert.equal(next.state,"waiting_human");
        assert.ok(!next.checkpoints.at(-1)?.decision);
        assert.equal(repairCalls,mode === "wrong-owner" ? 0 : mode === "prose" ? 2 : 1);
        await recover(); await service.tender.verificationRecovery.settled();
        assert.equal(repairCalls,mode === "wrong-owner" ? 0 : mode === "prose" ? 2 : 1,"no unbounded automatic paid retry");
      }
      const recovery = service.documents.get(pid,"bidproposal",verificationRecoveryKey(taskId));
      if (mode !== "wrong-owner") assert.ok(recovery);
      await assert.rejects(call(["projects",pid,"documents",verificationRecoveryKey(taskId)]),/unavailable/);
    } finally { release(); service!.close(); await rm(root,{recursive:true,force:true,maxRetries:8,retryDelay:50}); }
  });
}
