import type { ProposalInformation } from "./proposal-configuration";
export const PROPOSAL_EXTRACT_FIELDS = {
  name: 120,
  tenderNumber: 80,
  shortName: 60,
  customer: 160,
  agency: 160,
  deadline: 40,
  description: 2000,
} as const;
export type ProposalExtractField = keyof typeof PROPOSAL_EXTRACT_FIELDS;
export interface ProposalSuggestion {
  field: ProposalExtractField;
  value: string;
  quote: string;
}
export interface ProposalExtraction {
  suggestions: ProposalSuggestion[];
  source: "ai" | "local-preview";
  document?: { name: string; characters: number; excerptCharacters: number };
}
/** Validate model data; neither source text nor model output can choose write targets. */
export function parseProposalExtraction(
  content: string,
  source: string,
): ProposalExtraction {
  const text = content
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "");
  const raw = JSON.parse(text);
  if (!raw || !Array.isArray(raw.fields) || raw.fields.length > 7)
    throw Error("Invalid extraction result");
  const seen = new Set<string>();
  const suggestions: ProposalSuggestion[] = raw.fields.map((row: unknown) => {
    if (!row || typeof row !== "object" || Array.isArray(row))
      throw Error("Invalid extracted field");
    const { field, value, quote } = row as Record<string, unknown>;
    if (
      typeof field !== "string" ||
      !Object.hasOwn(PROPOSAL_EXTRACT_FIELDS, field) ||
      seen.has(field) ||
      typeof value !== "string" ||
      !value.trim() ||
      value.length > PROPOSAL_EXTRACT_FIELDS[field as ProposalExtractField] ||
      typeof quote !== "string" ||
      !quote.trim() ||
      quote.length > 2400 ||
      !source.includes(quote) ||
      /[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(value) ||
      (field !== "description" && /[\r\n]/.test(value))
    )
      throw Error("Unsupported or ungrounded extracted field");
    if (field === "deadline") {
      if (
        !/^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d)?(?:Z|[+-]\d\d:\d\d)$/.test(
          value,
        ) ||
        !Number.isFinite(Date.parse(value))
      )
        throw Error("Invalid bid time");
      const match = quote.match(
        /(\d{4})[\u5e74/-](\d{1,2})[\u6708/-](\d{1,2})\u65e5?[T\s]+(\d{1,2})[:\uff1a](\d{2})(?::(\d{2}))?\s*(Z|[+-]\d{2}:\d{2})?/,
      );
      if (!match) throw Error("Bid time requires an explicit date and time");
      const normalized =
        match[1] +
        "-" +
        match[2].padStart(2, "0") +
        "-" +
        match[3].padStart(2, "0") +
        "T" +
        match[4].padStart(2, "0") +
        ":" +
        match[5] +
        ":" +
        (match[6] || "00") +
        (match[7] || "+08:00");
      if (Date.parse(normalized) !== Date.parse(value))
        throw Error("Bid time differs from its source");
    } else if (!quote.includes(value))
      throw Error("Extracted value must occur in its source quote");
    seen.add(field);
    return { field: field as ProposalExtractField, value: value.trim(), quote };
  });
  return { suggestions, source: "ai" };
}
/** Apply suggestions only to fields still empty when the result arrives. */
export function fillEmptyProposalFields(
  value: ProposalInformation,
  suggestions: ProposalSuggestion[],
) {
  const next = { ...value };
  for (const row of suggestions)
    if (!(next[row.field] || "").trim()) next[row.field] = row.value;
  return next;
}
