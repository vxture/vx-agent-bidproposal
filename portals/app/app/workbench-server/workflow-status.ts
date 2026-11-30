import { inspectWorkflow, workflowRecord } from "@bidproposal/workbench/workflow-status";
import { projectRecord } from "@bidproposal/shared/project-records";
import type { BidRuntime } from "./service";

/** Scoped read adapter: no task resumption, timestamps, configuration or writes. */
export async function currentWorkflowRecord(service: BidRuntime, pid: string) {
  const historic = projectRecord(service.documents.get(pid, "bidproposal", "bid_workflow")?.markdown);
  const store = service.storage.openHostStore(pid)!;
  const status = await inspectWorkflow({ async request(method, path) {
    if (method !== "GET") throw Error("Workflow inspection is read-only");
    const parts = path.split("/").slice(1);
    let body: unknown;
    if (parts[0] === "documents" && /^[A-Za-z0-9_-]{1,80}$/.test(parts[1] || "") && !parts[1]!.startsWith("runtime_auth_"))
      body = service.documents.get(pid, "bidproposal", parts[1]!);
    else if (path === "/files") body = { items: store.listFiles() };
    else if (path === "/renders") body = { items: service.renders.list(pid, "bidproposal") };
    else if (path === "/readings") body = { items: service.readings.list(pid, "bidproposal") };
    else if (parts[0] === "jobs" && parts.length === 2) body = service.jobs.get(pid, "bidproposal", parts[1]!);
    else if (parts[0] === "readings" && parts[2] === "units" && /^\d+$/.test(parts[3] || ""))
      body = service.readings.unit(pid, "bidproposal", parts[1]!, Number(parts[3]));
    return body === undefined ? { ok: false, status: 404 } : { ok: true, status: 200, body };
  } });
  if (!historic && !status.items.some((item) => item.valid || item.state === "active" || item.stale)) return undefined;
  return workflowRecord(status, historic);
}
