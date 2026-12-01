/** Keep canonical grid anchors as evidence; an extraction warning is not a verdict. */
function structure(table) {
  if (!Array.isArray(table?.rows) || !table.rows.length || !Array.isArray(table.cells) ||
      table.cells.length!==table.rows.length) return 'unknown';
  const positions=new Set();let merged=false,width;
  for (const [index,row] of table.rows.entries()) {
    const anchors=table.cells[index];
    if (!Array.isArray(row) || !Array.isArray(anchors) || anchors.length!==row.length || !row.length ||
        width!==undefined && row.length!==width) return 'unknown';
    width=row.length;
    for (const [column,cell] of anchors.entries()) {
      if (!cell || typeof cell.position!=='string' || !cell.position || typeof cell.anchor!=='string' || !cell.anchor ||
          positions.has(cell.position)) return 'unknown';
      positions.add(cell.position);
      if (cell.position!==cell.anchor) merged=true;
      else if (typeof row[column]!=='string') return 'unknown';
    }
  }
  if (table.cells.some(row=>row.some(cell=>!positions.has(cell.anchor)))) return 'unknown';
  return merged ? 'merged' : 'unmerged';
}
export function withTableEvidence(segment,unit) {
  if (!Array.isArray(unit?.tables) || !unit.tables.length) return segment;
  if (segment.kind==='text') return {...segment,tableStructure:unit.tables.map((table,index)=>({table:index,state:structure(table)}))};
  const table=unit.tables[segment.table], row=table?.cells?.[segment.row];
  if (!Array.isArray(row)) return segment;
  return {...segment,cellAnchors:structuredClone(segment.kind==='table-cell' ? [row[segment.column]] : row)};
}
