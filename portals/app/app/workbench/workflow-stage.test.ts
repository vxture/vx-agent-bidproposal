import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { WorkflowStage } from "@bidproposal/shared/presentation";
import { WORKFLOW_STAGES, type WorkflowStatus } from "@bidproposal/workbench/workflow-status";

const status: WorkflowStatus = {
  schemaVersion: 1,
  recommended: "requirements",
  complete: false,
  items: WORKFLOW_STAGES.map((s, index) => ({
    ...s,
    valid: index === 0,
    state: index === 0 ? "complete" : "blocked",
    stale: index > 1,
    reason: "Saved current state",
    count: index === 4 ? 2 : 0,
    target: index < 2 ? s.id : "requirements",
  })),
};
test("all six stages use the same DS heading/actions, retain content and suggest recovery without changing route", () => {
  for (const stage of WORKFLOW_STAGES) {
    const presentation = {
      section: stage.id,
      status,
      controls: [
        { id: "real-control", label: "Actual business action", disabled: true, primary: true },
      ],
    };
    const html = renderToStaticMarkup(
      createElement(WorkflowStage, {
        section: stage.id,
        presentation,
        onAction() {},
        onStage() {},
        children: createElement("article", null, "Retained manuscript"),
      }),
    );
    assert.match(html, /data-proposal-heading/);
    assert.match(html, /jadera-workflow-actions/);
    assert.match(html, /Retained manuscript/);
    assert.doesNotMatch(html, /<iframe/);
    assert.match(html, /Actual business action/);
    assert.match(html, /disabled/);
    if (stage.id !== "requirements") assert.match(html, /\u9700\u6c42\u786e\u8ba4/);
  }
});
test("manual unsaved text and autosave failure remain visible instead of claiming saved", () => {
  for (const [saveState, unsaved, label] of [
    ["error", false, "\u4fdd\u5b58\u5931\u8d25"],
    ["saved", true, "\u5c1a\u672a\u4fdd\u5b58"],
  ] as const) {
    const html = renderToStaticMarkup(
      createElement(WorkflowStage, {
        section: "chapters",
        presentation: { section: "chapters", controls: [], status, saveState, unsaved },
        onAction() {},
        onStage() {},
        children: null,
      }),
    );
    assert.ok(html.includes(label));
  }
});
