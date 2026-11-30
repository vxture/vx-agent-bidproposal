const compareIds = (a, b) => (a < b ? -1 : Number(a > b));
export const SECTION_CHARACTER_LIMIT = 6000;
export const chapterSignature = (chapter) =>
  JSON.stringify([
    chapter.title,
    chapter.purpose || "",
    [...chapter.requirementIds].sort(compareIds),
    chapter.pageBudget ?? null,
    chapter.sections?.map((section) => [
      section.title,
      section.pageBudget,
      section.targetCharacters,
      [...section.requirementIds].sort(compareIds),
    ]) || [],
  ]);
export const planningRows = (value, matrix) =>
  (matrix.effectiveRows || matrix.rows).filter(
    (row) => value.volume === "combined" || row.category === value.volume,
  );
const signature = (row) =>
  JSON.stringify([
    row.category,
    row.text,
    row.quote,
    row.location,
    row.structure
      ? {
          scope: row.structure.scope,
          state: row.structure.state,
          attributes: row.structure.attributes,
        }
      : null,
  ]);
export function planningBinding(value, matrix) {
  return {
    configuration: JSON.stringify(
      [
        "pages",
        "figures",
        "mode",
        "providers",
        "quality",
        "volume",
        "brief",
        "responseScope",
        "projectInformation",
        "versionInformation",
        "template",
      ].map((key) => value[key] ?? null),
    ),
    requirements: Object.fromEntries(
      planningRows(value, matrix).map((row) => [row.id, signature(row)]),
    ),
  };
}
function distribute(total, weights) {
  if (!weights.length) return [];
  const sum = weights.reduce((a, b) => a + b, 0),
    exact = weights.map((w) => (total * w) / sum),
    result = exact.map(Math.floor);
  const order = exact
    .map((n, i) => ({ i, f: n - result[i] }))
    .sort((a, b) => b.f - a.f || a.i - b.i);
  for (
    let left = total - result.reduce((a, b) => a + b, 0), i = 0;
    left > 0;
    left--, i++
  )
    result[order[i % order.length].i]++;
  return result;
}
export function budgetOutline(outline, pages) {
  if (!outline.length) return [];
  const units = distribute(
    Math.round(pages * 100) - outline.length,
    outline.map((c) => c.budgetWeight || Math.max(1, c.requirementIds.length)),
  ).map((units) => units + 1);
  return outline.map((chapter, i) => chapterBudget(chapter, units[i] / 100));
}
export function chapterBudget(chapter, pages) {
  const targetCharacters = Math.max(1, Math.round(pages * 600));
  const count = Math.min(
    targetCharacters,
    Math.max(
      1,
      Math.ceil(targetCharacters / SECTION_CHARACTER_LIMIT),
      chapter.sectionTitles?.length || 0,
    ),
  );
  const characters = distribute(targetCharacters, Array(count).fill(1));
  const pageUnits = distribute(Math.round(pages * 100), characters);
  return {
    ...chapter,
    pageBudget: pages,
    sections: characters.map((target, j) => ({
      id: chapter.id + "_s" + (j + 1),
      title:
        chapter.sectionTitles?.[j] ||
        chapter.sections?.[j]?.title ||
        chapter.title + (count > 1 ? " \u00b7 " + (j + 1) : ""),
      pageBudget: pageUnits[j] / 100,
      targetCharacters: target,
      requirementIds: [...chapter.requirementIds],
    })),
  };
}
export function validateBudget(value, totals = true) {
  const present = value.outline.some(
    (c) => c.pageBudget != null || c.sections != null,
  );
  if (!present) return;
  let units = 0;
  for (const chapter of value.outline) {
    if (!totals && chapter.pageBudget == null && chapter.sections == null)
      continue;
    if (
      !Number.isFinite(chapter.pageBudget) ||
      chapter.pageBudget <= 0 ||
      chapter.pageBudget > 3000 ||
      !Array.isArray(chapter.sections) ||
      !chapter.sections.length ||
      chapter.sections.length > 300
    )
      throw Error("Invalid chapter budget");
    units += Math.round(chapter.pageBudget * 100);
    const ids = new Set();
    let sectionUnits = 0,
      characters = 0;
    for (const s of chapter.sections) {
      if (
        s.id !== chapter.id + "_s" + (ids.size + 1) ||
        ids.has(s.id) ||
        typeof s.title !== "string" ||
        !s.title.trim() ||
        s.title.length > 160 ||
        !Number.isFinite(s.pageBudget) ||
        s.pageBudget < 0 ||
        !Number.isInteger(s.targetCharacters) ||
        s.targetCharacters < 1 ||
        s.targetCharacters > SECTION_CHARACTER_LIMIT ||
        !Array.isArray(s.requirementIds) ||
        s.requirementIds.some((id) => !chapter.requirementIds.includes(id))
      )
        throw Error("Invalid section budget");
      ids.add(s.id);
      sectionUnits += Math.round(s.pageBudget * 100);
      characters += s.targetCharacters;
    }
    if (
      sectionUnits !== Math.round(chapter.pageBudget * 100) ||
      characters !== Math.round(chapter.pageBudget * 600)
    )
      throw Error("Section budget must equal chapter budget");
  }
  if (totals && units !== Math.round(value.pages * 100))
    throw Error("Chapter budgets must equal the version page target");
}
export function planningReport(value, matrix, draft = { chapters: [] }) {
  const rows = planningRows(value, matrix),
    allowed = new Map(rows.map((r) => [r.id, r])),
    links = new Map(),
    invalid = [],
    empty = [];
  for (const chapter of value.outline) {
    if (!chapter.requirementIds.length) empty.push(chapter.id);
    for (const id of chapter.requirementIds) {
      if (!allowed.has(id))
        invalid.push({ chapterId: chapter.id, requirementId: id });
      const list = links.get(id) || [];
      list.push(chapter.id);
      links.set(id, list);
    }
  }
  const missing = rows
    .filter((r) => !links.has(r.id))
    .map((r) => ({ id: r.id, text: r.text }));
  const duplicates = [...links]
    .filter(([, chapters]) => chapters.length > 1)
    .map(([id, chapters]) => ({
      id,
      chapters,
      text: allowed.get(id)?.text || "",
    }));
  let budgetError = "";
  try {
    validateBudget(value);
  } catch (error) {
    budgetError = error.message;
  }
  const current = planningBinding(value, matrix),
    baseline = value.binding;
  const changed = baseline
    ? [
        ...new Set([
          ...Object.keys(baseline.requirements),
          ...Object.keys(current.requirements),
        ]),
      ].filter((id) => baseline.requirements[id] !== current.requirements[id])
    : [];
  const configurationChanged =
    !!baseline && baseline.configuration !== current.configuration;
  const affected = value.outline
    .filter(
      (c) =>
        configurationChanged ||
        c.requirementIds.some((id) => changed.includes(id)),
    )
    .map((c) => ({
      id: c.id,
      title: c.title,
      hasBody: !!draft.chapters.find((d) => d.id === c.id && d.body.trim()),
    }));
  return {
    total: rows.length,
    covered: rows.length - missing.length,
    missing,
    duplicates,
    invalid,
    empty,
    budgetError,
    estimatedPages: value.outline.reduce(
      (sum, c) => sum + (c.pageBudget || 0),
      0,
    ),
    sectionCount: value.outline.reduce(
      (sum, c) => sum + (c.sections?.length || 0),
      0,
    ),
    changedRequirements: changed,
    configurationChanged,
    affected,
    baselineKnown: !!baseline,
    valid:
      rows.length > 0 &&
      !missing.length &&
      !invalid.length &&
      !empty.length &&
      !budgetError,
  };
}
/** An explicit existing ID is authoritative. Otherwise preserve only an unambiguous exact association. */
export function stableChapterIds(incoming, previous) {
  const used = new Set();
  return incoming.map((chapter) => {
    let old;
    if (chapter.id) {
      old = previous.find((c) => c.id === chapter.id);
      if (!old || used.has(old.id))
        throw Error("Unknown or duplicate chapter identity");
    } else {
      const key = [...chapter.requirementIds].sort(compareIds).join("\n");
      const matches = previous.filter(
        (c) =>
          !used.has(c.id) &&
          [...c.requirementIds].sort(compareIds).join("\n") === key,
      );
      if (matches.length === 1) old = matches[0];
    }
    const id = old?.id || crypto.randomUUID();
    used.add(id);
    return { ...chapter, id };
  });
}
