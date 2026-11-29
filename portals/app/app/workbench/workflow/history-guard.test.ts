import test from "node:test";
import assert from "node:assert/strict";
import { retainDraftOnHistoryNavigation } from "./history-guard.mjs";

test("dirty history navigation retains Next's current entry and removes its listener on cleanup", () => {
  const target = new EventTarget(),
    state = { __NA: true, tree: "current-version" };
  const entries: unknown[][] = [];
  let dirty = true,
    notices = 0;
  const history = {
    state,
    pushState(...entry: unknown[]) {
      entries.push(entry);
    },
  };
  const dispose = retainDraftOnHistoryNavigation(
    target,
    history,
    "/current/chapters",
    () => dirty,
    () => notices++,
  );
  target.dispatchEvent(new Event("popstate"));
  assert.deepEqual(entries, [[state, "", "/current/chapters"]]);
  assert.equal(notices, 1);
  dirty = false;
  target.dispatchEvent(new Event("popstate"));
  assert.equal(entries.length, 1);
  dispose();
  dirty = true;
  target.dispatchEvent(new Event("popstate"));
  assert.equal(entries.length, 1);
});
