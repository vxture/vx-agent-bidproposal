/** Conservative recognition of explicit lot labels; never selects or drops clauses. */
const ordinals = ['first','second','third','fourth','fifth','sixth','seventh','eighth','ninth','tenth'];
const digits = new Map([...'\u4e00\u4e8c\u4e09\u56db\u4e94\u516d\u4e03\u516b\u4e5d'].map((c,i)=>[c,i+1]));
function label(value) {
  const raw=value.normalize('NFKC').toLowerCase();
  if (ordinals.includes(raw)) return String(ordinals.indexOf(raw)+1);
  if (/^\d+$/.test(raw)) return String(Number(raw));
  if (digits.has(raw)) return String(digits.get(raw));
  if (raw==='\u5341') return '10';
  if (/^[\u4e00\u4e8c\u4e09\u56db\u4e94\u516d\u4e03\u516b\u4e5d]?\u5341[\u4e00\u4e8c\u4e09\u56db\u4e94\u516d\u4e03\u516b\u4e5d]?$/.test(raw)) {
    const [tens,units]=raw.split('\u5341');
    return String((tens ? digits.get(tens) : 1)*10+(units ? digits.get(units) : 0));
  }
  if (/^[a-z]$/.test(raw)) return raw;
}
export function lotLabels(text='') {
  const values=[];
  for (const pattern of [
    /\u7b2c\s*([0-9A-Za-z\u4e00\u4e8c\u4e09\u56db\u4e94\u516d\u4e03\u516b\u4e5d\u5341]+)\s*(?:\u6807\u5305|\u91c7\u8d2d\u5305|\u5305|\u6807\u6bb5)/g,
    /(?:\u91c7\u8d2d\u5305|\u5305\u53f7|\u6807\u5305|\u6807\u6bb5)\s*(?:[:\uff1a]\s*)?([0-9A-Za-z\u4e00\u4e8c\u4e09\u56db\u4e94\u516d\u4e03\u516b\u4e5d\u5341]+)/g,
    /\b(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|\d+|[a-z])\s+lot\b/gi,
    /\blot\s+([a-z]|\d+)\b/gi,
  ]) for (const match of text.matchAll(pattern)) {const v=label(match[1]);if(v)values.push(v);}
  return [...new Set(values)];
}
export const allLots = text => /all tender lots|\u5168\u90e8\u6807\u5305|\u6240\u6709\u6807\u5305/i.test(text);
export function explicitCommonRule(text) {
  if (/common (?:rules|requirements|clauses)|all bidders|all (?:tender )?lots|\u901a\u7528\u6761\u6b3e/i.test(text)) return true;
  return text.split(/\r\n?|\n|\u2028|\u2029/).some(line => {
    const start = line.indexOf('\u9002\u7528\u4e8e');
    if (start < 0) return false;
    const rest = line.slice(start + 3), qualifier = /\u6240\u6709|\u5168\u90e8|\u5404/.exec(rest);
    return !!qualifier && /\u6807\u5305|\u6295\u6807\u4eba/.test(rest.slice(qualifier.index + qualifier[0].length));
  });
}
export function assertScopeBasis(decision,issue,plan,segments,positions) {
  const basis=decision.scopeBasis;
  if (!basis || !['heading','common_rule'].includes(basis.kind) ||
      !decision.references.some(r=>r.segmentId===basis.segmentId && r.quote===basis.quote))
    throw Error('Scope resolution requires an independently cited original basis');
  const anchor=segments.get(issue.segmentId), heading=segments.get(basis.segmentId);
  const citedBasis=decision.references.find(r=>r.segmentId===basis.segmentId && r.quote===basis.quote);
  const primary=decision.references.find(r=>r.segmentId===issue.segmentId &&
    !(r.segmentId===basis.segmentId && r.quote===basis.quote));
  if (!primary || !anchor || !heading || basis.quote.trim()===primary.quote.trim())
    throw Error('Scope basis must be distinct from the disputed clause');
  if (basis.kind==='common_rule') {
    if (decision.scope!=='shared' || !explicitCommonRule(basis.quote))
      throw Error('Common scope requires an explicit common rule');
    return;
  }
  if (heading.unit>anchor.unit || heading.unit===anchor.unit && heading.kind==='text' && anchor.kind==='text' &&
      positions.get(citedBasis).sourceStart>positions.get(primary).sourceStart)
    throw Error('A later lot heading cannot govern the disputed clause');
  const lots=lotLabels(basis.quote), target=lotLabels(plan.scope);
  if (lots.length!==1 || !['target','other'].includes(decision.scope) ||
      decision.scope==='other' && allLots(plan.scope) || !allLots(plan.scope) && (!target.length ||
        decision.scope==='target' && !target.includes(lots[0]) || decision.scope==='other' && target.includes(lots[0])))
    throw Error('The cited lot heading does not support the scope disposition');
}
