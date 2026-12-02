/** Presentation groups retain every issue; grouping never performs a decision. */
export const reviewKinds = {
  structure:'\u539f\u6587\u7ed3\u6784',scope:'\u9002\u7528\u8303\u56f4',quotation:'\u539f\u6587\u5f15\u7528',
  missing_material:'\u8865\u5145\u8d44\u6599',critical_value:'\u6838\u5b9e\u5173\u952e\u6570\u503c',
  conflict:'\u51b2\u7a81\u6761\u6b3e',bid_choice:'\u6295\u6807\u53d6\u820d',
  relation:'\u6761\u6b3e\u5173\u7cfb',source:'\u6838\u5bf9\u4f9d\u636e',coverage:'\u539f\u6587\u7591\u70b9',
};
export const reviewFailureLabels={
  REVIEW_DISPOSITION_INVALID:'\u590d\u6838\u7ed3\u679c\u5b57\u6bb5\u4e0d\u7b26\u5408\u8981\u6c42',
  REVIEW_REFERENCE_INVALID:'\u539f\u6587\u5f15\u7528\u683c\u5f0f\u65e0\u6548',
  REVIEW_QUOTE_MISMATCH:'\u5f15\u7528\u4e0e\u539f\u6587\u4e0d\u5339\u914d',
  REVIEW_DISPUTED_SOURCE_MISSING:'\u7f3a\u5c11\u5f53\u524d\u4e89\u8bae\u6761\u76ee\u7684\u76f4\u63a5\u5f15\u7528',
  REVIEW_REJECTED:'\u72ec\u7acb\u6838\u9a8c\u672a\u901a\u8fc7',
  REVIEW_VALIDATION_FAILED:'\u7ed3\u679c\u6821\u9a8c\u672a\u901a\u8fc7',
  REVIEW_CALL_FAILED:'AI \u590d\u6838\u8c03\u7528\u672a\u5b8c\u6210',
};
export function tenderReviewQueue(data) {
  const issues=(data?.run?.issues || []).filter(i=>i.state!=='obsolete');
  const automatic=[],pendingAutomatic=[],activeAutomatic=[],human=[],system=[],processed=[];
  const live=['running','waiting'].includes(data?.run?.state);
  const activeIds=new Set((data?.run?.automaticReviews || []).filter(review=>review.basisDigest===data.run.basisDigest &&
    (data?.progress?.automatic || []).some(op=>op.id===review.id && op.state==='processing' && op.active)).flatMap(review=>review.issueIds));
  for (const issue of issues) {
    if (issue.state==='resolved') { if (issue.resolvedBy?.startsWith('xiaoyu:')) processed.push(issue); continue; }
    if (issue.state!=='open') continue;
    if (issue.systemReview?.state==='processing' || issue.review?.state==='processing' ||
        data?.progress?.autoReviewEnabled && ['source','coverage'].includes(issue.type) && !issue.review) {
      automatic.push(issue);
      (live && activeIds.has(issue.id) ? activeAutomatic : pendingAutomatic).push(issue);
    }
    else if (['failure','timeout'].includes(issue.type) || issue.systemReview || issue.review?.state==='blocked') system.push(issue);
    else human.push(issue);
  }
  const groups=new Map();
  const systemGroups=new Map();
  for(const issue of system) {
    const operation=[...(data?.run?.automaticReviews || [])].reverse().find(item=>item.issueIds?.includes(issue.id) && item.state==='blocked' &&
      item.basisDigest===data?.run?.basisDigest && (!issue.review?.operation || item.id===issue.review.operation));
    const key=issue.review?.state==='blocked' ? JSON.stringify([issue.fileId || '',operation?.id || issue.id,issue.review.code || '']) : issue.id;
    if(!systemGroups.has(key))systemGroups.set(key,{id:key,code:issue.review?.code,fileId:issue.fileId,items:[]});
    systemGroups.get(key).items.push(issue);
  }
  for (const issue of human) {
    const cause=issue.review?.kind || issue.type,key=JSON.stringify([issue.fileId || '',cause]);
    if (!groups.has(key)) groups.set(key,{id:key,title:reviewKinds[cause] || issue.title,
      fileName:data?.run?.files?.find(f=>f.id===issue.fileId)?.name,items:[]});
    groups.get(key).items.push(issue);
  }
  const preparing=live && data?.run?.reviewRetry?.state==='running' &&
    pendingAutomatic.some(issue=>data.run.reviewRetry.issueIds?.includes(issue.id));
  return {automatic,pendingAutomatic,activeAutomatic,preparing,human,system,processed,groups:[...groups.values()],systemGroups:[...systemGroups.values()]};
}
