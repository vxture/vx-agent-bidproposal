import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { SqliteStoragePort } from "@vxture/ruyin-node-runtime";
import { AssistantSessions } from "./assistant";
const principal = {
  sessionId: "test-session",
  sub: "member-a",
  orgId: "org-a",
  workspaceId: "workspace-a",
};
test("assistant history survives encrypted reopen, isolates members and rejects stale writes", async () => {
  const root = mkdtempSync(join(tmpdir(), "jadera-assistant-"));
  let storage = new SqliteStoragePort(root, {
    workspaceKeyHex: () => "ab".repeat(32),
  });
  const sessions = () =>
    new AssistantSessions(
      storage.openLibraryStore("workspace-a", "bidproposal").store,
      async () => "Source-grounded suggestion",
    );
  try {
    let api = sessions();
    const requestId = randomUUID();
    const first = await api.send(principal, {
      requestId,
      revision: 0,
      message: "Prepare the response",
      projectId: "project-a",
    });
    assert.equal(first.messages.length, 2);
    assert.equal(first.state, "ready");
    assert.equal(
      (
        await api.send(principal, {
          requestId,
          revision: 0,
          message: "Prepare the response",
        })
      ).id,
      first.id,
    );
    assert.deepEqual(
      await api.send(principal, {
        id: first.id,
        requestId,
        revision: 0,
        message: "Prepare the response",
      }),
      first,
    );
    await assert.rejects(
      api.send(principal, {
        id: first.id,
        requestId: randomUUID(),
        revision: 0,
        message: "stale",
      }),
      /Reload/,
    );
    assert.equal(api.list({ ...principal, sub: "member-b" }).length, 0);
    assert.throws(
      () => api.get({ ...principal, sub: "member-b" }, first.id),
      /unavailable/,
    );
    storage.closeAll();
    storage = new SqliteStoragePort(root, {
      workspaceKeyHex: () => "ab".repeat(32),
    });
    api = sessions();
    assert.deepEqual(api.get(principal, first.id), first);
    const next = await api.send(principal, {
      id: first.id,
      requestId: randomUUID(),
      revision: first.revision,
      message: "Continue",
    });
    assert.equal(next.messages.length, 4);
    assert.equal(next.projectId, "project-a");
    api.archive(principal, next.id, next.revision);
    assert.equal(api.list(principal).length, 0);
    assert.equal(api.get(principal, next.id).messages.length, 4);
    await assert.rejects(
      api.send(principal, {
        id: next.id,
        requestId: randomUUID(),
        revision: next.revision + 1,
        message: "archived",
      }),
      /new conversation/,
    );
  } finally {
    storage.closeAll();
    rmSync(root, { recursive: true, force: true });
  }
});
test("assistant records a failed inference without inventing a response and guards concurrent requests", async () => {
  const root = mkdtempSync(join(tmpdir(), "jadera-assistant-failure-")),
    storage = new SqliteStoragePort(root, {
      workspaceKeyHex: () => "cd".repeat(32),
    });
  let finish: (value: string) => void = () => {};
  const api = new AssistantSessions(
    storage.openLibraryStore("workspace-a", "bidproposal").store,
    () =>
      new Promise<string>((resolve) => {
        finish = resolve;
      }),
  );
  try {
    const pending = api.send(principal, {
      requestId: randomUUID(),
      revision: 0,
      message: "first",
    });
    const running = api.list(principal)[0]!;
    assert.equal(running.state, "running");
    await assert.rejects(
      api.send(principal, {
        id: running.id,
        requestId: randomUUID(),
        revision: running.revision,
        message: "concurrent",
      }),
      /current answer/,
    );
    finish("answer");
    await pending;
    assert.equal(api.activeCount, 0);
    const failure = new AssistantSessions(
      storage.openLibraryStore("workspace-a", "bidproposal").store,
      async () => {
        throw Error("provider unavailable");
      },
    );
    const result = await failure.send(principal, {
      requestId: randomUUID(),
      revision: 0,
      message: "fail",
    });
    assert.equal(result.state, "failed");
    const failed = failure
      .list(principal)
      .find((row) => row.state === "failed")!;
    assert.equal(failed.messages.length, 1);
    assert.equal(failed.messages[0]?.role, "user");
  } finally {
    storage.closeAll();
    rmSync(root, { recursive: true, force: true });
  }
});

test("proposal extraction validates source evidence and cannot choose identity or unrelated write fields",async()=>{
 const {parseProposalExtraction,fillEmptyProposalFields}=await import('@bidproposal/shared/proposal-autofill');
 const source='Project name: Tender A\nAgency: Service Agency\nBid submission: 2026-12-10 09:30';
 const content=JSON.stringify({fields:[{field:'name',value:'Tender A',quote:'Project name: Tender A'},{field:'agency',value:'Service Agency',quote:'Agency: Service Agency'},{field:'deadline',value:'2026-12-10T09:30:00+08:00',quote:'Bid submission: 2026-12-10 09:30'}]});
 const result=parseProposalExtraction(content,source);assert.equal(result.suggestions.length,3);
 const {EMPTY_PROPOSAL}=await import('@bidproposal/shared/proposal-configuration');const current={...EMPTY_PROPOSAL,name:'Manual project',number:'BID-0001',ownerId:'current-person'};
 const filled=fillEmptyProposalFields(current,result.suggestions);assert.equal(filled.name,'Manual project');assert.equal(filled.agency,'Service Agency');assert.equal(filled.ownerId,'current-person');assert.equal(filled.number,'BID-0001');assert.equal(current.agency,'');
 for(const field of ['number','ownerId','__proto__'])assert.throws(()=>parseProposalExtraction(JSON.stringify({fields:[{field,value:'Tender A',quote:'Project name: Tender A'}]}),source));
 assert.throws(()=>parseProposalExtraction(JSON.stringify({fields:[{field:'name',value:'Invented',quote:'Project name: Tender A'}]}),source));
 assert.throws(()=>parseProposalExtraction(JSON.stringify({fields:[{field:'name',value:'Tender A',quote:'Made up quote'}]}),source));
 assert.throws(()=>parseProposalExtraction(JSON.stringify({fields:[{field:'deadline',value:'2026-12-11T09:30:00+08:00',quote:'Bid submission: 2026-12-10 09:30'}]}),source));
});

test("proposal extraction uses existing inference without creating conversations or projects",async()=>{
 const root=mkdtempSync(join(tmpdir(),'jadera-extract-')),storage=new SqliteStoragePort(root,{workspaceKeyHex:()=> 'ef'.repeat(32)});let prompt='';
 const api=new AssistantSessions(storage.openLibraryStore('workspace-a','bidproposal').store,async(messages,p)=>{assert.equal(p.sub,principal.sub);prompt=messages[0]!.content;return JSON.stringify({fields:[{field:'name',value:'Source project',quote:'Project name: Source project'}]});});
 try{const result=await api.extractProposal(principal,'Project name: Source project');assert.equal(result.suggestions[0]?.field,'name');assert.match(prompt,/source/);assert.equal(api.list(principal).length,0);assert.equal(api.activeCount,0);await assert.rejects(api.extractProposal(principal,''));const invalid=new AssistantSessions(storage.openLibraryStore('workspace-a','bidproposal').store,async()=>'{"fields":[{"field":"ownerId","value":"someone","quote":"someone"}]}');await assert.rejects(invalid.extractProposal(principal,'someone'),/\u53ef\u9760/);assert.equal(invalid.activeCount,0);}finally{storage.closeAll();rmSync(root,{recursive:true,force:true});}
});