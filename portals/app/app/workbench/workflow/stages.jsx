"use client";
import React, { useEffect, useId, useRef, useState } from "react";
import {
  Badge,
  Button,
  Card,
  Checkbox,
  Drawer,
  EmptyState,
  Input,
  Label,
  NativeSelect,
  SectionHeader,
  Table,
  TableHeader,
  TableHead,
  TableBody,
  TableRow,
  TableCell,
  Textarea,
} from "@vxture/design-system";
import {
  WorkflowStage,
  MarkdownViewer,
  PdfViewer,
  DocumentPage,
} from "@bidproposal/shared/presentation";
import { useWritingWorkspace } from "./provider";
import { writingPath } from "./routes";
import { useRouter } from "next/navigation";
import { TenderPage } from "./tender-page";
import { PlanningPage } from "./planning-page";
import { ProductionProgress } from "./production-progress";
import { tenderMessage, tenderPrimaryAction, canStartProduction, activeProductionAction } from "./tender-progress.mjs";

const t = {
  save: "\u4fdd\u5b58",
  cancel: "\u53d6\u6d88",
  refresh: "\u5237\u65b0",
  confirm: "\u786e\u8ba4",
  close: "\u5173\u95ed",
  source: "\u6765\u6e90\u4f9d\u636e",
};
const stateLabel = {
  pending: "\u5f85\u5904\u7406",
  submitting: "\u63d0\u4ea4\u4e2d",
  running: "\u8fd0\u884c\u4e2d",
  candidate: "\u5019\u9009\u5f85\u786e\u8ba4",
  done: "\u5df2\u4fdd\u5b58",
  error: "\u9700\u91cd\u8bd5",
  completed: "\u5df2\u5b8c\u6210",
  waiting: "\u7b49\u5f85\u786e\u8ba4",
  paused: "\u5df2\u6682\u505c",
  ready: "\u53ef\u63a5\u5165",
  review: "\u9700\u590d\u6838",
  clarification: "\u5f85\u6f84\u6e05",
  excluded: "\u5df2\u6392\u9664",
  "source-error": "\u6765\u6e90\u5f85\u5904\u7406",
};
export function Field({ label, children }) {
  const id = useId();
  const control =
    React.isValidElement(children) &&
    [Input, Textarea, NativeSelect].includes(children.type);
  return (
    <div className="jadera-writing-field">
      <Label htmlFor={control ? id : undefined}>{label}</Label>
      {control ? React.cloneElement(children, { id }) : children}
    </div>
  );
}
export function Block({ title, action, children }) {
  return (
    <Card
      className={
        "jadera-writing-block" +
        (!title && action ? " jadera-writing-block-summary" : "")
      }
    >
      {title ? (
        <SectionHeader title={title} divider={false} action={action} />
      ) : null}
      <div>{children}</div>
      {!title && action ? action : null}
    </Card>
  );
}
function Job({ job, onReview }) {
  if (!job) return null;
  return (
    <div className="jadera-writing-job">
      <Badge variant="secondary">{stateLabel[job.state] || job.state}</Badge>
      <span>
        {job.steps?.filter((s) => s.state === "done").length || 0}/
        {job.steps?.length || 0}
      </span>
      {job.error && <span role="alert">{tenderMessage(job.error)}</span>}
      {job.steps
        ?.filter((s) => s.taskInstanceId && s.waitingOn?.length)
        .map((s) => (
          <Button
            key={s.id}
            size="xl"
            variant="secondary"
            onClick={() => onReview(s.taskInstanceId)}
          >
            {"\u5904\u7406\u5f85\u786e\u8ba4\u4efb\u52a1"}
          </Button>
        ))}
    </div>
  );
}
function JobControls({ job, onControl, busy }) {
  if (!job || job.state === "completed" || job.state === "cancelled")
    return null;
  const kinds =
    job.state === "error"
      ? ["retry"]
      : job.state === "paused"
        ? ["resume"]
        : ["pause"];
  return (
    <div className="jadera-writing-inline">
      {kinds.map((kind) => (
        <Button
          key={kind}
          size="xl"
          variant="secondary"
          disabled={busy}
          onClick={() => onControl(kind)}
        >
          {
            {
              pause: "\u6682\u505c",
              resume: "\u7ee7\u7eed",
              retry: "\u91cd\u8bd5",
            }[kind]
          }
        </Button>
      ))}
    </div>
  );
}
function ReadingUnit({ model, readingId, index }) {
  const ref = useRef(null),
    [unit, setUnit] = useState(),
    [failed, setFailed] = useState(false),
    [visible, setVisible] = useState(false);
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: "400px" },
    );
    if (ref.current) observer.observe(ref.current);
    return () => observer.disconnect();
  }, [readingId, index]);
  useEffect(() => {
    if (!visible) return;
    let active = true;
    void model
      .unit(readingId, index)
      .then((value) => {
        if (active) setUnit(value);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [visible, readingId, index, model]);
  return (
    <section ref={ref} className="jadera-writing-unit">
      <h3>{"\u539f\u6587 " + (index + 1)}</h3>
      {unit ? (
        <>
          <pre>{unit.text}</pre>
          {unit.tables?.map((table, i) => (
            <Table key={i}>
              <TableBody>
                {table.rows.map((row, j) => (
                  <TableRow key={j}>
                    {row.map((cell, k) => (
                      <TableCell key={k}>
                        {cell ?? "\u5408\u5e76\u4f4d\u7f6e"}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ))}
          {unit.flags?.map((flag) => (
            <Badge key={flag} variant="secondary">
              {flag}
            </Badge>
          ))}
        </>
      ) : failed ? (
        <Button
          onClick={() => {
            setFailed(false);
            setVisible(false);
            setTimeout(() => setVisible(true), 0);
          }}
        >
          {"\u91cd\u8bd5\u8bfb\u53d6"}
        </Button>
      ) : (
        <span role="status">{"\u7b49\u5f85\u8bfb\u53d6\u539f\u6587"}</span>
      )}
    </section>
  );
}
function Analysis({ session, model }) {
  const { reading, batch, verification, candidates, results, clarification } =
    model;
  const [file, setFile] = useState(reading.files[0]?.id || ""),
    [view, setView] = useState(false),
    [scope, setScope] = useState(""),
    [selected, setSelected] = useState(null),
    [note, setNote] = useState(""),
    [candidateText, setCandidateText] = useState(""),
    [candidateQuote, setCandidateQuote] = useState(""),
    [candidateScope, setCandidateScope] = useState("target"),
    [disposition, setDisposition] = useState("resolved");
  const selectedReading = reading.jobs.find(
    (j) => j.id === session.selection.reading,
  );
  const action = (name, ...args) => session.action(name, ...args);
  const pick = (row) => {
    setSelected(row);
    setNote(row.decision?.note || "");
    setCandidateText(row.text);
    setCandidateQuote(row.quote);
    setCandidateScope(row.decision?.scope || "target");
    setDisposition(row.decision?.disposition || "resolved");
  };
  return (
    <>
      <Block title={"\u62db\u6807\u539f\u6587"}>
        <div className="jadera-writing-fields">
          <Field label={"\u62db\u6807\u8d44\u6599"}>
            <NativeSelect
              value={file}
              onChange={(e) => setFile(e.target.value)}
            >
              <option value="">{"\u9009\u62e9\u539f\u4ef6"}</option>
              {reading.files.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Button
            size="xl"
            disabled={!file || session.snapshot.busy}
            onClick={() => action("read", file)}
          >
            {"\u8bfb\u53d6\u539f\u6587"}
          </Button>
          <Field label={"\u539f\u6587\u5feb\u7167"}>
            <NativeSelect
              value={session.selection.reading || ""}
              onChange={(e) => action("select-reading", e.target.value)}
            >
              <option value="">{"\u5c1a\u672a\u8bfb\u53d6"}</option>
              {reading.jobs.map((j) => (
                <option key={j.id} value={j.id}>
                  {j.name + " \u00b7 " + (stateLabel[j.state] || j.state)}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Button
            size="xl"
            variant="secondary"
            onClick={() => setView(true)}
            disabled={!selectedReading}
          >
            {"\u67e5\u770b\u539f\u6587"}
          </Button>
        </div>
      </Block>
      <Block title={"\u5206\u6279\u89e3\u8bfb"}>
        <Job job={batch.job} onReview={session.runtime.review} />
        <div className="jadera-writing-inline">
          {["pause", "resume", "retry"].map((kind) => (
            <Button
              key={kind}
              size="xl"
              variant="secondary"
              disabled={!batch.job || session.snapshot.busy}
              onClick={() => action("batch-control", kind)}
            >
              {
                {
                  pause: "\u6682\u505c",
                  resume: "\u7ee7\u7eed",
                  retry: "\u91cd\u8bd5\u5931\u8d25\u6279\u6b21",
                }[kind]
              }
            </Button>
          ))}
          <Button
            size="xl"
            variant="secondary"
            disabled={!results.some((result) => result.error)}
            onClick={() => action("retry-invalid")}
          >
            {"\u8865\u8dd1\u5f02\u5e38\u7ed3\u679c"}
          </Button>
        </div>
        {results.map((result) => (
          <p key={result.batchId}>
            {result.batchId +
              " \u00b7 " +
              (result.error || "\u5df2\u4fdd\u5b58")}
          </p>
        ))}
      </Block>
      {verification ? (
        <Block title={"\u6765\u6e90\u6838\u9a8c\u4e0e\u5019\u9009\u9700\u6c42"}>
          <div className="jadera-writing-inline">
            <Input
              aria-label={"\u9002\u7528\u8303\u56f4"}
              value={scope}
              onChange={(e) => setScope(e.target.value)}
              placeholder={batch.plan?.name}
            />
            <Button
              size="xl"
              disabled={session.snapshot.busy}
              onClick={() => action("verify", scope || batch.plan.name)}
            >
              {"\u6838\u9a8c\u6765\u6e90"}
            </Button>
            <Button
              size="xl"
              disabled={session.snapshot.busy}
              onClick={() => action("adopt-requirements")}
            >
              {"\u63a5\u5165\u5df2\u6838\u9a8c\u9700\u6c42"}
            </Button>
          </div>
          <Job
            job={verification.request.job}
            onReview={session.runtime.review}
          />
          <JobControls
            job={verification.request.job}
            busy={session.snapshot.busy}
            onControl={(kind) => action("verification-control", kind)}
          />
          <div className="jadera-writing-list">
            {candidates.map((row) => (
              <Button
                key={row.id}
                variant="ghost"
                className="jadera-writing-list-item"
                onClick={() => pick(row)}
              >
                <span>{row.text}</span>
                <Badge variant="secondary">
                  {stateLabel[row.status] || row.status}
                </Badge>
              </Button>
            ))}
          </div>
        </Block>
      ) : null}
      {clarification ? (
        <Block
          title={"\u6f84\u6e05\u8be2\u95ee"}
          action={
            <Button
              size="xl"
              variant="secondary"
              disabled={session.snapshot.busy}
              onClick={() => action("clarify")}
            >
              {"\u751f\u6210\u8be2\u95ee\u8349\u7a3f"}
            </Button>
          }
        >
          <Job
            job={clarification.request.job}
            onReview={session.runtime.review}
          />
          <JobControls
            job={clarification.request.job}
            busy={session.snapshot.busy}
            onControl={(kind) => action("clarification-control", kind)}
          />
          {clarification.stale ? (
            <p role="status">
              {
                "\u4f9d\u636e\u5df2\u53d8\u66f4\uff0c\u5f53\u524d\u4e3a\u5386\u53f2\u8349\u7a3f"
              }
            </p>
          ) : null}
          {clarification.errors.map((error, i) => (
            <p role="alert" key={i}>
              {error.message}
            </p>
          ))}
          {clarification.items.map((item) => (
            <section key={item.id}>
              <h3>{item.title}</h3>
              <p>{item.impact}</p>
              <p>{item.question}</p>
              <blockquote>{item.inquiryDraft}</blockquote>
              <p>{item.reason}</p>
            </section>
          ))}
        </Block>
      ) : null}
      <Drawer
        open={view}
        onClose={() => setView(false)}
        width="lg"
        title={selectedReading?.name || "\u539f\u6587"}
        closeLabel={t.close}
      >
        {selectedReading &&
          Array.from({ length: selectedReading.units || 0 }, (_, i) => (
            <ReadingUnit
              key={selectedReading.id + ":" + i}
              model={reading}
              readingId={selectedReading.id}
              index={i}
            />
          ))}
      </Drawer>
      <Drawer
        open={!!selected}
        onClose={() => setSelected(null)}
        width="lg"
        title={t.source}
        closeLabel={t.close}
        footer={
          <Button
            size="xl"
            disabled={session.snapshot.busy}
            onClick={async () => {
              await action("source-decision", selected.id, {
                text: candidateText,
                quote: candidateQuote,
                scope: candidateScope,
                note,
                disposition,
                segmentId: selected.segmentId,
              });
              if (!session.snapshot.error) setSelected(null);
            }}
          >
            {"\u4fdd\u5b58\u590d\u6838\u8bb0\u5f55"}
          </Button>
        }
      >
        {selected ? (
          <>
            <Field label={"\u9700\u6c42\u5185\u5bb9"}>
              <Textarea
                value={candidateText}
                onChange={(e) => setCandidateText(e.target.value)}
              />
            </Field>
            <Field label={"\u4f9d\u636e\u539f\u6587"}>
              <Textarea
                value={candidateQuote}
                onChange={(e) => setCandidateQuote(e.target.value)}
              />
            </Field>
            <p>{selected.review?.reason || selected.check?.reason || ""}</p>
            <Field label={"\u9002\u7528\u8303\u56f4"}>
              <NativeSelect
                value={candidateScope}
                onChange={(e) => setCandidateScope(e.target.value)}
              >
                <option value="target">{"\u672c\u7248\u8303\u56f4"}</option>
                <option value="shared">{"\u5171\u7528\u8981\u6c42"}</option>
                <option value="other">{"\u5176\u4ed6\u8303\u56f4"}</option>
              </NativeSelect>
            </Field>
            <Field label={"\u590d\u6838\u8bf4\u660e"}>
              <Textarea
                maxLength={1600}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </Field>
            <Field label={"\u5904\u7f6e\u7ed3\u8bba"}>
              <NativeSelect
                value={disposition}
                onChange={(e) => setDisposition(e.target.value)}
              >
                <option value="resolved">{"\u5df2\u89e3\u51b3"}</option>
                <option value="clarification">
                  {"\u9700\u4e66\u9762\u6f84\u6e05"}
                </option>
                <option value="recorded">{"\u4fdd\u7559\u7591\u70b9"}</option>
              </NativeSelect>
            </Field>
            <ReadingUnit
              model={reading}
              readingId={batch.plan.readingId}
              index={selected.unit}
            />
          </>
        ) : null}
      </Drawer>
    </>
  );
}
function RequirementsPanel({ session, model }) {
  const { matrix } = model;
  const [search, setSearch] = useState(""),
    [filter, setFilter] = useState("all"),
    [selectedId, setSelectedId] = useState(""),
    [page, setPage] = useState(0),
    [reviewNote, setReviewNote] = useState("");
  const selected = matrix.rows.find((row) => row.id === selectedId),
    rows = matrix.rows.filter(
      (row) =>
        (filter === "all" ||
          (filter === "pending" ? !row.confirmed : row.category === filter)) &&
        [row.text, row.quote, row.location].join(" ").includes(search),
    );
  const edit = (key, value) => {
    matrix.edit(selected.id, { [key]: value });
    session.changed();
  };
  return (
    <>
      <div className="jadera-writing-inline">
        <Input
          aria-label={"\u641c\u7d22\u9700\u6c42"}
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(0);
          }}
        />
        <NativeSelect
          aria-label={"\u9700\u6c42\u7b5b\u9009"}
          value={filter}
          onChange={(e) => {
            setFilter(e.target.value);
            setPage(0);
          }}
        >
          <option value="all">{"\u5168\u90e8\u9700\u6c42"}</option>
          <option value="pending">{"\u5f85\u786e\u8ba4"}</option>
          <option value="commercial">{"\u5546\u52a1\u9700\u6c42"}</option>
          <option value="technical">{"\u6280\u672f\u9700\u6c42"}</option>
        </NativeSelect>
        <Button
          size="xl"
          variant="secondary"
          onClick={() => {
            matrix.add({ text: "\u65b0\u589e\u9700\u6c42" });
            setSelectedId(matrix.rows.at(-1).id);
            session.changed();
          }}
        >
          {"\u6dfb\u52a0\u9700\u6c42"}
        </Button>
      </div>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{"\u5206\u7c7b"}</TableHead>
            <TableHead>{"\u9700\u6c42\u5185\u5bb9"}</TableHead>
            <TableHead>{"\u72b6\u6001"}</TableHead>
            <TableHead>{t.source}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.slice(page * 40, (page + 1) * 40).map((row) => (
            <TableRow key={row.id}>
              <TableCell>
                {row.category === "technical" ? "\u6280\u672f" : "\u5546\u52a1"}
              </TableCell>
              <TableCell>
                <Button variant="ghost" onClick={() => setSelectedId(row.id)}>
                  {row.text}
                </Button>
              </TableCell>
              <TableCell>
                {matrix.sourceProblems.has(row.id)
                  ? "\u6765\u6e90\u5f85\u590d\u6838"
                  : row.confirmed
                    ? "\u5df2\u786e\u8ba4"
                    : "\u5f85\u786e\u8ba4"}
              </TableCell>
              <TableCell>
                <Button
                  variant="secondary"
                  onClick={() => setSelectedId(row.id)}
                >
                  {"\u67e5\u770b"}
                </Button>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <div className="jadera-writing-inline">
        <Button
          variant="secondary"
          disabled={!page}
          onClick={() => setPage(page - 1)}
        >
          {"\u4e0a\u4e00\u9875"}
        </Button>
        <span>
          {page + 1}/{Math.max(1, Math.ceil(rows.length / 40))}
        </span>
        <Button
          variant="secondary"
          disabled={(page + 1) * 40 >= rows.length}
          onClick={() => setPage(page + 1)}
        >
          {"\u4e0b\u4e00\u9875"}
        </Button>
      </div>
      <Drawer
        open={!!selected}
        onClose={() => setSelectedId("")}
        width="lg"
        title={"\u9700\u6c42\u8be6\u60c5"}
        closeLabel={t.close}
        footer={
          <Button
            size="xl"
            disabled={session.snapshot.busy || !selected}
            onClick={() => session.action("confirm", selected.id)}
          >
            {"\u786e\u8ba4\u6b64\u9879"}
          </Button>
        }
      >
        {selected ? (
          <>
            <Field label={"\u5206\u7c7b"}>
              <NativeSelect
                value={selected.category}
                onChange={(e) => edit("category", e.target.value)}
              >
                <option value="technical">{"\u6280\u672f"}</option>
                <option value="commercial">{"\u5546\u52a1"}</option>
              </NativeSelect>
            </Field>
            {[
              ["text", "\u9700\u6c42\u5185\u5bb9"],
              ["quote", "\u4f9d\u636e\u539f\u6587"],
              ["location", "\u4f9d\u636e\u4f4d\u7f6e"],
            ].map(([key, label]) => (
              <Field key={key} label={label}>
                <Textarea
                  maxLength={4000}
                  value={selected[key]}
                  onChange={(e) => edit(key, e.target.value)}
                />
              </Field>
            ))}
            {matrix.sourceProblems.has(selected.id) ? (
              <p role="alert">{matrix.sourceProblems.get(selected.id)}</p>
            ) : null}
            {selected.evidence ? (
              <>
                <Field label={"\u4eba\u5de5\u590d\u6838\u8bf4\u660e"}>
                  <Textarea
                    maxLength={1600}
                    value={reviewNote}
                    onChange={(e) => setReviewNote(e.target.value)}
                  />
                </Field>
                <Button
                  size="xl"
                  variant="secondary"
                  disabled={
                    session.snapshot.busy || reviewNote.trim().length < 4
                  }
                  onClick={() =>
                    session.action("manual-review", selected.id, reviewNote)
                  }
                >
                  {"\u4fdd\u5b58\u6765\u6e90\u590d\u6838"}
                </Button>
              </>
            ) : null}
          </>
        ) : null}
      </Drawer>
    </>
  );
}
function Planning({ session, model }) {
  const { plan, matrix, candidate, request } = model;
  const [selected, setSelected] = useState("");
  const chapter = plan.value.outline.find((row) => row.id === selected);
  let preview = [],
    previewError = "";
  try {
    preview = candidate.preview(plan, matrix) || [];
  } catch (error) {
    previewError = error.message;
  }
  return (
    <>
      <Block
        action={
          <Button
            size="xl"
            variant="secondary"
            onClick={() => session.runtime.configure()}
          >
            {"\u7f16\u8f91\u7248\u672c\u914d\u7f6e"}
          </Button>
        }
      >
        <p>
          {plan.value.pages +
            " \u9875 \u00b7 " +
            plan.value.volume +
            " \u00b7 " +
            plan.value.quality}
        </p>
        {plan.value.brief ? <p>{plan.value.brief}</p> : null}
      </Block>
      <Job job={request.job} onReview={session.runtime.review} />
      <JobControls
        job={request.job}
        busy={session.snapshot.busy}
        onControl={(kind) => session.action("control", kind)}
      />
      <div className="jadera-writing-two-columns">
        <Block
          title={"\u5f53\u524d\u76ee\u5f55"}
          action={
            <Button
              size="xl"
              variant="secondary"
              onClick={() => {
                plan.add();
                session.changed();
              }}
            >
              {"\u6dfb\u52a0\u7ae0\u8282"}
            </Button>
          }
        >
          <ol className="jadera-writing-outline">
            {plan.value.outline.map((row, i) => (
              <li key={row.id}>
                <Button variant="ghost" onClick={() => setSelected(row.id)}>
                  {i + 1 + ". " + row.title}
                </Button>
                <div className="jadera-writing-inline">
                  <span>
                    {row.requirementIds.length + " \u9879\u9700\u6c42"}
                  </span>
                  <Button
                    variant="ghost"
                    disabled={!i}
                    onClick={() => {
                      plan.move(row.id, -1);
                      session.changed();
                    }}
                  >
                    {"\u4e0a\u79fb"}
                  </Button>
                  <Button
                    variant="ghost"
                    disabled={i === plan.value.outline.length - 1}
                    onClick={() => {
                      plan.move(row.id, 1);
                      session.changed();
                    }}
                  >
                    {"\u4e0b\u79fb"}
                  </Button>
                </div>
              </li>
            ))}
          </ol>
        </Block>
        <Block title={"\u5019\u9009\u76ee\u5f55"}>
          {previewError ? (
            <p role="alert">{previewError}</p>
          ) : preview.length ? (
            <ol>
              {preview.map((row) => (
                <li key={row.id}>{row.title}</li>
              ))}
            </ol>
          ) : (
            <EmptyState
              icon="tree-structure"
              title={"\u6682\u65e0\u5019\u9009\u76ee\u5f55"}
            />
          )}
        </Block>
      </div>
      <Drawer
        open={!!chapter}
        onClose={() => setSelected("")}
        width="lg"
        title={"\u7ae0\u8282\u914d\u7f6e"}
        closeLabel={t.close}
      >
        {chapter ? (
          <>
            <Field label={"\u7ae0\u8282\u540d\u79f0"}>
              <Input
                value={chapter.title}
                maxLength={100}
                onChange={(e) => {
                  chapter.title = e.target.value;
                  plan.value.approved = false;
                  session.changed();
                }}
              />
            </Field>
            <Field label={"\u7ae0\u8282\u76ee\u7684"}>
              <Textarea
                value={chapter.purpose || ""}
                maxLength={1000}
                onChange={(e) => {
                  chapter.purpose = e.target.value;
                  plan.value.approved = false;
                  session.changed();
                }}
              />
            </Field>
            <Field label={"\u54cd\u5e94\u9700\u6c42"}>
              {matrix.rows.map((row) => (
                <Label key={row.id} className="jadera-writing-check">
                  <Checkbox
                    checked={chapter.requirementIds.includes(row.id)}
                    onCheckedChange={(checked) => {
                      try {
                        plan.assign(chapter.id, row.id, checked === true);
                        session.changed();
                      } catch (error) {
                        session.emit({ error: error.message });
                      }
                    }}
                  />
                  {row.text}
                </Label>
              ))}
            </Field>
            <Button
              variant="secondary"
              onClick={() => {
                plan.remove(chapter.id);
                session.changed();
                setSelected("");
              }}
            >
              {"\u5220\u9664\u7ae0\u8282"}
            </Button>
          </>
        ) : null}
      </Drawer>
    </>
  );
}
function ChapterEditor({ value, onChange }) {
  const [failed, setFailed] = useState("");
  const element = useRef(null),
    instance = useRef(null),
    change = useRef(onChange);
  change.current = onChange;
  useEffect(() => {
    let disposed = false;
    void import("@bidproposal/workbench/editor")
      .then(({ createChapterEditor }) => {
        if (!disposed)
          instance.current = createChapterEditor(
            element.current,
            value,
            (text) => change.current(text),
          );
      })
      .catch((error) => {
        if (!disposed) setFailed(error.message);
      });
    return () => {
      disposed = true;
      instance.current?.destroy();
      instance.current = null;
    };
  }, []);
  return (
    <>
      {failed ? (
        <>
          <p role="alert">{failed}</p>
          <Textarea
            aria-label={"\u7ae0\u8282\u6b63\u6587"}
            value={value}
            onChange={(event) => onChange(event.target.value)}
          />
        </>
      ) : null}
      <div role="toolbar" className="jadera-writing-inline">
        {[
          ["undo", "\u64a4\u9500"],
          ["redo", "\u91cd\u505a"],
          ["h2", "\u6807\u9898"],
          ["paragraph", "\u6b63\u6587"],
          ["bold", "\u7c97\u4f53"],
          ["italic", "\u659c\u4f53"],
          ["bullet", "\u5217\u8868"],
          ["ordered", "\u7f16\u53f7"],
          ["table", "\u8868\u683c"],
          ["row", "\u6dfb\u52a0\u884c"],
          ["column", "\u6dfb\u52a0\u5217"],
        ].map(([key, label]) => (
          <Button
            key={key}
            variant="secondary"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => instance.current?.command(key)}
          >
            {label}
          </Button>
        ))}
      </div>
      <div ref={element} />
    </>
  );
}
function Chapters({ session, model }) {
  const { writer, sourceError } = model;
  const [selected, setSelected] = useState(session.selection.chapter || ""),
    [detail, setDetail] = useState(false),
    [history, setHistory] = useState(null),
    [evidence, setEvidence] = useState(null);
  const rows = writer.value?.items || writer.plan?.value.outline || [],
    currentId = rows.some((row) => row.id === selected)
      ? selected
      : rows[0]?.id,
    item = writer.value?.items.find((row) => row.id === currentId),
    chapter = writer.draft?.chapters.find((row) => row.id === currentId),
    edit = session.edit?.chapterId === currentId ? session.edit : null,
    instruction =
      session.noteEdit && session.noteEdit.chapterId === currentId
        ? session.noteEdit.text
        : session.instructions?.[currentId] || "";
  const setInstruction = (text) => {
    session.noteEdit = { chapterId: currentId, text };
    session.changed();
  };
  const choose = (id) => {
    if (session.snapshot.dirty) {
      session.emit({
        notice:
          "\u8bf7\u5148\u4fdd\u5b58\u6216\u53d6\u6d88\u6b63\u6587\u4fee\u6539",
      });
      return;
    }
    setSelected(id);
    session.selection.chapter = id;
    session.emit();
    setHistory(null);
    setEvidence(null);
  };
  return (
    <>
      {sourceError ? <p role="status">{sourceError}</p> : null}
      <div className="jadera-writing-editor-layout">
        <nav
          aria-label={"\u7ae0\u8282\u76ee\u5f55"}
          className="jadera-writing-chapters"
        >
          {rows.map((row, i) => (
            <Button
              key={row.id}
              variant={row.id === currentId ? "secondary" : "ghost"}
              onClick={() => choose(row.id)}
              aria-current={row.id === currentId ? "true" : undefined}
            >
              <span>{i + 1 + ". " + row.title}</span>
              <small>{stateLabel[row.state] || ""}</small>
            </Button>
          ))}
        </nav>
        <article className="jadera-writing-manuscript" data-chapter={currentId}>
          <div className="jadera-writing-inline">
            <h2>{chapter?.title || "\u7ae0\u8282\u6b63\u6587"}</h2>
            {!edit ? (
              <>
                <Button
                  size="xl"
                  variant="secondary"
                  disabled={
                    !chapter ||
                    (!item && !session.manuscript) ||
                    session.snapshot.busy
                  }
                  onClick={() => {
                    session.edit = {
                      chapterId: currentId,
                      base: chapter.body,
                      text: chapter.body,
                    };
                    session.changed();
                  }}
                >
                  {"\u7f16\u8f91\u6b63\u6587"}
                </Button>
                <Button
                  size="xl"
                  variant="secondary"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    const quote = window.getSelection()?.toString();
                    if (!quote?.trim()) {
                      session.emit({
                        notice:
                          "\u8bf7\u5148\u9009\u4e2d\u6b63\u6587\u6587\u5b57",
                      });
                      return;
                    }
                    setInstruction(
                      "\u8bf7\u4fee\u6539\uff1a\n" + quote.slice(0, 3000),
                    );
                    setDetail(true);
                  }}
                >
                  {"\u9009\u4e2d\u5185\u5bb9\u4ea4\u7ed9 AI"}
                </Button>
              </>
            ) : (
              <>
                <Button
                  size="xl"
                  onClick={async () => {
                    await session.action(
                      "save-text",
                      currentId,
                      edit.base,
                      edit.text,
                    );
                    if (!session.snapshot.dirty) {
                      session.edit = null;
                      session.emit();
                    }
                  }}
                >
                  {t.save}
                </Button>
                <Button
                  size="xl"
                  variant="secondary"
                  onClick={() => {
                    void session.action("discard");
                  }}
                >
                  {t.cancel}
                </Button>
              </>
            )}
          </div>
          {edit ? (
            <ChapterEditor
              key={currentId}
              value={edit.text}
              onChange={(text) => {
                edit.text = text;
                session.changed();
              }}
            />
          ) : chapter ? (
            <>
              {history ? (
                <div className="jadera-writing-inline">
                  <Badge variant="secondary">
                    {"\u5386\u53f2\u6b63\u6587"}
                  </Badge>
                  <Button
                    variant="secondary"
                    disabled={session.snapshot.busy}
                    onClick={() =>
                      session.manuscriptCommand("restore-chapter", {
                        chapterId: currentId,
                        historyId: history.id,
                        baseBody: chapter.body,
                      })
                    }
                  >
                    {"\u6062\u590d\u6b64\u7a3f"}
                  </Button>
                </div>
              ) : null}
              <MarkdownViewer text={history?.body ?? chapter.body} />
            </>
          ) : (
            <EmptyState
              icon="edit"
              title={"\u5c1a\u65e0\u5df2\u4fdd\u5b58\u6b63\u6587"}
            />
          )}
          {item?.checkpoints?.map((section) => (
            <Block key={section.taskId} title={section.title}>
              <Badge variant="secondary">
                {"\u5f85\u786e\u8ba4\u5206\u8282"}
              </Badge>
              <MarkdownViewer text={section.candidate.markdown} />
              <Button
                variant="secondary"
                onClick={() =>
                  window.dispatchEvent(new Event("jadera:open-assistant"))
                }
              >
                {"\u5728\u5c0f\u745c\u4e2d\u786e\u8ba4"}
              </Button>
            </Block>
          ))}
          {item?.candidate ? (
            <Block title={"\u5019\u9009\u7a3f"}>
              <MarkdownViewer text={item.candidate.markdown} />
              <div className="jadera-writing-inline">
                <Button
                  size="xl"
                  disabled={!!sourceError}
                  onClick={() =>
                    session.manuscript
                      ? window.dispatchEvent(new Event("jadera:open-assistant"))
                      : session.action("accept", currentId)
                  }
                >
                  {session.manuscript
                    ? "\u5728\u5c0f\u745c\u4e2d\u786e\u8ba4"
                    : "\u786e\u8ba4\u91c7\u7eb3"}
                </Button>
                <Button
                  size="xl"
                  variant="secondary"
                  onClick={() => session.action("discard-candidate", currentId)}
                >
                  {"\u4fdd\u7559\u539f\u7a3f"}
                </Button>
              </div>
            </Block>
          ) : null}
          <div className="jadera-writing-inline">
            <Button
              size="xl"
              variant="secondary"
              onClick={() => setDetail(true)}
            >
              {"\u672c\u7ae0\u4efb\u52a1\u4e0e\u4f9d\u636e"}
            </Button>
            <NativeSelect
              aria-label={"\u6b63\u6587\u5386\u53f2"}
              value={history?.id || ""}
              onChange={async (e) => {
                if (!e.target.value) {
                  setHistory(null);
                  return;
                }
                const doc = await session.optional(e.target.value);
                if (doc)
                  setHistory({
                    ...JSON.parse(doc.markdown),
                    id: e.target.value,
                  });
              }}
            >
              <option value="">{"\u5f53\u524d\u6b63\u6587"}</option>
              {item?.history?.map((id, i) => (
                <option key={id} value={id}>
                  {"\u5386\u53f2 " + (i + 1)}
                </option>
              ))}
            </NativeSelect>
          </div>
        </article>
      </div>
      <Drawer
        open={detail}
        onClose={() => setDetail(false)}
        width="lg"
        title={"\u672c\u7ae0\u4efb\u52a1"}
        closeLabel={t.close}
        footer={
          <div className="jadera-writing-inline">
            <Button
              size="xl"
              variant="secondary"
              disabled={session.snapshot.busy || !session.noteEdit}
              onClick={() =>
                session.action("save-instruction", currentId, instruction)
              }
            >
              {t.save}
            </Button>
            {session.noteEdit ? (
              <Button
                size="xl"
                variant="secondary"
                disabled={session.snapshot.busy}
                onClick={() => session.action("discard")}
              >
                {t.cancel}
              </Button>
            ) : null}
            <Button
              size="xl"
              disabled={!!sourceError || session.snapshot.busy || !currentId}
              onClick={() => session.action("rewrite", currentId, instruction)}
            >
              {"\u6309\u8981\u6c42\u91cd\u5199"}
            </Button>
            <Button
              size="xl"
              variant="secondary"
              disabled={!!sourceError || session.snapshot.busy || !currentId}
              onClick={() =>
                session.action("rewrite-evidence", currentId, instruction)
              }
            >
              {"\u6309\u6700\u65b0\u4f9d\u636e\u91cd\u5199"}
            </Button>
          </div>
        }
      >
        <Field label={"\u4fee\u8ba2\u8981\u6c42"}>
          <Textarea
            maxLength={4000}
            value={instruction}
            onChange={(e) => setInstruction(e.target.value)}
          />
        </Field>
        {item?.error ? <p role="alert">{item.error}</p> : null}
        {item?.reviewTaskId ? (
          <Button
            size="xl"
            onClick={() => session.runtime.review(item.reviewTaskId)}
          >
            {"\u5904\u7406\u5019\u9009\u786e\u8ba4"}
          </Button>
        ) : null}
        {item?.state === "error" ? (
          <Button size="xl" onClick={() => session.action("retry", currentId)}>
            {"\u91cd\u8bd5\u672c\u7ae0"}
          </Button>
        ) : null}
        {item?.materialGaps?.map((gap, i) => (
          <p key={i}>{typeof gap === "string" ? gap : JSON.stringify(gap)}</p>
        ))}
        <Button
          size="xl"
          variant="secondary"
          disabled={!currentId}
          onClick={async () => {
            try {
              setEvidence(await writer.evidenceSnapshot(currentId));
            } catch (error) {
              session.emit({ error: error.message });
            }
          }}
        >
          {"\u67e5\u770b\u5df2\u4fdd\u5b58\u4f9d\u636e"}
        </Button>
        {evidence ? <pre>{JSON.stringify(evidence, null, 2)}</pre> : null}
      </Drawer>
    </>
  );
}
function Review({ session, model }) {
  const { review } = model;
  const [selected, setSelected] = useState(session.selection.finding || ""),
    [note, setNote] = useState(""),
    [severity, setSeverity] = useState("all");
  const finding = review.findings.find((row) => row.id === selected);
  return (
    <>
      <div className="jadera-writing-inline">
        <Badge variant="secondary">
          {review.stale
            ? "\u5386\u53f2\u62a5\u544a"
            : review.readiness.passed
              ? "\u5f53\u524d\u590d\u6838\u901a\u8fc7"
              : review.readiness.ready
                ? "\u62a5\u544a\u5df2\u751f\u6210\uff0c\u95ee\u9898\u5f85\u5904\u7406"
                : "\u5ba1\u6838\u672a\u5b8c\u6210"}
        </Badge>
        <NativeSelect
          aria-label={"\u95ee\u9898\u7b49\u7ea7"}
          value={severity}
          onChange={(e) => setSeverity(e.target.value)}
        >
          <option value="all">{"\u5168\u90e8\u95ee\u9898"}</option>
          <option value="blocker">{"\u5173\u952e\u95ee\u9898"}</option>
          <option value="warning">{"\u5efa\u8bae\u4fee\u6b63"}</option>
          <option value="info">{"\u63d0\u793a"}</option>
        </NativeSelect>
      </div>
      <Job job={review.request.job} onReview={session.runtime.review} />
      <JobControls
        job={review.request.job}
        busy={session.snapshot.busy}
        onControl={(kind) => session.action("control", kind)}
      />
      <Block>
        {review.reports.length ? (
          review.reports.map((report) => (
            <section key={report.chapterId}>
              <h3>{report.title}</h3>
              <p>{report.error || report.summary}</p>
              <div className="jadera-writing-list">
                {report.findings
                  .filter(
                    (row) => severity === "all" || row.severity === severity,
                  )
                  .sort(
                    (a, b) =>
                      ({ blocker: 0, warning: 1, info: 2 })[a.severity] -
                      { blocker: 0, warning: 1, info: 2 }[b.severity],
                  )
                  .map((row) => (
                    <Button
                      key={row.id}
                      variant="ghost"
                      className="jadera-writing-list-item"
                      onClick={() => {
                        setSelected(row.id);
                        session.selection.finding = row.id;
                        session.selection.chapter = row.chapterId;
                        setNote(review.decisions[row.id]?.note || "");
                      }}
                    >
                      <span>{row.title}</span>
                      <Badge variant="secondary">
                        {review.decisions[row.id]?.state === "dismissed"
                          ? "\u5df2\u8bb0\u5f55"
                          : row.severity === "blocker"
                            ? "\u5173\u952e\u95ee\u9898"
                            : "\u5f85\u5904\u7406"}
                      </Badge>
                    </Button>
                  ))}
              </div>
            </section>
          ))
        ) : (
          <EmptyState
            icon="clipboard"
            title={"\u5c1a\u65e0\u5ba1\u6838\u62a5\u544a"}
          />
        )}
      </Block>
      <Drawer
        open={!!finding}
        onClose={() => setSelected("")}
        width="lg"
        title={finding?.title || "\u5ba1\u6838\u95ee\u9898"}
        closeLabel={t.close}
        footer={
          finding ? (
            <div className="jadera-writing-inline">
              <Button
                size="xl"
                disabled={review.stale || session.snapshot.busy}
                onClick={async () => {
                  session.selection.finding = finding.id;
                  session.selection.chapter = finding.chapterId;
                  await session.action(
                    "rewrite",
                    finding.chapterId,
                    finding.id,
                  );
                  window.dispatchEvent(new Event("jadera:open-assistant"));
                }}
              >
                {"\u751f\u6210\u672c\u7ae0\u4fee\u8ba2"}
              </Button>
              <Button
                size="xl"
                variant="secondary"
                disabled={review.stale || session.snapshot.busy}
                onClick={() =>
                  session.action("decide", finding.id, {
                    state: "dismissed",
                    note,
                  })
                }
              >
                {"\u8bb0\u5f55\u5904\u7406\u8bf4\u660e"}
              </Button>
              <Button
                size="xl"
                variant="secondary"
                disabled={review.stale || session.snapshot.busy}
                onClick={() =>
                  session.action("decide", finding.id, { state: "open", note })
                }
              >
                {"\u91cd\u65b0\u6253\u5f00"}
              </Button>
            </div>
          ) : undefined
        }
      >
        {finding ? (
          <>
            <p>{finding.detail}</p>
            <blockquote>{finding.quote}</blockquote>
            <p>{"\u9700\u6c42\u5173\u8054 " + finding.requirementIds.length}</p>
            <Button
              variant="secondary"
              onClick={() => {
                session.selection.chapter = finding.chapterId;
                window.dispatchEvent(
                  new Event("jadera:before-navigate", { cancelable: true }),
                ) && session.runtime.navigate?.("chapters");
              }}
            >
              {"\u5b9a\u4f4d\u7ae0\u8282"}
            </Button>
            <p>{finding.suggestion}</p>
            <Field label={"\u5904\u7406\u8bf4\u660e"}>
              <Textarea
                maxLength={1600}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </Field>
            {review.decisions[finding.id]?.history?.map((entry, i) => (
              <p key={i}>{entry.at + " \u00b7 " + entry.note}</p>
            ))}
          </>
        ) : null}
      </Drawer>
    </>
  );
}
function Delivery({ session, model }) {
  const { delivery } = model;
  const [url, setUrl] = useState(""),
    [failed, setFailed] = useState("");
  const job = delivery.job;
  useEffect(() => {
    let active = true,
      objectUrl;
    setUrl("");
    setFailed("");
    if (!job?.formats.includes("pdf")) return;
    void delivery
      .file("pdf")
      .then((file) => {
        if (active) {
          objectUrl = URL.createObjectURL(
            new Blob([file.bytes], { type: "application/pdf" }),
          );
          setUrl(objectUrl);
        }
      })
      .catch((error) => {
        if (active) setFailed(error.message);
      });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [delivery, job?.id]);
  const download = async (format) => {
    try {
      const reply = await session.runtime.request(
        "POST",
        "/renders/" + job.id + "/downloads/" + format,
      );
      if (!reply.ok)
        throw Error(reply.error?.message || "Download unavailable");
      const ticket = reply.body;
      const link = document.createElement("a");
      link.href = session.runtime.downloadUrl(ticket.path);
      link.download = ticket.filename;
      link.rel = "noreferrer";
      document.body.append(link);
      link.click();
      link.remove();
    } catch (error) {
      session.emit({ error: error.message });
    }
  };
  const warnings = delivery.manifest?.warnings || delivery.warnings;
  const checkLabels = {
    configuration: "\u6210\u679c\u914d\u7f6e",
    requirements: "\u9700\u6c42\u786e\u8ba4",
    outline: "\u76ee\u5f55\u786e\u8ba4",
    chapters: "\u7ae0\u8282\u6b63\u6587",
    candidates: "\u4efb\u52a1\u4e0e\u5019\u9009",
    materials: "\u4f01\u4e1a\u8d44\u6599",
    review: "\u5f53\u524d\u5ba1\u6838",
    layout: "\u5f53\u524d\u6392\u7248",
  };
  return (
    <>
      <Block
        action={
          <Button
            size="xl"
            variant="secondary"
            onClick={() => session.runtime.configure()}
          >
            {"\u7f16\u8f91\u6210\u679c\u914d\u7f6e"}
          </Button>
        }
      >
        <div className="jadera-writing-fields">
          <span>{delivery.settings.title}</span>
          <span>{delivery.settings.fields.projectName}</span>
          <span>{delivery.settings.template?.name || "\u6807\u51c6 A4"}</span>
        </div>
      </Block>
      <div className="jadera-writing-inline">
        <Field label={"\u6210\u679c\u5feb\u7167"}>
          <NativeSelect
            value={delivery.selected || ""}
            onChange={(e) => session.action("select", e.target.value)}
          >
            <option value="">{"\u5c1a\u65e0\u6210\u679c"}</option>
            {delivery.jobs.map((j, i) => (
              <option key={j.id} value={j.id}>
                {"V" +
                  (delivery.jobs.length - i) +
                  " \u00b7 " +
                  (stateLabel[j.state] || j.state) +
                  " \u00b7 " +
                  new Date(j.createdAt).toLocaleString("zh-CN")}
              </option>
            ))}
          </NativeSelect>
        </Field>
        {["docx", "pdf", "md"].map((format) => (
          <Button
            key={format}
            size="xl"
            variant="secondary"
            disabled={!job?.formats.includes(format)}
            onClick={() => download(format)}
          >
            {format === "md" ? "Markdown" : format.toUpperCase()}
          </Button>
        ))}
      </div>
      <Block title={"\u4ea4\u4ed8\u524d\u68c0\u67e5"}>
        {session.deliveryReadiness ? (
          <>
            <Badge variant="secondary">
              {session.deliveryReadiness.confirmationCurrent
                ? "\u5df2\u786e\u8ba4\u4ea4\u4ed8"
                : session.deliveryReadiness.ready
                  ? "\u68c0\u67e5\u901a\u8fc7\uff0c\u5f85\u786e\u8ba4\u4ea4\u4ed8"
                  : "\u8349\u7a3f"}
            </Badge>
            <div className="jadera-delivery-checks">
              {session.deliveryReadiness.checks.map((check) => (
                <Button
                  key={check.id}
                  variant="ghost"
                  onClick={() => session.runtime.navigate?.(check.stage)}
                >
                  <span>{checkLabels[check.id]}</span>
                  <Badge variant="secondary">
                    {check.ok ? "\u5df2\u5c31\u7eea" : "\u5f85\u5904\u7406"}
                  </Badge>
                </Button>
              ))}
            </div>
            {session.deliveryReadiness.confirmation ? (
              <p>
                {(session.deliveryReadiness.confirmationCurrent
                  ? "\u786e\u8ba4\u4e8e "
                  : "\u5386\u53f2\u786e\u8ba4 ") +
                  new Date(
                    session.deliveryReadiness.confirmation.at,
                  ).toLocaleString("zh-CN") +
                  " \u00b7 " +
                  session.deliveryReadiness.confirmation.note}
              </p>
            ) : null}
          </>
        ) : null}
        {warnings.map((warning, i) => (
          <p key={i}>{warning}</p>
        ))}
        {delivery.stale || delivery.settingsChanged ? (
          <p>
            {
              "\u5f53\u524d\u4e3a\u5386\u53f2\u5feb\u7167\uff0c\u8bf7\u751f\u6210\u65b0\u7248\u6210\u679c"
            }
          </p>
        ) : null}
        {!session.deliveryReadiness?.confirmationCurrent ? (
          <p>
            {
              "\u6210\u679c\u4e3a\u5f85\u6838\u9a8c\u8349\u7a3f\uff1b\u5bfc\u51fa\u4e0d\u4ee3\u8868\u5ba1\u6838\u95ee\u9898\u5df2\u89e3\u51b3\u3002"
            }
          </p>
        ) : null}
      </Block>
      <div className="jadera-writing-pdf">
        <DocumentPage
          allowFocus={false}
          embedded
          title={job?.title || delivery.settings.title || "PDF"}
        >
          {({ renderHeader, toolbarTarget }) => (
            <>
              {renderHeader({
                mode: <span>{"\u6210\u679c\u9884\u89c8"}</span>,
              })}
              <section className="jadera-document-stage">
                {url && !failed ? (
                  <PdfViewer
                    src={url}
                    toolbarTarget={toolbarTarget}
                    onFailure={setFailed}
                  />
                ) : (
                  <div
                    className="jadera-document-status"
                    role={failed ? "alert" : "status"}
                  >
                    <EmptyState
                      icon="file-text"
                      title={
                        failed ||
                        "\u6392\u7248\u5b8c\u6210\u540e\u663e\u793a PDF"
                      }
                    />
                  </div>
                )}
              </section>
            </>
          )}
        </DocumentPage>
      </div>
    </>
  );
}
function Evidence({ session, open, onClose }) {
  const [note, setNote] = useState(""),
    evidence = session.models.evidence;
  useEffect(() => {
    if (open) void session.perform(() => session.loadEvidence());
  }, [open, session]);
  return (
    <Drawer
      open={open}
      onClose={onClose}
      width="lg"
      title={"\u4f01\u4e1a\u8d44\u6599\u4e0e\u4f9d\u636e"}
      closeLabel={t.close}
    >
      {evidence ? (
        <>
          <div className="jadera-writing-inline">
            <Button
              size="xl"
              disabled={session.snapshot.busy}
              onClick={() => session.evidenceAction("extract")}
            >
              {"\u63d0\u53d6\u8d44\u6599"}
            </Button>
            <Button
              size="xl"
              disabled={session.snapshot.busy}
              onClick={() => session.evidenceAction("match")}
            >
              {"\u5339\u914d\u9700\u6c42"}
            </Button>
            <Button
              size="xl"
              variant="secondary"
              onClick={() => session.perform(() => session.loadEvidence())}
            >
              {t.refresh}
            </Button>
          </div>
          <Job job={evidence.extract.job} onReview={session.runtime.review} />
          <JobControls
            job={evidence.extract.job}
            busy={session.snapshot.busy}
            onControl={(kind) =>
              session.evidenceAction("control", "extract", kind)
            }
          />
          <Job job={evidence.match.job} onReview={session.runtime.review} />
          <JobControls
            job={evidence.match.job}
            busy={session.snapshot.busy}
            onControl={(kind) =>
              session.evidenceAction("control", "match", kind)
            }
          />
          <Textarea
            aria-label={"\u4f9d\u636e\u5904\u7406\u8bf4\u660e"}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          {evidence.errors.map((error, i) => (
            <p role="alert" key={i}>
              {error.message}
            </p>
          ))}
          {evidence.facts.map((fact) => (
            <Block
              key={fact.id}
              title={fact.subject + " \u00b7 " + fact.attribute}
            >
              <p>{fact.effectiveValue || fact.value}</p>
              <blockquote>{fact.quote}</blockquote>
              {fact.flags.map((flag) => (
                <Badge key={flag} variant="secondary">
                  {flag}
                </Badge>
              ))}
              <div className="jadera-writing-inline">
                <Button
                  size="xl"
                  onClick={() =>
                    session.evidenceAction("decide", [fact.id], {
                      action: "adopt",
                      note,
                    })
                  }
                >
                  {"\u91c7\u7eb3"}
                </Button>
                <Button
                  size="xl"
                  variant="secondary"
                  onClick={() =>
                    session.evidenceAction("decide", [fact.id], {
                      action: "exclude",
                      note,
                    })
                  }
                >
                  {"\u6392\u9664"}
                </Button>
              </div>
            </Block>
          ))}
        </>
      ) : (
        <p role="status">{"\u6b63\u5728\u8bfb\u53d6\u4f9d\u636e\u2026"}</p>
      )}
    </Drawer>
  );
}
function controlsFor(stage, session) {
  const dirty = session.snapshot.dirty,
    busy = session.snapshot.busy,
    m = session.models[stage];
  const actions = [
    {
      id: "refresh",
      label: t.refresh,
      disabled: busy || dirty,
      primary: false,
    },
  ];
  const production = activeProductionAction(session);
  if (production && !dirty) {
    actions.push({ id: "production-" + production.action, label: production.label, primary: true, disabled: busy });
    return actions;
  }
  if (stage === "planning" && session.planning) {
    if (dirty) {
      actions.push(
        {
          id: "planning-save",
          label: "\u4fdd\u5b58\u76ee\u5f55",
          disabled: busy,
          primary: true,
        },
        {
          id: "planning-discard",
          label: "\u53d6\u6d88\u4fee\u6539",
          disabled: busy,
          primary: false,
        },
      );
    } else {
      const run = session.planning.run;
      actions.push({
        id: run?.state === "running" ? "planning-pause" : "planning-assistant",
        label:
          run?.state === "running"
            ? "\u6682\u505c\u89c4\u5212"
            : run?.state === "waiting"
              ? "\u67e5\u770b\u5c0f\u745c\u5efa\u8bae"
              : "\u4ea4\u7ed9\u5c0f\u745c",
        disabled: busy,
        primary: true,
      });
    }
    return actions;
  }
  if (["analysis", "requirements"].includes(stage) && session.tender) {
    const run = session.tender.run;
    const primary = tenderPrimaryAction(session.tender);
    const wholeFlow = canStartProduction(session);
    actions.push({
      id: wholeFlow ? "production-start" : "tender-" + primary.action,
      label: wholeFlow ? "\u81ea\u52a8\u7f16\u5236\u5230\u6210\u679c" : primary.label,
      primary: true,
      disabled: busy || dirty,
    });
    return actions;
  }
  if (
    session.manuscript &&
    ["chapters", "review", "export"].includes(stage) &&
    !dirty
  ) {
    actions.push({
      id: "manuscript-assistant",
      label: "\u4ea4\u7ed9\u5c0f\u745c",
      primary: true,
      disabled: busy,
    });
    return actions;
  }
  if (!m) return actions;
  const add = (id, label, disabled = false, primary = false) =>
    actions.push({ id, label, disabled: disabled || busy, primary });
  if (stage === "analysis")
    add("analyze", "\u5f00\u59cb\u667a\u80fd\u89e3\u8bfb", false, true);
  if (stage === "requirements") {
    add("confirm", "\u786e\u8ba4\u5168\u90e8", !m.matrix.rows.length, true);
    add("save", t.save, !dirty);
    if (dirty) add("discard", t.cancel);
  }
  if (stage === "planning") {
    add("generate", "\u667a\u80fd\u89c4\u5212", false, true);
    add("confirm", "\u786e\u8ba4\u76ee\u5f55", false, true);
    if (dirty) {
      add("save", t.save);
      add("discard", t.cancel);
    }
  }
  if (stage === "chapters") {
    add("start", "\u5f00\u59cb\u5206\u7ae0\u7f16\u5199", dirty, true);
    add(
      "pause",
      "\u6682\u505c\u540e\u7eed\u7ae0\u8282",
      dirty || !m.writer.value,
    );
    add("reset", "\u91cd\u5efa\u7f16\u5199\u6279\u6b21", dirty);
  }
  if (stage === "review") add("start", "\u5f00\u59cb\u5ba1\u6838", false, true);
  if (stage === "export")
    add("create", "\u5408\u7a3f\u5e76\u6392\u7248", false, true);
  return actions;
}
export function WritingStagePage({ stage }) {
  const context = useWritingWorkspace(),
    router = useRouter(),
    [evidenceOpen, setEvidenceOpen] = useState(false);
  const session = context?.session,
    snapshot = context?.snapshot;
  useEffect(() => {
    if (!session || !context.ready || snapshot.dirty) return;
    if (!snapshot.busy && session.requestedStage !== stage)
      void session.activate(stage);
  }, [stage, session, context?.ready, snapshot?.busy, snapshot?.dirty]);
  if (!context) return null;
  const { rootId, versionId, ready, failure } = context,
    model = session.models[stage];
  const blockedByDraft = snapshot.dirty && session.dirtyStage !== stage;
  const controls = ready && !blockedByDraft ? controlsFor(stage, session) : [];
  const presentation = {
    section: stage,
    status: snapshot.status,
    controls,
    saveState:
      snapshot.error && snapshot.dirty
        ? "error"
        : snapshot.busy && snapshot.dirty
          ? "saving"
          : "saved",
    unsaved: snapshot.dirty,
  };
  const action = (id) =>
    id.startsWith("production-") ? id === "production-inspect" ? window.dispatchEvent(new Event("jadera:open-assistant")) : session.productionCommand(id.slice(11)) :
    ["planning-assistant", "manuscript-assistant"].includes(id)
      ? window.dispatchEvent(new Event("jadera:open-assistant"))
      : id === "planning-save"
        ? session.planningCommand("save-outline", {
            outline: session.planningEdit.outline,
            planRevision: session.planning.planRevision,
            matrixRevision: session.planning.matrixRevision,
          })
        : id === "planning-discard"
          ? session.planningCommand("discard-outline")
          : id === "planning-pause"
            ? session.planningCommand("pause")
            : id.startsWith("tender-")
              ? session.tenderCommand(id.slice(7))
              : id === "workflow-status-refresh"
                ? session.perform(() => session.refreshStatus())
                : id === "workflow-save-retry"
                  ? session.action(
                      stage === "chapters"
                        ? session.noteEdit
                          ? "save-instruction"
                          : "save-text"
                        : "save",
                      ...(stage === "chapters" && session.noteEdit
                        ? [session.noteEdit.chapterId, session.noteEdit.text]
                        : stage === "chapters" && session.edit
                          ? [
                              session.edit.chapterId,
                              session.edit.base,
                              session.edit.text,
                            ]
                          : []),
                    )
                  : session.action(id);
  const navigate = (id) => {
    if (
      window.dispatchEvent(
        new Event("jadera:before-navigate", { cancelable: true }),
      )
    )
      router.push(writingPath(rootId, versionId, id));
  };
  const Component = {
    analysis: Analysis,
    requirements: RequirementsPanel,
    planning: Planning,
    chapters: Chapters,
    review: Review,
    export: Delivery,
  }[stage];
  return (
    <WorkflowStage
      embedded
      section={stage}
      presentation={presentation}
      onAction={action}
      onStage={navigate}
    >
      <div className="jadera-writing-stage-content" data-page-scroll>
        {ready ? <ProductionProgress/> : null}
        {failure ? (
          <div>
            <p role="alert">{failure}</p>
            <Button size="xl" variant="secondary" onClick={context.retry}>
              {"\u91cd\u8bd5\u8bfb\u53d6"}
            </Button>
          </div>
        ) : !ready || snapshot.loading ? (
          <p role="status">
            {"\u6b63\u5728\u8bfb\u53d6\u672c\u7248\u5185\u5bb9\u2026"}
          </p>
        ) : null}
        {snapshot.error ? (
          <p role="alert" className="jadera-writing-feedback">
            {snapshot.error}
          </p>
        ) : null}
        {session.historyError ? (
          <p role="status">{session.historyError}</p>
        ) : null}
        {snapshot.notice ? (
          <p role="status" className="jadera-writing-feedback">
            {snapshot.notice}
          </p>
        ) : null}
        {blockedByDraft ? (
          <Button
            size="xl"
            onClick={() =>
              router.push(writingPath(rootId, versionId, session.dirtyStage))
            }
          >
            {"\u8fd4\u56de\u672a\u4fdd\u5b58\u7684\u4fee\u6539"}
          </Button>
        ) : ready && stage === "planning" && session.planning ? (
          <PlanningPage />
        ) : ready &&
          session.tender &&
          ["analysis", "requirements"].includes(stage) ? (
          <TenderPage stage={stage} />
        ) : ready && model ? (
          <Component session={session} model={model} />
        ) : null}
        {ready ? (
          <Button
            size="xl"
            variant="secondary"
            onClick={() => setEvidenceOpen(true)}
          >
            {"\u4f01\u4e1a\u8d44\u6599\u4e0e\u4f9d\u636e"}
          </Button>
        ) : null}
        <Evidence
          session={session}
          open={evidenceOpen}
          onClose={() => setEvidenceOpen(false)}
        />
      </div>
    </WorkflowStage>
  );
}
