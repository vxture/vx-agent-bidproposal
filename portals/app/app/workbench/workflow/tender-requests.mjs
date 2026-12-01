/** Presentation groups retain every issue; grouping never performs a decision. */
export const reviewKinds = {
  structure:'\u539f\u6587\u7ed3\u6784',scope:'\u9002\u7528\u8303\u56f4',quotation:'\u539f\u6587\u5f15\u7528',
  missing_material:'\u8865\u5145\u8d44\u6599',critical_value:'\u6838\u5b9e\u5173\u952e\u6570\u503c',
  conflict:'\u51b2\u7a81\u6761\u6b3e',bid_choice:'\u6295\u6807\u53d6\u820d',
  relation:'\u6761\u6b3e\u5173\u7cfb',source:'\u6838\u5bf9\u4f9d\u636e',coverage:'\u539f\u6587\u7591\u70b9',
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
  for (const issue of human) {
    const cause=issue.review?.kind || issue.type,key=JSON.stringify([issue.fileId || '',cause]);
    if (!groups.has(key)) groups.set(key,{id:key,title:reviewKinds[cause] || issue.title,
      fileName:data?.run?.files?.find(f=>f.id===issue.fileId)?.name,items:[]});
    groups.get(key).items.push(issue);
  }
  return {automatic,pendingAutomatic,activeAutomatic,human,system,processed,groups:[...groups.values()]};
}
