import test from 'node:test';
import assert from 'node:assert/strict';
import {withTableEvidence} from './source-table-evidence.mjs';
import {buildTenderBatches} from './batch-analysis.mjs';

const plain=()=>({index:0,location:{block:'body/1'},text:'Item\tScore\nQuality\t10',flags:['merged-table-grid-needs-review'],
  tables:[{rows:[['Item','Score'],['Quality','10']],cells:[
    [{position:'r1c1',anchor:'r1c1'},{position:'r1c2',anchor:'r1c2'}],
    [{position:'r2c1',anchor:'r2c1'},{position:'r2c2',anchor:'r2c2'}]]}]});

test('plain Word grids retain the original warning and carry proof that cells are unmerged',()=>{
  const unit=plain(),before=JSON.stringify(unit);
  const plan=buildTenderBatches([unit],{id:'reading',fileId:'file',hash:'a'.repeat(64),state:'completed',units:1,name:'Tender.docx'});
  const segments=plan.batches.flatMap(batch=>batch.segments);
  assert.deepEqual(segments.find(s=>s.kind==='text').tableStructure,[{table:0,state:'unmerged'}]);
  assert.deepEqual(segments.find(s=>s.kind==='table-row' && s.row===1).cellAnchors,unit.tables[0].cells[1]);
  assert.ok(segments.every(s=>s.flags.includes('merged-table-grid-needs-review')));
  assert.equal(JSON.stringify(unit),before);
});

test('real merges remain visible and missing, duplicate or dangling anchors never prove a plain grid',()=>{
  const merged=plain();merged.tables[0].rows[1][1]=null;merged.tables[0].cells[1][1].anchor='r2c1';
  assert.equal(withTableEvidence({kind:'text'},merged).tableStructure[0].state,'merged');
  for(const damage of [u=>delete u.tables[0].cells,u=>u.tables[0].cells.pop(),
    u=>u.tables[0].cells[1][1].anchor='absent',u=>u.tables[0].cells[1][1].position='r1c1',
    u=>u.tables[0].rows[1][1]=null]) {
    const unit=plain();damage(unit);assert.equal(withTableEvidence({kind:'text'},unit).tableStructure[0].state,'unknown');
  }
});
