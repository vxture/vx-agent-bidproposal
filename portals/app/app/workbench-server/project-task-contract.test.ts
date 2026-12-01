import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { runtimeContract } from './contract';
import { ensureProjectTaskContract } from './project-task-contract';
import { syntheticRuntime, tenderAccess as access, tenderPrincipal as principal } from '../../test-support/tender-runtime';
import { EMPTY_PROPOSAL, firstVersion } from '@bidproposal/shared/proposal-configuration';
import { dispatch } from './dispatch';

const relation = 'reconcile_tender_requirements';
function legacyContract() {
  const contract = runtimeContract();
  contract.product.version = '1.17.2';
  contract.tasks = contract.tasks.filter(task => task.id !== relation);
  contract.context.types = contract.context.types.filter(type => type.id !== 'tender_relation_snapshot');
  return contract;
}

test('missing tasks use compatible upgrade without rewriting any existing task or project document', async () => {
  const root = mkdtempSync(join(tmpdir(), 'bid-contract-upgrade-')), service = syntheticRuntime(root);
  try {
    await service.run(access, async () => undefined);
    const old = legacyContract();
    old.tasks[0]!.objective = 'Retain the exact old extraction objective';
    const project = await service.runtime.createProject(old, 'Legacy project', principal.workspaceId);
    service.documents.put(project.id, 'bidproposal', 'saved_evidence', 'Immutable result bytes', 0);
    const before = service.documents.get(project.id, 'bidproposal', 'saved_evidence');
    await ensureProjectTaskContract(service.runtime, service.jobs, project.id, runtimeContract(), [relation]);
    const next = await service.runtime.openProject(project.id);
    assert.equal(next.meta.productVersion, '1.17.3');
    assert.deepEqual(next.contract.tasks.filter(task => task.id !== relation), old.tasks);
    assert.deepEqual(next.contract.context.types.filter(type => type.id !== 'tender_relation_snapshot'), old.context.types);
    assert.ok(next.contract.tasks.some(task => task.id === relation));
    assert.deepEqual(service.documents.get(project.id, 'bidproposal', 'saved_evidence'), before);
    const audit = await service.runtime.listAuditEvents(project.id);
    await ensureProjectTaskContract(service.runtime, service.jobs, project.id, runtimeContract(), [relation]);
    assert.deepEqual(await service.runtime.listAuditEvents(project.id), audit, 'current definitions are idempotent');
  } finally { service.close(); await rm(root, {recursive:true,force:true,maxRetries:8,retryDelay:50}); }
});

for (const state of ['running', 'error', 'unsettled', 'archived', 'newer', 'conflicting'])
test(`missing-task upgrade refuses ${state} project bindings without changing its snapshot`, async () => {
  const root = mkdtempSync(join(tmpdir(), 'bid-contract-guard-')), service = syntheticRuntime(root);
  try {
    await service.run(access, async () => undefined);
    const old = legacyContract();
    if (state === 'newer') old.product.version = '1.18.0';
    if (state === 'conflicting') old.context.types.push({...runtimeContract().context.types.find(type => type.id === 'tender_relation_snapshot')!, project_document:'another_context'});
    const project = await service.runtime.createProject(old, 'Guarded legacy project', principal.workspaceId);
    if (['running','error'].includes(state)) {
      const job = await service.jobs.create(project.id, 'bidproposal', {id:randomUUID(),label:'Old queued work',sources:[],steps:[{id:'one',taskId:'analyze_tender_batch'}]});
      if (state === 'error') {
        const doc = service.documents.get(project.id, 'bidproposal', 'runtime_job_' + job.id)!;
        service.documents.put(project.id,'bidproposal',doc.id,JSON.stringify({...job,state:'error'}),doc.revision);
      }
    }
    if (state === 'unsettled') await service.run(access,async () => (await service.runtime.createHarness(project.id)).startTask('analyze_tender'));
    if (state === 'archived') await service.runtime.archiveProject(project.id);
    const before = await service.runtime.openProject(project.id);
    await assert.rejects(ensureProjectTaskContract(service.runtime, service.jobs, project.id, runtimeContract(), [relation]),
      (error: any) => error.code === (['running','error','unsettled'].includes(state) ? 'PROJECT_CONTRACT_BUSY' : 'PROJECT_CONTRACT_INCOMPATIBLE'));
    assert.deepEqual((await service.runtime.openProject(project.id)).contract, before.contract);
  } finally { service.close(); await rm(root, {recursive:true,force:true,maxRetries:8,retryDelay:50}); }
});

test('legacy source jobs survive restart and complete new relationship work without extraction replay', async () => {
  const root = mkdtempSync(join(tmpdir(), 'bid-contract-harness-'));
  const priorInstalled = runtimeContract(); priorInstalled.product.version = '1.17.2';
  const calls: string[] = [], transform = async (request: any, output: any) => { calls.push(request.capability); return output; };
  let service = syntheticRuntime(root, {contract:priorInstalled,transform});
  const call = (path: string[], method='GET', body?: unknown) => service.run(access, () => dispatch(service,access,path,
    new Request('https://local.test/api/workbench/' + path.join('/'), {method,...(body ? {headers:{'content-type':'application/json'},body:JSON.stringify(body)} : {})})));
  try {
    const project = await (await call(['projects'],'POST',{requestId:randomUUID(),project:{...EMPTY_PROPOSAL,name:'Legacy source recovery',ownerId:principal.sub},
      version:firstVersion(principal.sub),inputs:{selections:[],files:[{name:'Tender.md',role:'tender',base64:Buffer.from('Monitoring must run for 24 hours.').toString('base64')}]}})).json();
    const pid = project.selectedId, view = () => call(['projects',pid,'tender-execution']).then(r=>r.json());
    const command = async(action: string) => call(['projects',pid,'tender-execution'],'POST',{requestId:randomUUID(),revision:(await view()).revision,action});
    await command('start');
    const drive = async(until:(value:any)=>boolean) => {
      const deadline = Date.now()+30000;
      while (Date.now()<deadline) {
        await service.tender.advance(pid);
        for(const job of service.jobs.list(pid,'bidproposal')) await service.jobs.tick(pid,'bidproposal',job.id);
        const state = await view(); if(until(state)) return state;
        assert.ok(!state.run.error,state.run.error); await new Promise(resolve=>setTimeout(resolve,30));
      } assert.fail('Legacy recovery did not settle');
    };
    const ready = await drive(value=>value.run.files[0].state==='verified');
    await command('pause');
    const fingerprint = () => service.jobs.list(pid,'bidproposal').flatMap(job=>job.steps.filter(step=>step.state==='done').map(step=>
      [step.taskInstanceId,step.resultDocument,service.documents.get(pid,'bidproposal',step.resultDocument!)!.markdown]));
    const before=fingerprint(),oldFiles=ready.run.files,oldPolicy=ready.run.policy,oldDigest=ready.run.basisDigest;
    const store=(await service.storage.openProjectStore(pid))!;
    await store.putContract(JSON.stringify(legacyContract()));
    const oldMeta=(await store.getMeta())!;await store.putMeta({...oldMeta,productVersion:'1.17.2'});
    service.close();service=syntheticRuntime(root,{transform});const count=calls.length;
    await command('resume');const completed=await drive(value=>value.run.state==='completed');
    assert.equal(completed.run.policy,oldPolicy);assert.equal(completed.run.basisDigest,oldDigest);
    assert.deepEqual(completed.run.files,oldFiles);
    const after=fingerprint();assert.ok(before.every(saved=>after.some(next=>JSON.stringify(next)===JSON.stringify(saved))));
    assert.equal(service.jobs.list(pid,'bidproposal').length,3,'only the new relationship job is created');
    assert.deepEqual(calls.slice(count).sort(),['requirement_analysis','verify:tender_relation_check'].sort());
    assert.equal((await service.runtime.openProject(pid)).meta.productVersion,'1.17.3');
  } finally { service.close(); await rm(root,{recursive:true,force:true,maxRetries:8,retryDelay:50}); }
});
