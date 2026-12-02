"use client";
import React, { useState } from "react";
import {
  Badge,
  Button,
  Card,
  Drawer,
  EmptyState,
  Icon,
  Input,
  Label,
  Field,
  FieldLabel,
  Textarea,
  Checkbox,
  Table,
  TableHeader,
  TableHead,
  TableRow,
  TableBody,
  TableCell,
  Tabs,
  TabsList,
  TabsTrigger,
} from "@vxture/design-system";
import { budgetOutline, chapterBudget, planningReport } from "@bidproposal/workbench/models";
import { useWritingWorkspace } from "./provider";
import { TenderAssistant } from "./tender-page";
import { ManuscriptAssistant } from "./manuscript-assistant";
import { ProductionProgress } from "./production-progress";
/** Coverage detail is available on demand; an empty plan is not a wall of errors. */
export function PlanningIssues({report}) {
  const [visited,setVisited]=useState(false),[shown,setShown]=useState(6);
  const entries=[...report.missing.map(row=>({id:'missing-'+row.id,text:'\u5f85\u8986\u76d6\uff1a'+row.text})),
    ...report.duplicates.map(row=>({id:'duplicate-'+row.id,text:'\u8de8\u7ae0\u8986\u76d6 '+row.chapters.length+' \u5904\uff1a'+row.text}))];
  if(!entries.length && !report.invalid.length && !report.empty.length)return null;
  return <details className="jadera-planning-issues" data-planning-issues onToggle={event=>{if(event.currentTarget.open)setVisited(true);}}>
    <summary className="cursor-pointer rounded-md p-md hover:bg-muted/50 focus-visible:outline-2">
      {'\u9700\u6c42\u8986\u76d6\u660e\u7ec6\uff1a'+report.missing.length+' \u9879\u5f85\u8986\u76d6\uff0c'+report.invalid.length+' \u9879\u65e0\u6548\u5173\u8054\uff0c'+report.empty.length+' \u7ae0\u5f85\u5173\u8054\uff0c'+report.duplicates.length+' \u9879\u8de8\u7ae0\u8986\u76d6'}
    </summary>
    {visited?<div className="flex flex-col gap-md p-lg">
      {report.invalid.length?<p>{report.invalid.length+' \u9879\u5173\u8054\u5df2\u5931\u6548\u6216\u4e0d\u5c5e\u4e8e\u672c\u7248\u8303\u56f4'}</p>:null}
      {report.empty.length?<p>{report.empty.length+' \u7ae0\u5c1a\u672a\u5173\u8054\u9700\u6c42'}</p>:null}
      {entries.slice(0,shown).map(entry=><p key={entry.id}>{entry.text}</p>)}
      {shown<entries.length?<Button variant="secondary" onClick={()=>setShown(n=>n+6)}>{'\u67e5\u770b\u66f4\u591a\u8981\u6c42'}</Button>:null}
    </div>:null}
  </details>;
}

const openAssistant = () => window.dispatchEvent(new Event("jadera:open-assistant"));
const states = {
  running: "\u6b63\u5728\u89c4\u5212",
  waiting: "\u5f85\u4f60\u786e\u8ba4",
  paused: "\u5df2\u6682\u505c",
  completed: "\u76ee\u5f55\u5df2\u786e\u8ba4",
  cancelled: "\u5df2\u53d6\u6d88",
  stale: "\u4f9d\u636e\u5df2\u53d8\u5316",
  error: "\u9700\u5904\u7406",
};
const volume = {
  combined: "\u7efc\u5408\u6807",
  technical: "\u6280\u672f\u6807",
  commercial: "\u5546\u52a1\u6807",
};
const quality = {
  low: "\u8f83\u4f4e\u8d28\u91cf",
  normal: "\u6807\u51c6\u8d28\u91cf",
  high: "\u8f83\u9ad8\u8d28\u91cf",
  "very-high": "\u66f4\u9ad8\u8d28\u91cf",
};
const changeLabels = { added: "\u65b0\u589e", changed: "\u8c03\u6574", retained: "\u6cbf\u7528" };
export async function startPlanning(session) {
  if (session.planning?.run?.spec && ["stale", "error"].includes(session.planning.run.state)) {
    await session.planningCommand("cancel");
    if (session.snapshot.error) return;
  }
  openAssistant();
  await session.planningCommand("start");
}
export function WorkflowAssistant() {
  return <><ProductionProgress detailed/><StageAssistant/></>;
}
function StageAssistant() {
  const context = useWritingWorkspace();
  if (!context) return null;
  if (context.session.manuscript && (["chapters","review","export"].includes(context.session.active) ||
    ["running","waiting","error"].includes(context.session.manuscript.run?.state))) return <ManuscriptAssistant />;
  if (
    context.session.active === "planning" ||
    context.session.planning?.run?.pendingWrite ||
    ["running", "waiting", "paused", "error"].includes(context.session.planning?.run?.state)
  )
    return <PlanningAssistant />;
  return <TenderAssistant />;
}
export function PlanningAssistant() {
  const { session, snapshot } = useWritingWorkspace();
  const data = session.planning;
  if (!data) return null;
  const run = data.run,
    blocked = snapshot.busy || snapshot.dirty,
    ready = snapshot.status?.items.find((i) => i.id === "requirements")?.valid;
  const start = !run || ["completed", "cancelled", "stale"].includes(run.state) || !run.spec;
  if (run?.pendingWrite)
    return (
      <section className="jadera-tender-assistant" data-planning-assistant>
        <p>
          {
            "\u4e0a\u6b21\u76ee\u5f55\u4fdd\u5b58\u4e2d\u65ad\uff0c\u4fee\u6539\u610f\u56fe\u5df2\u4fdd\u7559\u3002\u53ef\u7ee7\u7eed\u4fdd\u5b58\uff0c\u6216\u4fdd\u7559\u76ee\u524d\u5df2\u5b58\u65b9\u6848\u3002"
          }
        </p>
        <div className="jadera-tender-controls">
          <Button disabled={blocked} onClick={() => session.planningCommand("retry-save")}>
            {"\u7ee7\u7eed\u4fdd\u5b58"}
          </Button>
          <Button
            variant="secondary"
            disabled={blocked}
            onClick={() => session.planningCommand("discard-save")}
          >
            {"\u4fdd\u7559\u5f53\u524d\u65b9\u6848"}
          </Button>
        </div>
      </section>
    );
  return (
    <section className="jadera-tender-assistant" data-planning-assistant>
      <div className="jadera-tender-assistant-heading">
        <Icon name="sparkle" size="sm" />
        <strong>{"\u7f16\u5199\u89c4\u5212"}</strong>
        <Badge variant="secondary">{run ? states[run.state] : "\u5f85\u5f00\u59cb"}</Badge>
      </div>
      <p>
        {!ready
          ? "\u672c\u7248\u9700\u6c42\u5c1a\u672a\u5c31\u7eea\u3002\u5148\u5904\u7406\u4f9d\u636e\u548c\u9700\u6c42\uff0c\u6211\u518d\u7ec4\u7ec7\u76ee\u5f55\u4e0e\u7bc7\u5e45\u3002"
          : run?.state === "waiting"
            ? "\u65b9\u6848\u5df2\u653e\u5728\u4e2d\u95f4\uff0c\u8bf7\u67e5\u770b\u76ee\u5f55\u3001\u8986\u76d6\u548c\u7bc7\u5e45\u5206\u914d\u540e\u51b3\u5b9a\u662f\u5426\u91c7\u7528\u3002"
            : run?.state === "completed"
              ? "\u76ee\u5f55\u5df2\u786e\u8ba4\u5e76\u4fdd\u5b58\u3002\u539f\u6b63\u6587\u548c\u5386\u53f2\u6210\u679c\u4fdd\u7559\uff0c\u7f16\u5199\u5c06\u4f7f\u7528\u8fd9\u4efd\u89c4\u5212\u3002"
              : "\u6211\u4f1a\u7ed3\u5408\u672c\u7248\u8981\u6c42\u7ec4\u7ec7\u76ee\u5f55\uff0c\u6838\u5bf9\u9700\u6c42\u8986\u76d6\uff0c\u5e76\u5206\u914d\u7ae0\u8282\u548c\u5206\u8282\u7bc7\u5e45\u3002"}
      </p>
      {run?.error ? <p role="alert">{run.error}</p> : null}
      {data.candidateError ? <p role="alert">{data.candidateError}</p> : null}
      {run?.phase === "manual" && !data.plan.approved && data.plan.outline.length ? (
        <Button
          disabled={blocked || !ready || !data.report.valid}
          onClick={() =>
            session.planningCommand("confirm-outline", {
              planRevision: data.planRevision,
              matrixRevision: data.matrixRevision,
            })
          }
        >
          {"\u786e\u8ba4\u5f53\u524d\u76ee\u5f55"}
        </Button>
      ) : null}
      {run?.state === "waiting" ? (
        <>
          {data.candidate?.summary ? <p>{data.candidate.summary}</p> : null}
          <div className="jadera-tender-controls">
            <Button
              disabled={blocked || !data.candidate?.report.valid}
              onClick={() => session.planningCommand("accept")}
            >
              {"\u91c7\u7528\u65b9\u6848"}
            </Button>
            <Button
              variant="secondary"
              disabled={blocked}
              onClick={() => session.planningCommand("reject")}
            >
              {"\u4fdd\u7559\u539f\u65b9\u6848"}
            </Button>
          </div>
        </>
      ) : (
        <div className="jadera-tender-controls">
          {start ? (
            <Button disabled={blocked || !ready} onClick={() => startPlanning(session)}>
              {"\u89c4\u5212\u76ee\u5f55"}
            </Button>
          ) : (
            <Button
              disabled={blocked}
              variant={run.state === "running" ? "secondary" : "default"}
              onClick={() =>
                session.planningCommand(
                  run.state === "running" ? "pause" : run.state === "error" ? "retry" : "resume",
                )
              }
            >
              {run.state === "running"
                ? "\u6682\u505c"
                : run.state === "error"
                  ? "\u91cd\u8bd5"
                  : "\u7ee7\u7eed\u89c4\u5212"}
            </Button>
          )}
          {!start ? (
            <Button
              disabled={blocked}
              variant="ghost"
              onClick={() => session.planningCommand("cancel")}
            >
              {"\u53d6\u6d88\u540e\u7eed\u6267\u884c"}
            </Button>
          ) : null}
        </div>
      )}
      {data.legacyRequest ? (
        <p>
          {
            "\u5df2\u6709\u89c4\u5212\u4efb\u52a1\u8bb0\u5f55\uff0c\u53ef\u4ece\u4efb\u52a1\u680f\u5904\u7406\u3002"
          }
        </p>
      ) : null}
    </section>
  );
}
export function PlanningPage() {
  const { session, snapshot } = useWritingWorkspace();
  const data = session.planning;
  const [tab, setTab] = useState("candidate"),
    [selected, setSelected] = useState("");
  if (!data)
    return (
      <EmptyState
        icon="tree-structure"
        title={"\u6b63\u5728\u8bfb\u53d6\u89c4\u5212"}
        description={session.planningError}
      />
    );
  const editing = !!session.planningEdit,
    proposed = !editing && !!data.candidate && (tab === "candidate" || !data.plan.outline.length);
  const value = editing ? session.planningEdit : data.plan,
    outline = proposed ? data.candidate.outline : value.outline;
  const matrix = {
    rows: data.requirements,
    effectiveRows: data.requirements.filter((r) => !r.structure || r.structure.state === "active"),
  };
  const report = editing
    ? planningReport(value, matrix)
    : proposed
      ? data.candidate.report
      : data.report;
  const proposalChanged =
    data.candidate?.changes.filter((change) => change.kind === "changed" && change.hasBody) || [];
  const chapter = outline.find((c) => c.id === selected),
    affected = new Set(data.report.affected.map((c) => c.id));
  const changed = () => {
    session.changed();
  };
  const edit = async () => {
    if (data.run?.spec && ["running", "waiting", "paused"].includes(data.run.state)) {
      await session.planningCommand("cancel");
      if (session.snapshot.error) return;
    }
    session.planningEdit = structuredClone(data.plan);
    session.planningEdit.approved = false;
    changed();
  };
  const replace = (id, patch) => {
    session.planningEdit.outline = session.planningEdit.outline.map((c) =>
      c.id === id ? { ...c, ...patch } : c,
    );
    changed();
  };
  return (
    <fieldset disabled={snapshot.busy} className="jadera-planning-workspace" data-planning-page>
      <div className="jadera-planning-toolbar">
        <div className="jadera-planning-facts">
          <span>{volume[value.volume]}</span>
          <span>{value.pages + " \u9875"}</span>
          <span>{quality[value.quality]}</span>
          <span>
            {
              {
                none: "\u6587\u5b57\u4e3a\u4e3b",
                selective: "\u9002\u91cf\u56fe\u8868",
                rich: "\u4e30\u5bcc\u56fe\u8868",
              }[value.figures]
            }
          </span>
          <span>
            {
              {
                metrics: "\u6309\u9700",
                providers: "\u660e\u6807",
                "on-demand": "\u6309\u9700",
                named: "\u660e\u6807",
                anonymous: "\u6697\u6807",
              }[value.mode]
            }
          </span>
          {value.responseScope ? (
            <span title={value.responseScope}>{value.responseScope}</span>
          ) : null}
        </div>
        <Button
          variant="secondary"
          disabled={snapshot.dirty}
          onClick={() => session.runtime.configure()}
        >
          {"\u7248\u672c\u914d\u7f6e"}
        </Button>
      </div>
      <div className="jadera-planning-toolbar">
        {data.candidate && !editing ? (
          <Tabs value={proposed ? "candidate" : "current"} onValueChange={setTab}>
            <TabsList>
              <TabsTrigger value="candidate">{"\u5c0f\u745c\u5efa\u8bae"}</TabsTrigger>
              <TabsTrigger value="current">{"\u5f53\u524d\u76ee\u5f55"}</TabsTrigger>
            </TabsList>
          </Tabs>
        ) : (
          <span className="jadera-planning-facts">
            {value.approved ? "\u5df2\u786e\u8ba4" : "\u76ee\u5f55\u8349\u6848"}
          </span>
        )}
        <div className="jadera-tender-controls">
          {editing ? (
            <>
              <Button
                variant="secondary"
                onClick={() => {
                  session.planningEdit.outline = budgetOutline(value.outline, value.pages);
                  changed();
                }}
              >
                {"\u81ea\u52a8\u5206\u914d\u7bc7\u5e45"}
              </Button>
              <Button
                variant="secondary"
                onClick={() => {
                  session.planningEdit.outline.push({
                    id: crypto.randomUUID(),
                    title: "\u65b0\u7ae0\u8282",
                    purpose: "",
                    requirementIds: [],
                  });
                  changed();
                }}
                disabled={outline.length >= 80}
              >
                {"\u6dfb\u52a0\u7ae0\u8282"}
              </Button>
            </>
          ) : (
            <Button variant="secondary" disabled={snapshot.busy} onClick={edit}>
              {"\u624b\u5de5\u8c03\u6574"}
            </Button>
          )}
        </div>
      </div>
      {proposed && data.candidate.summary ? (
        <p className="jadera-planning-summary">{data.candidate.summary}</p>
      ) : null}
      <div className="jadera-planning-facts" role="status">
        <span>{"\u9700\u6c42\u8986\u76d6 " + report.covered + "/" + report.total}</span>
        <span>
          {"\u7bc7\u5e45 " +
            Math.round(report.estimatedPages * 100) / 100 +
            "/" +
            value.pages +
            " \u9875"}
        </span>
        <span>{report.sectionCount + " \u4e2a\u5206\u8282"}</span>
        <span>{"\u9875\u6570\u4e3a\u4f30\u7b97\u76ee\u6807"}</span>
      </div>
      {report.budgetError ? (
        <p className="jadera-writing-feedback" role="status">
          {
            "\u7ae0\u8282\u4e0e\u5206\u8282\u7bc7\u5e45\u5c1a\u672a\u4e0e\u672c\u7248\u76ee\u6807\u5bf9\u9f50\uff0c\u8bf7\u8c03\u6574\u6216\u81ea\u52a8\u5206\u914d\u3002"
          }
        </p>
      ) : null}
      {outline.length ? (
        <Card className="jadera-planning-directory">
          <Table aria-label={"\u7f16\u5199\u76ee\u5f55"}>
            <TableHeader>
              <TableRow>
                <TableHead className="jadera-planning-number">{"\u5e8f\u53f7"}</TableHead>
                <TableHead>{"\u7ae0\u8282"}</TableHead>
                <TableHead className="jadera-planning-budget">{"\u7bc7\u5e45"}</TableHead>
                <TableHead className="jadera-planning-budget">{"\u9700\u6c42"}</TableHead>
                <TableHead className="jadera-planning-number">{"\u8be6\u60c5"}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {outline.map((c, index) => (
                <TableRow key={c.id}>
                  <TableCell className="jadera-planning-number">
                    {String(index + 1).padStart(2, "0")}
                  </TableCell>
                  <TableCell>
                    <button className="jadera-planning-chapter" onClick={() => setSelected(c.id)}>
                      <Icon name="file-text" size="sm" />
                      <span>{c.title}</span>
                    </button>
                    {c.purpose ? <p className="jadera-planning-purpose">{c.purpose}</p> : null}
                    <div className="jadera-tender-tags">
                      {proposed ? (
                        <Badge variant="secondary">
                          {
                            changeLabels[
                              data.candidate.changes.find((change) => change.id === c.id)?.kind
                            ]
                          }
                        </Badge>
                      ) : null}
                      {affected.has(c.id) ? (
                        <Badge variant="secondary">{"\u4f9d\u636e\u53d8\u5316"}</Badge>
                      ) : null}
                    </div>
                  </TableCell>
                  <TableCell className="jadera-planning-budget">
                    {c.pageBudget != null ? c.pageBudget + " \u9875" : "\u5f85\u5206\u914d"}
                    <small>{(c.sections?.length || 0) + " \u8282"}</small>
                  </TableCell>
                  <TableCell className="jadera-planning-budget">
                    {c.requirementIds.length}
                  </TableCell>
                  <TableCell className="jadera-planning-number">
                    <Button
                      variant="ghost"
                      aria-label={"\u67e5\u770b\u7ae0\u8282\uff1a" + c.title}
                      onClick={() => setSelected(c.id)}
                    >
                      <Icon name="arrow-up-right" size="sm" />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      ) : (
        <EmptyState
          icon="tree-structure"
          title={"\u8ba9\u5c0f\u745c\u7ec4\u7ec7\u76ee\u5f55\u4e0e\u7bc7\u5e45"}
          description={
            "\u6839\u636e\u672c\u7248\u5df2\u786e\u8ba4\u9700\u6c42\u89c4\u5212\uff0c\u65b9\u6848\u51c6\u5907\u540e\u8bf7\u4f60\u51b3\u5b9a\u3002"
          }
          action={
            <Button disabled={snapshot.busy || snapshot.dirty} onClick={openAssistant}>
              {"\u6253\u5f00\u5c0f\u745c"}
            </Button>
          }
        />
      )}
      <PlanningIssues report={report}/>
      {data.report.affected.length ||
      (proposed && (data.candidate?.removed.length || proposalChanged.length)) ||
      (!data.report.baselineKnown && data.plan.outline.length) ? (
        <Card className="jadera-planning-impact">
          <strong>{"\u53d8\u66f4\u5f71\u54cd"}</strong>
          {!data.report.baselineKnown ? (
            <p>
              {
                "\u65e7\u76ee\u5f55\u5c1a\u65e0\u4f9d\u636e\u5feb\u7167\uff0c\u672c\u6b21\u786e\u8ba4\u540e\u5efa\u7acb\u3002\u539f\u76ee\u5f55\u4e0e\u6b63\u6587\u4fdd\u7559\u3002"
              }
            </p>
          ) : null}
          {data.report.affected.map((c) => (
            <p key={c.id}>
              {c.title +
                " \u00b7 " +
                (c.hasBody
                  ? "\u5df2\u6709\u6b63\u6587\u4fdd\u7559\uff0c\u540e\u7eed\u9700\u6838\u5bf9"
                  : "\u9700\u786e\u8ba4\u89c4\u5212")}
            </p>
          ))}
          {proposed
            ? proposalChanged.map((c) => (
                <p key={"proposal-" + c.id}>
                  {c.title +
                    " \u00b7 \u76ee\u5f55\u6216\u7bc7\u5e45\u5efa\u8bae\u8c03\u6574\uff0c\u539f\u6b63\u6587\u4fdd\u7559\uff0c\u9700\u540e\u7eed\u6838\u5bf9\u3002"}
                </p>
              ))
            : null}
          {proposed
            ? data.candidate.removed.map((c) => (
                <p key={c.id}>
                  {"\u5efa\u8bae\u79fb\u51fa\u76ee\u5f55\uff1a" +
                    c.title +
                    (c.hasBody ? "\uff08\u539f\u6b63\u6587\u4fdd\u7559\uff09" : "")}
                </p>
              ))
            : null}
        </Card>
      ) : null}
      <Drawer
        open={!!chapter}
        onClose={() => setSelected("")}
        width="lg"
        title={chapter?.title || "\u7ae0\u8282\u8be6\u60c5"}
        closeLabel={"\u5173\u95ed"}
      >
        {chapter ? (
          <fieldset
            disabled={snapshot.busy}
            className="jadera-tender-detail jadera-planning-editor"
          >
            {editing ? (
              <>
                <Field orientation="labeled" labelWidth="sm">
                  <FieldLabel htmlFor={chapter.id + "-title"}>
                    {"\u7ae0\u8282\u540d\u79f0"}
                  </FieldLabel>
                  <Input
                    id={chapter.id + "-title"}
                    value={chapter.title}
                    maxLength={100}
                    onChange={(e) => replace(chapter.id, { title: e.target.value })}
                  />
                </Field>
                <Field orientation="labeled" labelWidth="sm">
                  <FieldLabel htmlFor={chapter.id + "-purpose"}>
                    {"\u7ae0\u8282\u76ee\u7684"}
                  </FieldLabel>
                  <Textarea
                    id={chapter.id + "-purpose"}
                    value={chapter.purpose || ""}
                    maxLength={1000}
                    onChange={(e) => replace(chapter.id, { purpose: e.target.value })}
                  />
                </Field>
                <Field orientation="labeled" labelWidth="sm">
                  <FieldLabel htmlFor={chapter.id + "-pages"}>
                    {"\u76ee\u6807\u9875\u6570"}
                  </FieldLabel>
                  <Input
                    id={chapter.id + "-pages"}
                    type="number"
                    min={0.01}
                    max={3000}
                    step={0.01}
                    value={chapter.pageBudget ?? ""}
                    onChange={(e) => {
                      const pages = Number(e.target.value);
                      if (pages > 0 && pages <= 3000)
                        replace(chapter.id, chapterBudget(chapter, pages));
                    }}
                  />
                </Field>
                <div className="jadera-tender-controls">
                  {[-1, 1].map((delta) => (
                    <Button
                      key={delta}
                      variant="secondary"
                      onClick={() => {
                        const index = value.outline.findIndex((c) => c.id === chapter.id),
                          target = index + delta;
                        if (target < 0 || target >= value.outline.length) return;
                        [value.outline[index], value.outline[target]] = [
                          value.outline[target],
                          value.outline[index],
                        ];
                        changed();
                      }}
                    >
                      {delta < 0 ? "\u4e0a\u79fb" : "\u4e0b\u79fb"}
                    </Button>
                  ))}
                  <Button
                    variant="secondary"
                    onClick={() => {
                      session.planningEdit.outline = value.outline.filter(
                        (c) => c.id !== chapter.id,
                      );
                      setSelected("");
                      changed();
                    }}
                  >
                    {"\u79fb\u51fa\u76ee\u5f55"}
                  </Button>
                </div>
              </>
            ) : chapter.purpose ? (
              <p>{chapter.purpose}</p>
            ) : null}
            <div>
              {"\u54cd\u5e94\u9700\u6c42"}
              {data.requirements
                .filter((r) =>
                  editing
                    ? (value.volume === "combined" || r.category === value.volume) &&
                      (!r.structure || r.structure.state === "active")
                    : chapter.requirementIds.includes(r.id),
                )
                .map((r) => (
                  <div key={r.id} className="jadera-planning-source">
                    {editing ? (
                      <Label className="jadera-writing-check">
                        <Checkbox
                          checked={chapter.requirementIds.includes(r.id)}
                          onCheckedChange={(checked) => {
                            const ids = new Set(chapter.requirementIds);
                            checked === true ? ids.add(r.id) : ids.delete(r.id);
                            if (ids.size > 8) {
                              session.emit({
                                notice:
                                  "\u6bcf\u7ae0\u6700\u591a\u5173\u8054 8 \u9879\u9700\u6c42\uff0c\u8bf7\u62c6\u5206\u7ae0\u8282",
                              });
                              return;
                            }
                            replace(chapter.id, {
                              requirementIds: [...ids],
                              ...(chapter.pageBudget
                                ? {
                                    sections: chapterBudget(
                                      { ...chapter, requirementIds: [...ids] },
                                      chapter.pageBudget,
                                    ).sections,
                                  }
                                : {}),
                            });
                          }}
                        />
                        {r.text}
                      </Label>
                    ) : (
                      <strong>{r.text}</strong>
                    )}
                    <blockquote>{r.quote}</blockquote>
                    <small>{r.location}</small>
                  </div>
                ))}
            </div>
            {chapter.sections?.length ? (
              <div>
                {"\u5206\u8282\u9884\u7b97"}
                {chapter.sections.map((s) => (
                  <div key={s.id} className="jadera-planning-section">
                    <span>{s.title}</span>
                    <span>
                      {s.pageBudget +
                        " \u9875 \u00b7 " +
                        s.targetCharacters +
                        " \u5b57\u76ee\u6807"}
                    </span>
                  </div>
                ))}
              </div>
            ) : null}
          </fieldset>
        ) : null}
      </Drawer>
    </fieldset>
  );
}
