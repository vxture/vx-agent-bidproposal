import test from "node:test";
import assert from "node:assert/strict";
import {
  budgetOutline,
  planningReport,
  planningBinding,
  validateBudget,
  stableChapterIds,
} from "./planning-details.mjs";
import { PlanSession } from "./plan.mjs";
import { planningIntent } from "./planning-execution.mjs";
test("budgets conserve small and large page targets with bounded sections", () => {
  for (const pages of [1, 80, 3000]) {
    const outline = budgetOutline(
      Array.from({ length: pages === 3000 ? 1 : 80 }, (_, i) => ({
        id: "c" + i,
        title: "Chapter",
        requirementIds: ["r" + i],
      })),
      pages,
    );
    validateBudget({ outline, pages });
    assert.equal(Math.round(outline.reduce((sum, c) => sum + c.pageBudget, 0) * 100), pages * 100);
    assert.equal(
      outline.reduce(
        (sum, c) => sum + c.sections.reduce((sum, s) => sum + s.targetCharacters, 0),
        0,
      ),
      pages * 600,
    );
    assert.ok(outline.every((c) => c.sections.every((s) => s.targetCharacters <= 6000)));
    if (pages === 3000) assert.equal(outline[0].sections.length, 300);
  }
  const weighted = budgetOutline(
    [
      { id: "a", title: "A", budgetWeight: 100, requirementIds: ["a"] },
      ...Array.from({ length: 79 }, (_, i) => ({
        id: "c" + i,
        title: "Small",
        budgetWeight: 1,
        requirementIds: ["r" + i],
      })),
    ],
    1,
  );
  validateBudget({ outline: weighted, pages: 1 });
  assert.ok(weighted.every((c) => c.pageBudget > 0));
  const named = budgetOutline(
    [{ id: "a", title: "A", sectionTitles: ["Design", "Delivery"], requirementIds: ["a"] }],
    4,
  );
  assert.deepEqual(
    named[0].sections.map((section) => section.title),
    ["Design", "Delivery"],
  );
});
test("rename and reorder preserve identities without guessing ambiguous associations", () => {
  const old = [
    { id: "a", requirementIds: ["r1"] },
    { id: "b", requirementIds: ["r2"] },
  ];
  const next = stableChapterIds(
    [
      { id: "b", title: "Renamed", requirementIds: ["r2"] },
      { title: "Other", requirementIds: ["r1"] },
    ],
    old,
  );
  assert.deepEqual(
    next.map((c) => c.id),
    ["b", "a"],
  );
  assert.throws(() => stableChapterIds([{ id: "foreign", requirementIds: ["r1"] }], old));
  assert.ok(
    !["a", "x"].includes(
      stableChapterIds(
        [{ requirementIds: ["r1"] }],
        [old[0], { id: "x", requirementIds: ["r1"] }],
      )[0].id,
    ),
  );
});
test("coverage and impact identify invalid and repeated links while keeping saved text", () => {
  const matrix = {
    rows: [
      { id: "a", category: "technical", text: "Before" },
      { id: "b", category: "commercial", text: "Business" },
    ],
  };
  const value = {
    pages: 80,
    volume: "technical",
    outline: [{ id: "c", title: "Technical", requirementIds: ["a"] }],
  };
  value.binding = planningBinding(value, matrix);
  const before = JSON.stringify(value),
    draft = { chapters: [{ id: "c", body: "Human original" }] };
  const report = planningReport(
    value,
    { rows: [{ ...matrix.rows[0], text: "After" }, matrix.rows[1]] },
    draft,
  );
  assert.deepEqual(report.changedRequirements, ["a"]);
  assert.equal(report.affected[0].hasBody, true);
  assert.equal(JSON.stringify(value), before);
  assert.equal(draft.chapters[0].body, "Human original");
  const bad = planningReport(
    { ...value, outline: [...value.outline, { id: "d", requirementIds: ["a", "b"] }] },
    matrix,
  );
  assert.equal(bad.invalid.length, 1);
  assert.equal(bad.duplicates.length, 1);
});
test("changed page targets retain readable old budgets and require rebalancing before confirmation", () => {
  const plan = new PlanSession({}),
    matrix = {
      revision: 1,
      dirty: false,
      rows: [{ id: "r", category: "technical", text: "Requirement", confirmed: true }],
    };
  plan.build(matrix);
  plan.value.outline = budgetOutline(plan.value.outline, 80);
  plan.value.pages = 100;
  assert.doesNotThrow(() => plan.encode());
  assert.throws(() => plan.approve(matrix));
  plan.value.outline = budgetOutline(plan.value.outline, 100);
  plan.approve(matrix);
  assert.equal(plan.value.approved, true);
});
test("planning commands exclude quoted evidence and questions", () => {
  assert.equal(planningIntent("\u5f00\u59cb\u672c\u7248\u7f16\u5199\u89c4\u5212"), "start");
  assert.equal(
    planningIntent("\u786e\u8ba4\u672c\u7248\u7f16\u5199\u89c4\u5212\u65b9\u6848"),
    "accept",
  );
  assert.equal(planningIntent('"\u5f00\u59cb\u672c\u7248\u7f16\u5199\u89c4\u5212"'), undefined);
  assert.equal(
    planningIntent("\u80fd\u5426\u5f00\u59cb\u672c\u7248\u7f16\u5199\u89c4\u5212\uff1f"),
    undefined,
  );
});
