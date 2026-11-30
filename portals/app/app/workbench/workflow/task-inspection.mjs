export const TASK_INSPECT_EVENT = "jadera:inspect-task";
/** Observation only. Business verification retains its separate checkpoint event. */
export function inspectTask(target, projectId, taskInstanceId) {
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(taskInstanceId)) throw Error("Invalid task instance");
  target.dispatchEvent(new CustomEvent(TASK_INSPECT_EVENT, { detail: { projectId, taskInstanceId } }));
}
