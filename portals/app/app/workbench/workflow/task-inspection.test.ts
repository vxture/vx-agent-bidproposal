import test from "node:test";
import assert from "node:assert/strict";
import { inspectTask, TASK_INSPECT_EVENT } from "./task-inspection.mjs";
import { PRODUCT_REVIEW_EVENT } from "@vxture/ruyin-workbench-ui";

test("inspecting running/cancelled task history never sends a verification review request", () => {
  const target = new EventTarget(), events: unknown[] = [];
  target.addEventListener(TASK_INSPECT_EVENT, (event) => events.push((event as CustomEvent).detail));
  target.addEventListener(PRODUCT_REVIEW_EVENT, () => assert.fail("History is not verification review"));
  inspectTask(target, "project", "ti_current"); inspectTask(target, "project", "ti_cancelled");
  assert.deepEqual(events, [{ projectId: "project", taskInstanceId: "ti_current" }, { projectId: "project", taskInstanceId: "ti_cancelled" }]);
  assert.throws(() => inspectTask(target, "project", "../../escape"));
});
