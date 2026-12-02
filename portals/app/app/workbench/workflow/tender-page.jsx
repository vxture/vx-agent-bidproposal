"use client";
import React, { useEffect, useId, useState } from "react";
import {
  Badge,
  Button,
  Card,
  Drawer,
  EmptyState,
  Icon,
  Input,
  Label,
  NativeSelect,
  SectionHeader,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Textarea,
} from "@vxture/design-system";
import { useWritingWorkspace } from "./provider";
import { WorkflowContext } from "@bidproposal/shared/presentation";
import {
  SourceReferenceReader,
  openOriginal,
} from "../sources/source-reference";
import { workflowContextFacts } from "./context-facts.mjs";
import { TenderProgress } from "./tender-progress.jsx";
import { extractionFlags, tenderMessage, tenderSourceExplanation, tenderPrimaryAction, canStartProduction, activeProductionAction, tenderProgress } from "./tender-progress.mjs";
import { tenderReviewQueue,reviewFailureLabels } from './tender-requests.mjs';

const words = {
  'source-review':'\u81ea\u52a8\u590d\u6838',
  start: "\u5f00\u59cb\u81ea\u52a8\u5904\u7406",
  resume: "\u7ee7\u7eed\u81ea\u52a8\u5904\u7406",
  pause: "\u6682\u505c",
  cancel: "\u53d6\u6d88\u540e\u7eed\u6267\u884c",
  retry: "\u91cd\u8bd5",
  running: "\u81ea\u52a8\u63a8\u8fdb\u4e2d",
  waiting: "\u7b49\u5f85\u4f60\u8865\u5145",
  suspended: "\u4efb\u52a1\u5df2\u6302\u8d77",
  queued: "\u4efb\u52a1\u6392\u961f\u4e2d",
  unclaimed: "\u6267\u884c\u72b6\u6001\u9700\u6838\u5bf9",
  stopping: "\u8d85\u65f6\u505c\u6b62\u4e2d",
  timed_out: "\u5df2\u8d85\u65f6\u505c\u6b62",
  paused: "\u5df2\u6682\u505c",
  completed: "\u9700\u6c42\u5df2\u6574\u7406",
  cancelled: "\u5df2\u53d6\u6d88",
  error: "\u9700\u5904\u7406",
  stale: "\u4f9d\u636e\u5df2\u53d8\u5316",
  basis: "\u6574\u7406\u4f9d\u636e",
  reading: "\u8bfb\u53d6\u539f\u6587",
  analysis: "\u63d0\u53d6\u8981\u6c42",
  verification: "\u6838\u9a8c\u6765\u6e90",
  relationships: "\u6838\u5bf9\u6761\u6b3e\u5173\u7cfb",
  applying: "\u6574\u7406\u9700\u6c42",
  complete: "\u5df2\u5b8c\u6210",
  pending: "\u5f85\u5904\u7406",
  analyzing: "\u89e3\u8bfb\u4e2d",
  verifying: "\u6838\u9a8c\u4e2d",
  verified: "\u5df2\u6838\u9a8c",
  excluded: "\u5df2\u6392\u9664",
  superseded: "\u5df2\u66ff\u4ee3",
  active: "\u5f53\u524d\u6709\u6548",
  tender: "\u62db\u6807\u6587\u4ef6",
  attachment: "\u62db\u6807\u9644\u4ef6",
  clarification: "\u8865\u9057\uff0f\u6f84\u6e05",
  reference: "\u53c2\u8003\u8d44\u6599",
  score: "\u8bc4\u5206",
  mandatory: "\u5f3a\u5236",
  disqualification: "\u5e9f\u6807\u98ce\u9669",
  threshold: "\u6307\u6807",
  deadline: "\u65f6\u95f4",
  target: "\u9002\u7528\u672c\u7248",
  shared: "\u5171\u7528\u8981\u6c42",
  other: "\u5176\u4ed6\u6807\u5305",
  uncertain: "\u8303\u56f4\u5f85\u6838\u5b9e",
  replace: "\u4ee5\u65b0\u6761\u6b3e\u4e3a\u51c6",
  "keep-both": "\u4e24\u9879\u5747\u9700\u54cd\u5e94",
  "exclude-new": "\u6392\u9664\u65b0\u6761\u6b3e",
  exclude: "\u4e0d\u4f5c\u4e3a\u672c\u7248\u4f9d\u636e",
  materials: "\u9700\u8981\u8865\u5145\u8d44\u6599",
  "retry-reading": "\u91cd\u65b0\u8bfb\u53d6",
  "retry-analysis": "\u91cd\u65b0\u89e3\u8bfb",
  "retry-job": "\u91cd\u8bd5\u4efb\u52a1",
  "no-requirements":
    "\u786e\u8ba4\u672c\u6587\u4ef6\u65e0\u54cd\u5e94\u8981\u6c42",
  acknowledge: "\u5df2\u6838\u5bf9\u539f\u6587",
  approve: "\u540c\u610f\u7ee7\u7eed",
  reject: "\u4e0d\u540c\u610f",
  refresh: "\u5df2\u8865\u5145\uff0c\u91cd\u65b0\u68c0\u67e5",
  "exclude-requirement": "\u6392\u9664\u672c\u6761\u8981\u6c42",
};
const label = (key) => words[key] || key;
const openAssistant = () =>
  window.dispatchEvent(new Event("jadera:open-assistant"));

export function TenderControls({ session, compact = false }) {
  const run = session.tender?.run,
    busy = session.snapshot.busy;
  const primary = tenderPrimaryAction(session.tender);
  const wholeFlow = canStartProduction(session);
  const actions = [primary.action];
  if (activeProductionAction(session)) return null;
  return (
    <div className="jadera-tender-controls">
      {actions.map((action) => (
        <Button
          key={action}
          size="xl"
          variant={action === "pause" ? "secondary" : "default"}
          disabled={busy}
          onClick={() => wholeFlow ? session.productionCommand("start") : session.tenderCommand(action)}
        >
          <Icon name={action === "pause" ? "pause" : "sparkle"} size="sm" />
          {wholeFlow ? "\u81ea\u52a8\u7f16\u5236\u5230\u6210\u679c" : primary.label}
        </Button>
      ))}
      {!compact && run && !["completed", "cancelled"].includes(run.state) ? (
        <Button
          size="xl"
          variant="ghost"
          disabled={busy}
          onClick={() => session.tenderCommand("cancel")}
        >
          {words.cancel}
        </Button>
      ) : null}
    </div>
  );
}
function RequestCard({ issue, session }) {
  const { versionId } = useWritingWorkspace();
  const id = useId(),
    [choice, setChoice] = useState(issue.choices[0] || ""),
    [note, setNote] = useState("");
  const related = issue.relation
    ? [issue.relation.from, issue.relation.to]
        .map((id) =>
          session.tender.requirements.find(
            (r) => r.evidence?.candidateId === id,
          ),
        )
        .filter(Boolean)
    : [];
  useEffect(() => {
    if (!issue.choices.includes(choice)) setChoice(issue.choices[0] || "");
  }, [issue.choices, choice]);
  const explanation = issue.type === "failure" ? { text: tenderMessage(issue.detail) } : tenderSourceExplanation(issue.detail);
  if(issue.review?.state==='blocked') return <Card className="jadera-tender-request" data-issue={issue.id}>
    <strong>{issue.title}</strong><p>{explanation.text}</p>
    {explanation.original?<details><summary>{'\u67e5\u770b\u539f\u59cb\u8bf4\u660e'}</summary><p>{explanation.original}</p></details>:null}
    {issue.fileId?<Button variant="secondary" onClick={()=>openOriginal(versionId,{fileId:issue.fileId})}>{'\u67e5\u770b\u539f\u4ef6'}</Button>:null}
    <p>{reviewFailureLabels[issue.review.code] || '\u81ea\u52a8\u590d\u6838\u672a\u5b8c\u6210'}</p>
    <p>{'\u4ec5\u91cd\u8bd5\u6b64\u9879\u7591\u70b9\u590d\u6838\uff0c\u53ef\u80fd\u4ea7\u751f AI \u7528\u91cf\uff1b\u539f\u6587\u3001\u5df2\u5b8c\u6210\u7684\u89e3\u8bfb\u548c\u5176\u4ed6\u5904\u7406\u8bb0\u5f55\u4fdd\u7559'}</p>
    <Button size="xl" disabled={session.snapshot.busy || session.snapshot.dirty || session.tender?.run?.reviewRetry?.state==='running' || ['running','queued'].includes(tenderProgress(session.tender)?.current?.driver)} onClick={()=>session.tenderCommand('decision',{issueId:issue.id,choice:'retry-review',note:'\u7528\u6237\u660e\u786e\u91cd\u8bd5\u6b64\u9879\u81ea\u52a8\u590d\u6838\uff0c\u4fdd\u7559\u539f\u6587\u548c\u5df2\u5b8c\u6210\u7ed3\u679c'})}>{'\u91cd\u8bd5\u81ea\u52a8\u590d\u6838'}</Button>
  </Card>;
  if (issue.jobId && ["failure", "timeout"].includes(issue.type) && issue.choices.includes("retry-job")) {
    const stopping = issue.type === "timeout" && tenderProgress(session.tender)?.stateKey === "stopping";
    return <Card className="jadera-tender-request" data-issue={issue.id}>
      <div className="jadera-tender-request-heading"><Icon name="warning" size="sm"/><strong>{issue.title}</strong></div>
      <p>{tenderMessage(issue.detail)}</p>
      <p>{"\u4ec5\u91cd\u8bd5\u672a\u5b8c\u6210\u6279\u6b21\uff0c\u53ef\u80fd\u4ea7\u751f\u6a21\u578b\u7528\u91cf\uff1b\u5df2\u4fdd\u5b58\u7ed3\u679c\u4fdd\u7559"}</p>
      <Button size="xl" disabled={session.snapshot.busy || stopping} onClick={() => session.tenderCommand("decision", { issueId: issue.id, choice: "retry-job", note: "\u7528\u6237\u660e\u786e\u70b9\u51fb\u91cd\u8bd5\u672a\u5b8c\u6210\u6279\u6b21\uff1b\u4fdd\u7559\u5df2\u5b8c\u6210\u7ed3\u679c" })}>{stopping ? "\u7b49\u5f85\u4e0a\u4e00\u6279\u505c\u6b62" : "\u91cd\u8bd5\u672a\u5b8c\u6210\u6279\u6b21"}</Button>
    </Card>;
  }
  return (
    <Card className="jadera-tender-request" data-issue={issue.id}>
      <div className="jadera-tender-request-heading">
        <Icon name="chat-circle-dots" size="sm" />
        <strong>{issue.title}</strong>
      </div>
      <p>{explanation.text}</p>
      {issue.review?.reason ? <p>{issue.review.reason}</p> : null}
      {explanation.original ? <details><summary>{"\u67e5\u770b\u539f\u59cb\u8bf4\u660e"}</summary><p>{explanation.original}</p></details> : null}
      {issue.type === "timeout" ? <p>{"\u4e0a\u4e00\u6279\u8bf7\u6c42\u5b89\u5168\u6536\u5c3e\u540e\u624d\u80fd\u91cd\u8bd5\u3002\u4ec5\u91cd\u8bd5\u672a\u5b8c\u6210\u6279\u6b21\uff0c\u53ef\u80fd\u4ea7\u751f\u6a21\u578b\u7528\u91cf"}</p> : null}
      {issue.type === "extraction" ? (
        <div className="jadera-tender-extraction-detail">
          <p>{issue.blocking === false
            ? "\u5df2\u8bfb\u53d6\u7684\u6b63\u6587\u53ef\u7ee7\u7eed\u89e3\u8bfb\u3002\u8bf7\u6838\u5bf9\u4ee5\u4e0b\u539f\u6587\u4f4d\u7f6e\uff0c\u4e0d\u662f\u8981\u6c42\u91cd\u65b0\u4e0a\u4f20\u6574\u4efd\u6587\u4ef6"
            : "\u8bf7\u5148\u6838\u5bf9\u539f\u4ef6\u662f\u5426\u542b\u53ef\u8bfb\u6587\u5b57\uff0c\u53ef\u91cd\u65b0\u8bfb\u53d6\u6216\u8865\u5145\u5bf9\u5e94\u8d44\u6599\uff1b\u4ec5\u586b\u5199\u201c\u6682\u65e0\u8865\u5145\u201d\u4e0d\u4f1a\u6d88\u9664\u7f3a\u53e3"}</p>
          {issue.affectedUnits?.length ? <ul>{issue.affectedUnits.map((unit) => <li key={unit.index}>{Number.isInteger(unit.location?.page)
            ? <Button variant="ghost" onClick={() => openOriginal(versionId, { fileId: issue.fileId, page: unit.location.page })}>{"\u7b2c " + unit.location.page + " \u9875"}</Button>
            : <span>{"\u539f\u6587\u5355\u5143 " + (unit.index + 1)}</span>}{"\uff1a" + (unit.flags || []).filter((flag) => extractionFlags[flag]).map((flag) => extractionFlags[flag]).join("\u3001")}</li>)}</ul> : null}
        </div>
      ) : null}
      {related.map((row) => (
        <div key={row.id}>
          <strong>{row.location}</strong>
          <blockquote>{row.quote}</blockquote>
        </div>
      ))}
      {issue.fileId ? (
        <Button
          size="xl"
          variant="secondary"
          onClick={() => openOriginal(versionId, { fileId: issue.fileId })}
        >
          {"\u67e5\u770b\u539f\u4ef6"}
        </Button>
      ) : null}
      {issue.quote ? <blockquote>{issue.quote}</blockquote> : null}
      <Label htmlFor={id}>{"\u4f60\u7684\u9009\u62e9"}</Label>
      <NativeSelect
        id={id}
        value={choice}
        onChange={(e) => setChoice(e.target.value)}
      >
        {issue.choices.map((kind) => (
          <option key={kind} value={kind}>
            {issue.type === "timeout" && kind === "retry-job" ? "\u91cd\u8bd5\u672a\u5b8c\u6210\u6279\u6b21" : label(kind)}
          </option>
        ))}
      </NativeSelect>
      <Label htmlFor={id + "-note"}>{"\u8865\u5145\u8bf4\u660e"}</Label>
      <Textarea
        id={id + "-note"}
        value={note}
        rows={2}
        maxLength={1600}
        onChange={(e) => setNote(e.target.value)}
        placeholder={issue.type === "extraction" && choice === "acknowledge"
          ? "\u8bf7\u8bf4\u660e\u6838\u5bf9\u4e86\u54ea\u4e9b\u9875\uff0c\u56fe\u7247\u6216\u5f02\u5e38\u5185\u5bb9\u662f\u5426\u5f71\u54cd\u54cd\u5e94\u8981\u6c42"
          : "\u8bf7\u8bf4\u660e\u9009\u62e9\u4f9d\u636e\u6216\u8865\u5145\u7f3a\u5c11\u7684\u4fe1\u606f"}
      />
      <div className="jadera-tender-controls">
        <Button
          size="xl"
          disabled={session.snapshot.busy || note.trim().length < 4}
          onClick={() =>
            session.tenderCommand("decision", {
              issueId: issue.id,
              choice,
              note,
            })
          }
        >
          {choice === "materials" ? "\u4fdd\u5b58\u8865\u5145\u8bf4\u660e" : "\u63d0\u4ea4\u5e76\u7ee7\u7eed"}
        </Button>
        {issue.configuration || choice === "materials" ? (
          <Button
            size="xl"
            variant="secondary"
            onClick={() => session.runtime.configure()}
          >
            {"\u8865\u5145\u672c\u7248\u8d44\u6599"}
          </Button>
        ) : null}
      </div>
    </Card>
  );
}
function ReviewEvidence({issue,session}) {
  const [detail,setDetail]=useState(null),[error,setError]=useState(''),[loading,setLoading]=useState(false);
  const load=async()=>{
    if(detail || loading)return;
    setLoading(true);setError('');
    try{
      const response=await session.runtime.request('GET','/documents/'+issue.review.evidenceDocument);
      if(!response.ok)throw Error('unavailable');
      const saved=JSON.parse(response.body.markdown);
      const decision=saved.inputDigest===issue.review.inputDigest && saved.decisions.find(d=>d.id===issue.id);
      if(!decision)throw Error('changed');
      setDetail(decision);
    }catch{setError('\u6682\u65f6\u65e0\u6cd5\u8bfb\u53d6\u5904\u7406\u4f9d\u636e\uff0c\u8bf7\u91cd\u8bd5');}
    finally{setLoading(false);}
  };
  if(!issue.review?.evidenceDocument)return null;
  return <details onToggle={event=>{if(event.currentTarget.open)void load();}}>
    <summary className="cursor-pointer rounded-md py-sm hover:bg-muted/50 focus-visible:outline-2">{'\u67e5\u770b\u5904\u7406\u4f9d\u636e'}</summary>
    {loading?<p role="status">{'\u6b63\u5728\u8bfb\u53d6\u5904\u7406\u8bb0\u5f55'}</p>:null}
    {error?<Button variant="secondary" onClick={load}>{error}</Button>:null}
    {detail?<><p>{detail.reason}</p>{detail.references.map((ref,index)=><blockquote key={ref.segmentId+index} className="mt-sm text-body-sm text-muted-foreground">{ref.quote}</blockquote>)}</>:null}
  </details>;
}
function DecisionGroup({group,session}) {
  const [visited,setVisited]=useState(false),[shown,setShown]=useState(6);
  return <details className="rounded-md border border-border" data-decision-group onToggle={event=>{if(event.currentTarget.open)setVisited(true);}}>
    <summary className="cursor-pointer rounded-md p-lg hover:bg-muted/50 focus-visible:outline-2"><strong>{group.title}</strong><span className="ml-md text-body-sm text-muted-foreground">{group.items.length+' \u9879'+(group.fileName ? ' \u00b7 '+group.fileName : '')}</span></summary>
    {visited?<div className="flex flex-col gap-md p-md">{group.items.slice(0,shown).map(issue=><RequestCard key={issue.id} issue={issue} session={session}/>)}
      {shown<group.items.length?<Button variant="secondary" onClick={()=>setShown(n=>n+6)}>{'\u67e5\u770b\u66f4\u591a\u4e8b\u9879'}</Button>:null}</div>:null}
  </details>;
}
function SystemReviewGroup({group,session}) {
  const [visited,setVisited]=useState(false),[shown,setShown]=useState(6);
  const busy=session.snapshot.busy || session.snapshot.dirty || session.tender?.run?.reviewRetry?.state==='running' || ['running','queued'].includes(tenderProgress(session.tender)?.current?.driver);
  const retry=group.items.filter(issue=>issue.review?.state==='blocked' && issue.choices?.includes('retry-review')).slice(0,6);
  const file=session.tender?.run?.files?.find(item=>item.id===group.fileId);
  return <details className="rounded-md border border-border" data-system-review-group onToggle={event=>{if(event.currentTarget.open)setVisited(true);}}>
    <summary className="cursor-pointer rounded-md p-lg hover:bg-muted/50 focus-visible:outline-2"><strong>{reviewFailureLabels[group.code] || '\u6267\u884c\u9700\u8981\u5904\u7406'}</strong><span className="ml-md text-body-sm text-muted-foreground">{group.items.length+' \u9879'+(file ? ' \u00b7 '+file.name:'')}</span></summary>
    {visited?<div className="flex flex-col gap-md p-lg">
      {retry.length>1?<Button disabled={busy} onClick={()=>session.tenderCommand('decision',{issueId:retry[0].id,issueIds:retry.map(issue=>issue.id),choice:'retry-review',
        note:'\u660e\u786e\u91cd\u8bd5\u672c\u7ec4\u6240\u9009\u7591\u70b9\uff0c\u5b8c\u6210\u540e\u505c\u4e0b\uff0c\u4fdd\u7559\u5176\u4ed6\u8bb0\u5f55'})}>{'\u91cd\u8bd5\u672c\u7ec4\uff08'+retry.length+' \u9879\uff09'}</Button>:null}
      <p className="text-body-sm text-muted-foreground">{'\u4ec5\u590d\u6838\u6240\u9009\u4e8b\u9879\uff0c\u5b8c\u6210\u540e\u505c\u4e0b\uff1b\u7ee7\u7eed\u6574\u4efd\u6807\u4e66\u8bf7\u4f7f\u7528\u603b\u6d41\u7a0b\u64cd\u4f5c'}</p>
      {group.items.slice(0,shown).map(issue=><RequestCard key={issue.id} issue={issue} session={session}/>)}
      {shown<group.items.length?<Button variant="secondary" onClick={()=>setShown(n=>n+6)}>{'\u67e5\u770b\u66f4\u591a\u4e8b\u9879'}</Button>:null}
    </div>:null}
  </details>;
}
export function TenderReviewQueue({session}) {
  const queue=tenderReviewQueue(session.tender),[shown,setShown]=useState(10);
  const files=session.tender?.run?.files || [];
  return <div className="jadera-tender-requests" data-review-queue>
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-md" aria-label={'\u590d\u6838\u5904\u7406\u6982\u51b5'}>
      {[["\u5f85\u81ea\u52a8\u590d\u6838",queue.pendingAutomatic.length],["\u6b63\u5728\u590d\u6838",queue.activeAutomatic.length],["\u5df2\u81ea\u52a8\u5904\u7406",queue.processed.length],["\u9700\u8981\u4f60\u51b3\u5b9a",queue.groups.length]].map(([title,count])=>
        <Card key={title} className="min-w-0 p-md"><span className="text-body-sm text-muted-foreground">{title}</span><p className="font-mono text-xl tabular-nums">{count}</p></Card>)}
    </div>
    {queue.pendingAutomatic.length ? <p role="status">{queue.activeAutomatic.length ? '\u5176\u4f59\u7591\u70b9\u6b63\u5728\u7b49\u5f85\u81ea\u52a8\u590d\u6838' : queue.preparing ? '\u5df2\u63a5\u6536\u6240\u9009\u590d\u6838\u8bf7\u6c42\uff0c\u6b63\u5728\u51c6\u5907\u539f\u6587\u4f9d\u636e\uff1b\u5c1a\u672a\u786e\u8ba4 AI \u8c03\u7528\u542f\u52a8' : '\u81ea\u52a8\u590d\u6838\u5c1a\u672a\u542f\u52a8\u6216\u5df2\u505c\u6b62\uff0c\u8bf7\u6839\u636e\u5f53\u524d\u4efb\u52a1\u72b6\u6001\u7ee7\u7eed\u6216\u660e\u786e\u91cd\u542f'}</p> : null}
    {queue.system.length ? <details open><summary className="cursor-pointer rounded-md p-md hover:bg-muted/50 focus-visible:outline-2">{'\u7cfb\u7edf\u5f85\u5904\u7406\uff08'+queue.system.length+'\uff09'}</summary>
      <p className="text-body-sm text-muted-foreground">{'\u6267\u884c\u6216\u6838\u9a8c\u5f02\u5e38\uff0c\u4e0d\u4ee3\u8868\u9700\u8981\u4f60\u4f5c\u4e1a\u52a1\u53d6\u820d\u3002\u539f\u95ee\u9898\u548c\u7ed3\u679c\u5747\u4fdd\u7559\u3002'}</p>
      <div className="flex flex-col gap-md">{queue.systemGroups.map(group=><SystemReviewGroup key={group.id} group={group} session={session}/>)}</div></details> : null}
    {queue.groups.map(group=><DecisionGroup key={group.id} group={group} session={session}/>)}
    {queue.processed.length ? <details className="rounded-md border border-border"><summary className="cursor-pointer rounded-md p-lg hover:bg-muted/50 focus-visible:outline-2">{'\u5df2\u5904\u7406\u8bb0\u5f55\uff08'+queue.processed.length+'\uff09'}</summary>
      <div className="flex flex-col gap-md p-lg">{queue.processed.slice(0,shown).map(issue=><div key={issue.id} className="border-b border-border pb-md">
        <strong className="text-body-sm">{files.find(f=>f.id===issue.fileId)?.name || issue.title}</strong><p>{issue.review?.reason || issue.note || issue.detail}</p>
        <ReviewEvidence issue={issue} session={session}/>
      </div>)}{shown<queue.processed.length ? <Button variant="secondary" onClick={()=>setShown(n=>n+10)}>{'\u67e5\u770b\u66f4\u591a\u5904\u7406\u8bb0\u5f55'}</Button> : null}</div>
    </details> : null}
  </div>;
}
export function TenderAssistant() {
  const context = useWritingWorkspace();
  if (!context?.session.tender) return null;
  const session = context.session,
    run = session.tender.run;
  return (
    <section
      className="jadera-tender-assistant"
      aria-label={"\u5c0f\u745c\u6267\u884c\u76ee\u6807"}
    >
      <div className="jadera-tender-assistant-heading">
        <Icon name="sparkle" size="sm" />
        <strong>
          {"\u672c\u7248\u62db\u6807\u89e3\u8bfb\u4e0e\u9700\u6c42\u6574\u7406"}
        </strong>
      </div>
      <TenderProgress session={session} detailed />
      {session.snapshot.error ? <p role="alert">{tenderMessage(session.snapshot.error)}</p> : null}
      {session.snapshot.notice ? <p role="status">{session.snapshot.notice}</p> : null}
      {!run ? <p>{"\u63d0\u4f9b\u8d44\u6599\u5e76\u4ea4\u7ed9\u6211\uff0c\u6211\u4f1a\u81ea\u52a8\u5b8c\u6210\u89e3\u8bfb\u4e0e\u9700\u6c42\u6574\u7406\u3002"}</p> : null}
      <TenderControls session={session} compact />
      {run ? <TenderReviewQueue session={session}/> : null}
    </section>
  );
}
export function WritingContext({
  section,
  name,
  shortName,
  versionLabel,
  versionNumber,
  onProjects,
}) {
  const context = useWritingWorkspace();
  const facts = workflowContextFacts(section, context?.session);
  const planningStates = {
    completed: "\u76ee\u5f55\u5df2\u786e\u8ba4",
    running: "\u6b63\u5728\u89c4\u5212",
    waiting: "\u5f85\u4f60\u786e\u8ba4",
    paused: "\u5df2\u6682\u505c",
    stale: "\u4f9d\u636e\u5df2\u53d8\u5316",
    error: "\u9700\u5904\u7406",
    cancelled: "\u5df2\u53d6\u6d88",
  };
  return (
    <WorkflowContext
      section={section}
      name={name}
      shortName={shortName}
      versionLabel={versionLabel}
      versionNumber={versionNumber}
      onProjects={onProjects}
      status={context?.snapshot.status}
      statusLabel={
        facts.state
          ? section === "planning"
            ? planningStates[facts.state]
            : label(facts.state)
          : undefined
      }
      summary={facts.metric}
      requests={
        facts.requests ? (
          <Button variant="secondary" onClick={openAssistant}>
            {"\u5f85\u529e "}
            {facts.requests}
          </Button>
        ) : undefined
      }
    />
  );
}
export function TenderPage({ stage }) {
  const { session, versionId } = useWritingWorkspace(),
    data = session.tender;
  const [filter, setFilter] = useState("all"),
    [search, setSearch] = useState(""),
    [selected, setSelected] = useState(null),
    [source, setSource] = useState(null),
    [unit, setUnit] = useState(null),
    [unitError, setUnitError] = useState(""),
    [page, setPage] = useState(0);
  useEffect(() => {
    setPage(0);
  }, [filter, search]);
  useEffect(() => {
    if (!source || (source.hash&&(source.positionChecked||!source.readingId))) return;
    let active = true;
    setUnit(null);
    setUnitError("");
    session.runtime
      .request(
        "GET",
        "/readings/" + source.readingId + "/units/" + (source.unit || 0),
      )
      .then((r) => {
        if (active) {
          if (r.ok){if(source.hash)setSource(old=>({...old,page:Number.isInteger(r.body.location?.page)?r.body.location.page:undefined,positionChecked:true}));else setUnit(r.body);}
          else setUnitError(r.error?.message || "Source unavailable");
        }
      })
      .catch((e) => {
        if (active) setUnitError(e.message);
      });
    return () => {
      active = false;
    };
  }, [source, session]);
  if (!data)
    return (
      <EmptyState
        icon="sparkle"
        title={"\u6b63\u5728\u8bfb\u53d6\u672c\u7248\u5de5\u4f5c\u72b6\u6001"}
        description={session.tenderError}
      />
    );
  const files =
      data.run?.files ||
      data.basis.files.filter((f) => f.role !== "template" && !f.reference),
    rows = data.requirements.filter(
      (r) =>
        (filter === "all"
          ? !r.structure || ["active", "pending"].includes(r.structure.state)
          : filter === "pending"
            ? !r.confirmed
            : filter === "history"
              ? r.structure &&
                ["superseded", "excluded"].includes(r.structure.state)
              : r.structure?.attributes.some((a) => a.kind === filter)) &&
        [r.text, r.quote, r.location].join(" ").includes(search),
    );
  const current = selected
    ? data.requirements.find((r) => r.id === selected.id)
    : null;
  const editing = current && session.requirementEdit?.id === current.id;
  return (
    <div className="jadera-tender-workspace" data-tender-stage={stage}>
      <TenderProgress session={session} />
      {stage === "analysis" ? (
        <Card className="jadera-tender-surface">
          {files.length ? (
            <div className="jadera-tender-toolbar">
              <Button
                size="xl"
                variant="secondary"
                onClick={() => session.runtime.configure()}
              >
                {"\u7ba1\u7406\u8d44\u6599"}
              </Button>
            </div>
          ) : null}
          {files.length ? (
            <Table
              className="jadera-tender-table"
              aria-label={"\u62db\u6807\u4f9d\u636e"}
            >
              <TableHeader>
                <TableRow>
                  <TableHead className="jadera-tender-number">
                    {"\u5e8f\u53f7"}
                  </TableHead>
                  <TableHead>{"\u6587\u4ef6\u4e0e\u7528\u9014"}</TableHead>
                  <TableHead>{"\u5904\u7406\u72b6\u6001"}</TableHead>
                  <TableHead className="jadera-tender-number">
                    {"\u64cd\u4f5c"}
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {files.map((f, i) => (
                  <TableRow key={f.id}>
                    <TableCell className="jadera-tender-number">
                      {String(i + 1).padStart(2, "0")}
                    </TableCell>
                    <TableCell>
                      <div className="jadera-tender-file">
                        <Icon name="file-text" size="sm" />
                        <div>
                          <strong>{f.name}</strong>
                          <span>
                            {f.role
                              ? label(f.role)
                              : "\u7528\u9014\u5f85\u786e\u5b9a"}
                            {f.units
                              ? " \u00b7 " +
                                f.units +
                                " \u4e2a\u539f\u6587\u5355\u5143"
                              : ""}
                          </span>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant="secondary">
                        {label(f.state || "pending")}
                      </Badge>
                    </TableCell>
                    <TableCell className="jadera-tender-number">
                      <Button
                        variant="ghost"
                        aria-label={"\u67e5\u770b\u539f\u6587\uff1a" + f.name}
                        disabled={!f.hash}
                        onClick={() =>
                          setSource({
                            hash: f.hash,
                            readingId: f.readingId,
                            unit: 0,
                            name: f.name,
                            units: f.units,
                          })
                        }
                      >
                        <Icon name="arrow-up-right" size="sm" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <EmptyState
              icon="file-text"
              title={
                "\u6dfb\u52a0\u62db\u6807\u6587\u4ef6\uff0c\u5c0f\u745c\u5c31\u80fd\u5f00\u59cb"
              }
              action={
                <Button size="xl" onClick={() => session.runtime.configure()}>
                  {"\u6dfb\u52a0\u672c\u7248\u8d44\u6599"}
                </Button>
              }
            />
          )}
        </Card>
      ) : (
        <Card className="jadera-tender-surface">
          <div className="jadera-tender-filters">
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label={"\u641c\u7d22\u8981\u6c42"}
              placeholder={"\u641c\u7d22\u8981\u6c42\u6216\u539f\u6587"}
            />
            <NativeSelect
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              aria-label={"\u7b5b\u9009\u8981\u6c42"}
            >
              {[
                "all",
                "pending",
                "score",
                "mandatory",
                "disqualification",
                "history",
              ].map((kind) => (
                <option key={kind} value={kind}>
                  {kind === "all"
                    ? "\u5168\u90e8\u8981\u6c42"
                    : kind === "history"
                      ? "\u5386\u53f2\u8981\u6c42"
                      : label(kind)}
                </option>
              ))}
            </NativeSelect>
          </div>
          {rows.length ? (
            <Table
              className="jadera-tender-table"
              aria-label={"\u54cd\u5e94\u8981\u6c42"}
            >
              <TableHeader>
                <TableRow>
                  <TableHead className="jadera-tender-number">
                    {"\u5e8f\u53f7"}
                  </TableHead>
                  <TableHead>{"\u54cd\u5e94\u8981\u6c42"}</TableHead>
                  <TableHead>{"\u6838\u9a8c\u7ed3\u8bba"}</TableHead>
                  <TableHead className="jadera-tender-number">
                    {"\u4f9d\u636e"}
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.slice(page * 30, (page + 1) * 30).map((r, i) => (
                  <TableRow key={r.id}>
                    <TableCell className="jadera-tender-number">
                      {String(page * 30 + i + 1).padStart(2, "0")}
                    </TableCell>
                    <TableCell>
                      <button
                        className="jadera-tender-requirement"
                        onClick={() => setSelected(r)}
                      >
                        {r.text}
                      </button>
                      <div className="jadera-tender-tags">
                        <Badge variant="secondary">
                          {r.category === "technical"
                            ? "\u6280\u672f"
                            : "\u5546\u52a1"}
                        </Badge>
                        <span>{label(r.structure?.scope || "uncertain")}</span>
                        {[
                          ...new Set(
                            r.structure?.attributes.map((a) => a.kind) || [],
                          ),
                        ].map((kind) => (
                          <Badge key={kind} variant="secondary">
                            {label(kind)}
                          </Badge>
                        ))}
                      </div>
                    </TableCell>
                    <TableCell>
                      {r.confirmed
                        ? r.structure?.confirmation?.kind === "human"
                          ? "\u4eba\u5de5\u51b3\u7b56"
                          : "\u6838\u9a8c\u901a\u8fc7"
                        : label(r.structure?.state || "pending")}
                    </TableCell>
                    <TableCell className="jadera-tender-number">
                      <Button
                        variant="ghost"
                        aria-label={"\u67e5\u770b\u4f9d\u636e\uff1a" + r.text}
                        onClick={() => setSelected(r)}
                      >
                        <Icon name="quotes" size="sm" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <EmptyState
              icon="list-checks"
              title={
                "\u5c0f\u745c\u5b8c\u6210\u6574\u7406\u540e\uff0c\u9700\u6c42\u5c06\u663e\u793a\u5728\u8fd9\u91cc"
              }
            />
          )}
          {rows.length > 30 ? (
            <div className="jadera-tender-pagination">
              <Button
                variant="secondary"
                disabled={!page}
                onClick={() => setPage(page - 1)}
              >
                {"\u4e0a\u4e00\u9875"}
              </Button>
              <span>
                {page + 1}/{Math.ceil(rows.length / 30)}
              </span>
              <Button
                variant="secondary"
                disabled={(page + 1) * 30 >= rows.length}
                onClick={() => setPage(page + 1)}
              >
                {"\u4e0b\u4e00\u9875"}
              </Button>
            </div>
          ) : null}
        </Card>
      )}
      <Drawer
        open={!!current && !source}
        onClose={() => {
          if (session.requirementEdit)
            session.emit({
              notice: "\u8bf7\u5148\u4fdd\u5b58\u6216\u53d6\u6d88\u4fee\u8ba2",
            });
          else setSelected(null);
        }}
        title={"\u8981\u6c42\u4e0e\u4f9d\u636e"}
        width="lg"
        closeLabel={"\u5173\u95ed"}
      >
        {current && editing ? (
          <ManualCorrection session={session} />
        ) : current ? (
          <div className="jadera-tender-detail">
            <h3>{current.text}</h3>
            <Button
              size="xl"
              variant="secondary"
              disabled={!data.run || data.run.state === "running"}
              onClick={() => {
                session.requirementEdit = {
                  id: current.id,
                  text: current.text,
                  quote: current.quote,
                  category: current.category,
                  attributes: (current.structure?.attributes || []).map(
                    ({ kind, value, quote }) => ({ kind, value, quote }),
                  ),
                  note: "",
                };
                session.changed();
              }}
            >
              {"\u4eba\u5de5\u8ba2\u6b63"}
            </Button>
            <div className="jadera-tender-tags">
              <Badge>
                {current.category === "technical"
                  ? "\u6280\u672f\u8981\u6c42"
                  : "\u5546\u52a1\u8981\u6c42"}
              </Badge>
              <span>{label(current.structure?.scope || "uncertain")}</span>
            </div>
            <SectionHeader title={"\u539f\u6587\u4f9d\u636e"} level={3} />
            <p>{current.location}</p>
            <blockquote>{current.quote}</blockquote>
            {current.evidence ? (
              <Button
                size="xl"
                variant="secondary"
                onClick={() => {
                  setSource({
                    hash: current.evidence.sourceHash,
                    quote: current.quote,
                    readingId: current.evidence.readingId,
                    unit: current.evidence.unit,
                    name: current.location,
                  });
                }}
              >
                {"\u6253\u5f00\u539f\u6587"}
              </Button>
            ) : null}
            <SectionHeader title={"\u7ed3\u6784\u5316\u4fe1\u606f"} level={3} />
            {current.structure?.attributes.length ? (
              current.structure.attributes.map((a, i) => (
                <div key={i}>
                  <strong>{label(a.kind)}</strong>
                  <p>{a.value}</p>
                  <blockquote>{a.quote}</blockquote>
                </div>
              ))
            ) : (
              <p>
                {
                  "\u539f\u6587\u672a\u660e\u786e\u7684\u8bc4\u5206\u3001\u5f3a\u5236\u6216\u98ce\u9669\u5c5e\u6027\u4fdd\u6301\u5f85\u6838\u5b9e\u3002"
                }
              </p>
            )}
            <SectionHeader title={"\u5904\u7406\u8bb0\u5f55"} level={3} />
            {current.structure?.relations.length ? (
              <>
                <SectionHeader title={"\u6761\u6b3e\u5173\u7cfb"} level={3} />
                {current.structure.relations.map((relation, i) => {
                  const target = data.requirements.find(
                    (r) => r.evidence?.candidateId === relation.targetId,
                  );
                  return (
                    <div key={i}>
                      <strong>
                        {
                          {
                            supplements: "\u8865\u5145\u8bf4\u660e",
                            replaces: "\u66ff\u4ee3\u6761\u6b3e",
                            conflicts: "\u51b2\u7a81\u6761\u6b3e",
                            duplicates: "\u76f8\u540c\u8981\u6c42",
                          }[relation.kind]
                        }
                      </strong>
                      <p>{target?.text}</p>
                      <blockquote>{relation.quote}</blockquote>
                      <p>{relation.reason}</p>
                    </div>
                  );
                })}
              </>
            ) : null}
            <p>
              {current.structure?.confirmation?.note ||
                "\u7b49\u5f85\u6838\u9a8c\u6216\u4eba\u5de5\u51b3\u7b56"}
            </p>
            {!current.confirmed ? (
              <Button
                size="xl"
                onClick={() => {
                  setSelected(null);
                  openAssistant();
                }}
              >
                {"\u8ba9\u5c0f\u745c\u534f\u52a9\u5904\u7406"}
              </Button>
            ) : null}
          </div>
        ) : null}
      </Drawer>
      <Drawer
        open={!!source}
        onClose={() => setSource(null)}
        title={source?.name || "\u62db\u6807\u539f\u6587"}
        width="lg"
        closeLabel={"\u5173\u95ed"}
      >
        {source?.hash ? (
          <SourceReferenceReader
            pid={versionId}
            hash={source.hash}
            page={source.page}
            quote={source.quote}
          />
        ) : (
          <div className="jadera-tender-detail">
            {source?.units > 1 ? (
              <NativeSelect
                aria-label={"\u539f\u6587\u4f4d\u7f6e"}
                value={source.unit}
                onChange={(e) =>
                  setSource({ ...source, unit: Number(e.target.value) })
                }
              >
                {Array.from({ length: source.units }, (_, i) => (
                  <option key={i} value={i}>
                    {"\u539f\u6587 " + (i + 1)}
                  </option>
                ))}
              </NativeSelect>
            ) : null}
            {unit ? (
              <>
                <pre>{unit.text}</pre>
                {unit.tables?.map((table, i) => (
                  <Table key={i}>
                    <TableBody>
                      {table.rows.map((row, j) => (
                        <TableRow key={j}>
                          {row.map((cell, k) => (
                            <TableCell key={k}>{cell ?? ""}</TableCell>
                          ))}
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                ))}
              </>
            ) : (
              <p role={unitError ? "alert" : "status"}>
                {unitError || "\u6b63\u5728\u8bfb\u53d6\u539f\u6587"}
              </p>
            )}
          </div>
        )}
      </Drawer>
    </div>
  );
}
function ManualCorrection({ session }) {
  const draft = session.requirementEdit,
    id = useId();
  const update = (key, value) => {
    draft[key] = value;
    session.changed();
  };
  return (
    <div className="jadera-tender-detail">
      <Label htmlFor={id + "-text"}>{"\u9700\u6c42\u5185\u5bb9"}</Label>
      <Textarea
        id={id + "-text"}
        value={draft.text}
        maxLength={4000}
        onChange={(e) => update("text", e.target.value)}
      />
      <Label htmlFor={id + "-quote"}>{"\u4f9d\u636e\u539f\u6587"}</Label>
      <Textarea
        id={id + "-quote"}
        value={draft.quote}
        maxLength={4000}
        onChange={(e) => update("quote", e.target.value)}
      />
      <Label htmlFor={id + "-category"}>{"\u9700\u6c42\u5206\u7c7b"}</Label>
      <NativeSelect
        id={id + "-category"}
        value={draft.category}
        onChange={(e) => update("category", e.target.value)}
      >
        <option value="technical">{"\u6280\u672f\u8981\u6c42"}</option>
        <option value="commercial">{"\u5546\u52a1\u8981\u6c42"}</option>
      </NativeSelect>
      <SectionHeader
        title={"\u8981\u6c42\u5c5e\u6027"}
        level={3}
        action={
          <Button
            size="xl"
            variant="secondary"
            onClick={() =>
              update("attributes", [
                ...draft.attributes,
                { kind: "threshold", value: "", quote: "" },
              ])
            }
          >
            {"\u6dfb\u52a0\u5c5e\u6027"}
          </Button>
        }
      />
      {draft.attributes.map((a, i) => (
        <Card className="jadera-tender-request" key={i}>
          <NativeSelect
            aria-label={"\u5c5e\u6027\u7c7b\u578b " + (i + 1)}
            value={a.kind}
            onChange={(e) => {
              a.kind = e.target.value;
              session.changed();
            }}
          >
            {[
              "score",
              "mandatory",
              "disqualification",
              "threshold",
              "deadline",
            ].map((k) => (
              <option value={k} key={k}>
                {label(k)}
              </option>
            ))}
          </NativeSelect>
          <Input
            aria-label={"\u539f\u6587\u5c5e\u6027\u503c " + (i + 1)}
            placeholder={
              "\u4f7f\u7528\u539f\u6587\u4e2d\u7684\u51c6\u786e\u503c"
            }
            value={a.value}
            onChange={(e) => {
              a.value = e.target.value;
              session.changed();
            }}
          />
          <Textarea
            aria-label={"\u5c5e\u6027\u4f9d\u636e " + (i + 1)}
            value={a.quote}
            onChange={(e) => {
              a.quote = e.target.value;
              session.changed();
            }}
          />
          <Button
            variant="ghost"
            onClick={() =>
              update(
                "attributes",
                draft.attributes.filter((_, j) => i !== j),
              )
            }
          >
            {"\u79fb\u9664\u5c5e\u6027"}
          </Button>
        </Card>
      ))}
      <Label htmlFor={id + "-note"}>{"\u4fee\u8ba2\u8bf4\u660e"}</Label>
      <Textarea
        id={id + "-note"}
        value={draft.note}
        maxLength={1600}
        onChange={(e) => update("note", e.target.value)}
      />
      <div className="jadera-tender-controls">
        <Button
          size="xl"
          disabled={session.snapshot.busy || draft.note.trim().length < 4}
          onClick={() =>
            session.saveTenderRequirement({
              id: draft.id,
              patch: {
                text: draft.text,
                quote: draft.quote,
                category: draft.category,
                attributes: draft.attributes,
              },
              note: draft.note,
            })
          }
        >
          {"\u4fdd\u5b58\u5e76\u590d\u6838"}
        </Button>
        <Button
          size="xl"
          variant="secondary"
          disabled={session.snapshot.busy}
          onClick={() => {
            session.requirementEdit = null;
            session.emit({ dirty: false });
          }}
        >
          {"\u53d6\u6d88"}
        </Button>
      </div>
    </div>
  );
}
