/** Add missing installed tasks through the runtime's compatible, settled-only upgrade. */
import { compareProductVersions, type RuyinContract } from "@vxture/ruyin-contract-schema";
import type { ProjectRuntime } from "@vxture/ruyin-core";
import type { BackgroundJobs } from "@vxture/ruyin-node-runtime";
import { WorkbenchError } from "./identity";

const blocked = () => new WorkbenchError(409, "PROJECT_CONTRACT_BUSY",
  "\u65e7\u4efb\u52a1\u5c1a\u672a\u5b8c\u5168\u7ed3\u675f\uff0c\u6682\u4e0d\u80fd\u8865\u5165\u65b0\u4efb\u52a1\u5b9a\u4e49\uff1b\u5df2\u5b8c\u6210\u7ed3\u679c\u4fdd\u7559");
const incompatible = () => new WorkbenchError(409, "PROJECT_CONTRACT_INCOMPATIBLE",
  "\u9879\u76ee\u4efb\u52a1\u5b9a\u4e49\u6682\u4e0d\u80fd\u517c\u5bb9\u5347\u7ea7\uff0c\u8bf7\u8054\u7cfb\u7ba1\u7406\u5458\u6838\u5bf9\uff1b\u539f\u4ef6\u548c\u5df2\u5b8c\u6210\u7ed3\u679c\u4fdd\u7559");

function supplementTask(next: RuyinContract, installed: RuyinContract, task: RuyinContract["tasks"][number]) {
  next.tasks.push(structuredClone(task));
  for (const id of task.input_types) {
    const current = installed.context.types.find(type => type.id === id);
    const saved = next.context.types.find(type => type.id === id);
    if (!current || saved && JSON.stringify(saved) !== JSON.stringify(current)) throw incompatible();
    if (!saved) next.context.types.push(structuredClone(current));
  }
}

export async function ensureProjectTaskContract(
  runtime: ProjectRuntime, jobs: BackgroundJobs, pid: string,
  installed: RuyinContract, taskIds: string[],
) {
  const view = await runtime.openProject(pid), prior = view.contract;
  const missing = [...new Set(taskIds)].filter(id => !prior.tasks.some(task => task.id === id));
  if (!missing.length) return;
  const additions = missing.map(id => installed.tasks.find(task => task.id === id));
  if (additions.some(task => !task) || prior.product.id !== installed.product.id ||
      compareProductVersions(installed.product.version, prior.product.version) <= 0) throw incompatible();
  // A queued or failed job can still own an old request/consent even without a live task.
  if (jobs.list(pid, prior.product.id).some(job => !["completed", "cancelled"].includes(job.state))) throw blocked();
  const next = structuredClone(prior);
  for (const task of additions) supplementTask(next, installed, task!);
  next.product.version = installed.product.version;
  const result = await runtime.upgradeProject(pid, next);
  if (result.status !== "upgraded") {
    if (result.reason === "unsettled") throw blocked();
    throw incompatible();
  }
}
