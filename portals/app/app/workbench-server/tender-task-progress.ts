import type { TaskInstanceRecord } from "@vxture/ruyin-core";
import type { BackgroundJob, TaskRunner } from "@vxture/ruyin-node-runtime";
export type TaskActivity = Pick<TaskInstanceRecord, "id" | "state" | "updatedAt" | "capabilityOutputs">;

/** Read-only evidence from the existing runtime; job polling time is not activity. */
export function tenderTaskProgress(
  job: BackgroundJob | undefined,
  tasks: readonly TaskActivity[],
  runner: Pick<TaskRunner, "isRunning" | "isQueued" | "queuePosition">,
) {
  if (!job) return null;
  const index = job.steps.findIndex((step) => step.state !== "done");
  const step = job.steps[index];
  const task = tasks.find((item) => item.id === step?.taskInstanceId);
  const finished = job.steps.filter((item) => item.state === "done")
    .map((item) => tasks.find((record) => record.id === item.taskInstanceId)?.updatedAt)
    .filter((value): value is string => !!value).sort().at(-1);
  const driver = !task ? "unknown" : runner.isRunning(task.id) ? "running"
    : runner.isQueued(task.id) ? "queued" : "idle";
  const reason = task?.state === "suspended"
    ? "\u4e0a\u6e38\u670d\u52a1\u6682\u65f6\u4e0d\u53ef\u7528\uff0c\u6709\u754c\u91cd\u8bd5\u540e\u4efb\u52a1\u5df2\u6302\u8d77\uff1b\u5df2\u5b8c\u6210\u6279\u6b21\u4fdd\u7559"
    : task?.state === "waiting_human"
      ? "\u5f53\u524d\u6279\u6b21\u9700\u8981\u786e\u8ba4\uff0c\u8bf7\u67e5\u770b\u4efb\u52a1\u8bb0\u5f55"
      : ["failed", "cancelled"].includes(task?.state || "") || job.state === "error"
        ? "\u5f53\u524d\u6279\u6b21\u672a\u5b8c\u6210\uff0c\u8bf7\u67e5\u770b\u4efb\u52a1\u8bb0\u5f55\uff1b\u4e0d\u4f1a\u81ea\u52a8\u91cd\u65b0\u6267\u884c"
        : undefined;
  return {
    state: job.state,
    completed: job.steps.filter((item) => item.state === "done").length,
    total: job.steps.length,
    current: index < 0 ? null : {
      batch: index + 1,
      taskInstanceId: task?.id,
      taskState: task?.state || step?.runtimeState || "not_started",
      driver,
      queuePosition: task ? runner.queuePosition(task.id) : 0,
      updatedAt: task?.updatedAt,
      outputs: task ? Object.keys(task.capabilityOutputs).length : 0,
      reason,
    },
    lastCompletedAt: finished,
  };
}
