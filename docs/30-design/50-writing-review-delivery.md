# Writing, review and delivery execution (W4-W6)

Registered before code on2026-11-30. Owner approved continuous implementation,
testing, protected publication and online verification with Qinling phase4.
Reuse WritingSession, ReviewSession, DeliverySession and BackgroundRequest;
the Web client is a presentation client, not a job scheduler.

## Writing

Execute confirmed chapter sections as bounded write_chapter job steps. Pin
chapter/source/evidence/body bindings and each exact context before submission.
Completed section results remain immutable job documents. Assemble a chapter
candidate only when every section result passes verification; real runtime
human checkpoints remain mandatory and cannot be decided by the scheduler.
Retry resumes the failed job with its pinned context and retains completed
sections. Chapter adoption compares its base body and archives replaced text.
An explicit chapter selection supports local updates, retaining other bodies.
Legacy chapter records remain readable; new optional section metadata does not
replace the canonical bid_draft format. Old software must not control new goals.

Add bid_manuscript_execution, a revisioned goal with owner, command receipts,
phase, state and error. Private principal stays in runtime_auth_ storage.
GET /api/workbench/projects/{versionId}/manuscript-execution is read-only.
POST accepts requestId, revision, action and action payload. Actions control
writing, rewrite, candidate decisions, review, finding disposition and delivery
confirmation. Commands run under existing member/session/version/archive
checks and project serialization. Restart recovers active authorized goals.
Human decisions are bound to actual task checkpoints, never inferred from text.

## Review

Keep historical review requests before replacement and persist their decisions.
Every disposition records actor, nonempty reason, review job and exact source
revisions. A revision request links finding/chapter/candidate; adopting a revision
does not resolve a finding. A fresh review of current body and current evidence
is required; previous reports remain historical. Never label job completion as
compliance. Coverage omissions and unreviewed chapters are delivery blockers.

## Delivery

Draft render/download stays available. Delivery readiness separately aggregates
configuration, approved plan, effective requirements, all planned chapter bodies,
pending candidates/material gaps, current verified review and completed current
render. Checks provide stage recovery links. Server confirmation rechecks these
inputs, requires the real actor and exact render/source bindings, and stores an
immutable bid_delivery_confirmation_{renderId}. A historical confirmation never
asserts that later text/configuration is delivered. Output manifests retain
source revisions and draft warnings. Rendering reuses the existing layout and
content-addressed cache; identical inputs do not retain duplicate output bytes.

No SQL migration. Added documents are ignored by prior releases but retained.
Rollback pauses new goals before deploying an older image; old client must not
write new section requests. Existing draft/review/render history stays readable.

## UI

Use existing48px DS headers, one content scroller, guttered footer and global
Xiaoyu panel. Manuscript is the main work surface; directory, source facts,
candidate comparison and history use contextual views. AI controls and required
decisions live in Xiaoyu. Stage labels remain unchanged; work-center terms
describe responsibility only. Preserve dirty and chapter concurrency guards.
