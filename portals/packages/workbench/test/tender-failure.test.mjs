import test from 'node:test';
import assert from 'node:assert/strict';
import { tenderFailure } from '../src/tender-failure.mjs';
test('controller diagnostics retain safe symbols and counts, never provider prose',()=>{
  assert.deepEqual(tenderFailure({code:'RELATION_PLAN_LIMIT',message:'https://private.example/secret',counts:{items:262,groups:12,planBytes:990000,limitBytes:900000,token:'secret',itemBytes:-1,batches:Infinity}},'relationships'),
    {code:'RELATION_PLAN_LIMIT',phase:'relationships',counts:{items:262,groups:12,planBytes:990000,limitBytes:900000}});
  assert.equal(tenderFailure('Relationship input exceeds the saved task budget','relationships').code,'RELATION_PLAN_LIMIT');
  assert.deepEqual(tenderFailure({code:'token=secret',message:'source text'},'private'),{code:'TENDER_EXECUTION_FAILED',phase:'unknown'});
});
