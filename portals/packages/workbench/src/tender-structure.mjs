/** Versioned requirement additions. Unknown values remain unknown. */
export const ATTRIBUTE_KINDS = ['score', 'mandatory', 'disqualification', 'threshold', 'deadline'];
export const RELATION_KINDS = ['supplements', 'replaces', 'conflicts', 'duplicates'];
const text = (v, max) => typeof v === 'string' && v.length <= max;
export function validateStructure(value) {
  if (!value || value.schema !== 1 || !['active', 'pending', 'superseded', 'excluded'].includes(value.state) ||
    !['target', 'shared', 'other', 'uncertain'].includes(value.scope) || !Array.isArray(value.attributes) ||
    value.attributes.length > 30 || !Array.isArray(value.relations) || value.relations.length > 40)
    throw Error('Invalid structured requirement');
  for (const a of value.attributes) {
    if (!ATTRIBUTE_KINDS.includes(a.kind) || !text(a.value, 800) || !a.value.trim() ||
      !text(a.quote, 4000) || !a.quote.trim() || !text(a.sourceCandidate, 100) ||
      !['verified', 'pending'].includes(a.status)) throw Error('Invalid requirement attribute');
  }
  for (const r of value.relations) {
    if (!RELATION_KINDS.includes(r.kind) || !text(r.targetId, 100) || !text(r.reason, 1600) ||
      !text(r.quote, 4000) || !['automatic', 'human', 'pending'].includes(r.resolution))
      throw Error('Invalid requirement relation');
  }
  if (value.confirmation && (!['automatic', 'human'].includes(value.confirmation.kind) ||
    !text(value.confirmation.at, 40) || !text(value.confirmation.by, 100) || !text(value.confirmation.note, 1600)))
    throw Error('Invalid confirmation provenance');
  return value;
}
export const effectiveRequirement = row => !row.structure || row.structure.state === 'active';
export const pendingRequirement = row => row.structure?.state === 'pending';
export function sourceAttributes(attributes, candidate) {
  if (attributes === undefined) return [];
  if (!Array.isArray(attributes) || attributes.length > 30) throw Error('Invalid source attributes');
  return attributes.map(a => {
    if (!ATTRIBUTE_KINDS.includes(a.kind) || !text(a.value, 800) || !a.value.trim() ||
      !text(a.quote, 4000) || !a.quote.trim() || !candidate.quote.includes(a.quote) || !a.quote.includes(a.value))
      throw Error('Attribute must retain its exact source value and quote');
    return {kind:a.kind, value:a.value, quote:a.quote};
  });
}
/** Guard older clients from silently stripping structured state or changing confirmed content. */
export function protectStructuredMatrix(previous, incoming) {
  if (!previous || !previous.includes(' Structure |')) return;
  if (!incoming.includes(' Structure |')) throw Error('This client cannot preserve structured requirements');
  const rows = markdown => new Map(markdown.split('\n').slice(4).filter(line => line.trim()).map(line => {
    const cells = line.split('|').slice(1,-1).map(cell => cell.trim());return [cells[0],cells];
  }));
  const before = rows(previous), after = rows(incoming);
  for (const [id, old] of before) {
    if (old[8] && (!after.has(id) || !after.get(id)[8])) throw Error('Structured history must be preserved');
  }
  for (const [id, row] of after) {
    const old = before.get(id);
    if (row[6] === 'yes' && row[8] && (!old || JSON.stringify(row.slice(1,6)) !== JSON.stringify(old.slice(1,6))) && row[8] === old?.[8])
      throw Error('Changed requirements need renewed confirmation');
  }
}
