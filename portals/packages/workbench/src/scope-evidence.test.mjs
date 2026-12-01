import test from 'node:test';
import assert from 'node:assert/strict';
import {explicitCommonRule,lotLabels} from './scope-evidence.mjs';

test('scope evidence scans adversarial spacing and ordered common-rule evidence without crossing lines',()=>{
  assert.deepEqual(lotLabels('\u6807\u5305'+' '.repeat(100_000)+'!'),[]);
  assert.deepEqual(lotLabels('\u6807\u5305  :  2'),['2']);
  assert.deepEqual(lotLabels('\u6807\u5305  2'),['2']);
  assert.equal(explicitCommonRule('\u9002\u7528\u4e8e'+('\u5404x'.repeat(50_000))),false);
  assert.equal(explicitCommonRule('\u9002\u7528\u4e8e\u5168\u90e8\u6807\u5305'),true);
  assert.equal(explicitCommonRule('\u9002\u7528\u4e8e\u6240\u6709\n\u6295\u6807\u4eba'),false);
  assert.equal(explicitCommonRule('\u6807\u5305\u9002\u7528\u4e8e\u5168\u90e8'),false);
});
