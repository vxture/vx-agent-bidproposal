"use client";
import React, { useState } from "react";
import { Badge, Button, Icon, Textarea } from "@vxture/design-system";
import { useWritingWorkspace } from "./provider";
import { activeProductionAction } from "./tender-progress.mjs";
const labels = {
  running: "\u6b63\u5728\u63a8\u8fdb",
  waiting: "\u5f85\u4f60\u786e\u8ba4",
  paused: "\u5df2\u6682\u505c",
  completed: "\u5df2\u5b8c\u6210",
  error: "\u9700\u5904\u7406",
  stale: "\u9700\u590d\u6838",
  cancelled: "\u5df2\u53d6\u6d88",
};
export function ManuscriptAssistant() {
  const context=useWritingWorkspace();
  return context?<ManuscriptAssistantContent session={context.session} snapshot={context.snapshot}/>:null;
}
export function ManuscriptAssistantContent({session,snapshot}) {
  const [note, setNote] = useState("");
  const data = session.manuscript,
    run = data?.run;
  if (!data) return null;
  const blocked = snapshot.busy || snapshot.dirty;
  const command = (action, input) => session.manuscriptCommand(action, input);
  const selected =
    data.writing.find((i) => i.id === session.selection.chapter) ||
    data.writing[0];
  const waiting = data.writing.flatMap((c) =>
    (c.checkpoints || []).map((s) => ({ ...s, chapter: c.title })),
  );
  const legacy = data.writing.find((c) => c.reviewTaskId);
  const stage = session.active;
  const title =
    stage === "review"
      ? "\u5ba1\u6838\u4fee\u8ba2"
      : stage === "export"
        ? "\u6210\u679c\u4ea4\u4ed8"
        : "\u6b63\u6587\u7f16\u5199";
  return (
    <section className="jadera-tender-assistant" data-manuscript-assistant>
      <div className="jadera-tender-assistant-heading">
        <Icon name="sparkle" size="sm" />
        <strong>{title}</strong>
        <Badge variant="secondary">
          {run ? labels[run.state] : "\u5f85\u5f00\u59cb"}
        </Badge>
      </div>
      <p>
        {stage === "review"
          ? "\u6211\u4f1a\u6838\u5bf9\u5f53\u524d\u6b63\u6587\u4e0e\u4f9d\u636e\uff0c\u7ec4\u7ec7\u4fee\u8ba2\u3002\u91c7\u7eb3\u540e\u91cd\u65b0\u590d\u6838\uff0c\u95ee\u9898\u4e0d\u4f1a\u56e0\u751f\u6210\u4fee\u8ba2\u800c\u81ea\u52a8\u6d88\u5931\u3002"
          : stage === "export"
            ? "\u6392\u7248\u4e0e\u4e0b\u8f7d\u4fdd\u7559\u8349\u7a3f\u72b6\u6001\u3002\u5168\u90e8\u68c0\u67e5\u901a\u8fc7\u540e\uff0c\u7531\u4f60\u786e\u8ba4\u4ea4\u4ed8\u3002"
            : "\u6211\u4f1a\u6309\u5df2\u786e\u8ba4\u7684\u76ee\u5f55\u548c\u5206\u8282\u7bc7\u5e45\u63a8\u8fdb\u7f16\u5199\uff0c\u4fdd\u7559\u4eba\u5de5\u7a3f\u548c\u5386\u53f2\u3002\u4f60\u53ef\u968f\u65f6\u79bb\u5f00\u9875\u9762\u3002"}
      </p>
      {run?.error ? <p role="alert">{run.error}</p> : null}
      {run?.pendingCommand ? (
        <div className="jadera-tender-controls">
          <Button disabled={blocked} onClick={() => command("retry-command")}>
            {"\u6062\u590d\u4e0a\u6b21\u64cd\u4f5c"}
          </Button>
          <Button
            disabled={blocked}
            variant="secondary"
            onClick={() => command("discard-command")}
          >
            {"\u4fdd\u7559\u5df2\u5b58\u5185\u5bb9"}
          </Button>
        </div>
      ) : (
        <>
          {waiting.map((s) => (
            <div key={s.taskId} className="jadera-manuscript-decision">
              <strong>{s.chapter + " / " + s.title}</strong>
              <p>{s.candidate.summary}</p>
              <p>
                {
                  "\u5019\u9009\u5df2\u653e\u5728\u6b63\u6587\u533a\uff0c\u8bf7\u67e5\u770b\u540e\u786e\u8ba4\u3002"
                }
              </p>
              <div className="jadera-tender-controls">
                <Button
                  disabled={blocked}
                  onClick={() =>
                    command("checkpoint", { taskId: s.taskId, approve: true })
                  }
                >
                  {"\u786e\u8ba4\u672c\u8282"}
                </Button>
                <Button
                  disabled={blocked}
                  variant="secondary"
                  onClick={() =>
                    command("checkpoint", { taskId: s.taskId, approve: false })
                  }
                >
                  {"\u4e0d\u91c7\u7528"}
                </Button>
              </div>
            </div>
          ))}
          {legacy ? (
            <Button
              disabled={blocked}
              onClick={() =>
                command("checkpoint", {
                  taskId: legacy.reviewTaskId,
                  approve: true,
                })
              }
            >
              {"\u786e\u8ba4\u7ae0\u8282\u5019\u9009"}
            </Button>
          ) : null}
          {selected?.candidate && !waiting.length && !legacy ? (
            <div className="jadera-tender-controls">
              <Button
                disabled={blocked}
                onClick={() => command("accept", { chapterId: selected.id })}
              >
                {"\u91c7\u7eb3\u672c\u7ae0"}
              </Button>
              <Button
                disabled={blocked}
                variant="secondary"
                onClick={() => command("reject", { chapterId: selected.id })}
              >
                {"\u4fdd\u7559\u539f\u7a3f"}
              </Button>
            </div>
          ) : null}
          {!waiting.length && !legacy && !activeProductionAction(session) ? (
            <div className="jadera-tender-controls">
              {stage !== "export" &&
              (!run ||
                ["completed", "cancelled", "stale"].includes(run.state)) ? (
                <Button
                  disabled={blocked}
                  onClick={() =>
                    command(
                      stage === "review" ? "start-review" : "start-writing",
                    )
                  }
                >
                  {stage === "review"
                    ? "\u5ba1\u6838\u5f53\u524d\u6b63\u6587"
                    : "\u5f00\u59cb\u7f16\u5199"}
                </Button>
              ) : null}
              {run?.state === "running" && run.phase !== "delivery" ? (
                <Button
                  variant="secondary"
                  disabled={blocked}
                  onClick={() => command("pause")}
                >
                  {"\u6682\u505c"}
                </Button>
              ) : null}
              {run?.state === "paused" && run.phase !== "delivery" ? (
                <Button disabled={blocked} onClick={() => command("resume")}>
                  {"\u7ee7\u7eed"}
                </Button>
              ) : null}
              {run?.state === "error" && run.phase !== "delivery" ? (
                <Button
                  disabled={blocked}
                  onClick={() =>
                    command("retry", {
                      chapterId: data.writing.find((c) => c.state === "error")
                        ?.id,
                    })
                  }
                >
                  {"\u91cd\u8bd5\u5931\u8d25\u4efb\u52a1"}
                </Button>
              ) : null}
              {stage === "chapters" &&
              selected &&
              !["running", "waiting"].includes(run?.state) ? (
                <Button
                  variant="secondary"
                  disabled={blocked}
                  onClick={() =>
                    command("update-chapters", { chapterIds: [selected.id] })
                  }
                >
                  {"\u53ea\u66f4\u65b0\u9009\u4e2d\u7ae0\u8282"}
                </Button>
              ) : null}
              {stage === "export" ? (
                <Button
                  disabled={blocked || run?.state === "running"}
                  onClick={() => command("render")}
                >
                  {"\u5408\u7a3f\u5e76\u6392\u7248"}
                </Button>
              ) : null}
            </div>
          ) : null}
          {selected?.sectionTotal ? (
            <p role="status">
              {"\u5206\u8282\u5df2\u5b8c\u6210 " +
                (selected.sectionDone || 0) +
                " / " +
                selected.sectionTotal}
            </p>
          ) : null}
          {selected?.materialGaps.map((gap, i) => (
            <p key={i}>{gap}</p>
          ))}
          {stage === "export" &&
          session.deliveryReadiness?.ready &&
          !session.deliveryReadiness.confirmationCurrent ? (
            <div className="jadera-manuscript-decision">
              <Textarea
                aria-label={"\u4ea4\u4ed8\u786e\u8ba4\u8bf4\u660e"}
                maxLength={1600}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={
                  "\u8bb0\u5f55\u672c\u6b21\u4ea4\u4ed8\u7684\u786e\u8ba4\u8bf4\u660e"
                }
              />
              <Button
                disabled={blocked || !note.trim()}
                onClick={() =>
                  command("confirm-delivery", {
                    renderId: session.models.export.delivery.selected,
                    note,
                  })
                }
              >
                {"\u786e\u8ba4\u4ea4\u4ed8\u6b64\u5feb\u7167"}
              </Button>
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}
