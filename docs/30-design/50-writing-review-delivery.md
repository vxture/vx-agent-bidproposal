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

## Owner-authorized complete production (2026-11-30)

Implementation review adds an internal evidence-preparation phase before drafting:
reuse EvidenceSession to extract selected enterprise material, adopt only exact,
unflagged facts under the recorded automation authorization, then match every
requirement. With no selected enterprise material, persist an honest empty
selection snapshot and run matching with zero facts; this is not a fake extraction
job. The model may return not_required for a proposed method, but missing proofs,
uncertain facts and qualification decisions remain human work. An empty selection
never means every requirement has supporting enterprise evidence.
Layout templates are excluded from enterprise extraction/matching inputs. Their
sample bodies cannot become enterprise facts, qualifications or claim evidence.

Owner now requests one authorized automatic goal through downloadable DOCX/PDF,
superseding mandatory routine human acceptance of every generated outline/section.
Add a version-scoped bid_production_execution document and private pinned principal,
GET/POST production-execution with requestId/revision/start/pause/resume/retry/cancel.
Reads are side-effect free. An existing W2 goal never silently gains this scope.
The coordinator composes existing controllers and job runner, retaining each
stage's authoritative documents, revision checks and task identities. Persist
stage/command intent before each transition; restart must not repeat started work.
Use the existing W2 host wake loop for coordination, not another job scheduler.

Automatic technical acceptance is limited to outline_review/chapter_draft_review
verification checkpoints on the exact active goal job. Record actor xiaoyu with
policy and original authorization; never write a human confirmation for it.
Outline must have complete current requirement coverage and valid section budgets,
and must not overwrite a pre-existing human outline/body. Section output must pass
parseChapter, pinned enterprise evidence and all nonhuman verification outcomes;
no material gaps, unsupported facts or failed/uncertain checks. Keep all other
checkpoints and source decisions human. Existing contracts stay unchanged so
paused historical jobs retain their contract hash and recoverability.
Automatic acceptance also rejects a section below 65 percent of its pinned
character budget. A single section whose approved title equals its chapter title
does not repeat that same heading under the exported chapter; preserve any
distinct section headings and every evidence quote.

After writing, independently review all current chapters. Bounded quality-only
revision may run and must re-review changed text; source/enterprise/quantitative
ambiguities remain explicit requests. Render only after current coverage/review
and material checks pass. Completed output requires both actual DOCX and PDF
bytes, current immutable render bindings and readiness checks; do not automatically
create a human bid_delivery_confirmation. Generated output is for user acceptance.
All stages preserve pause/cancel, task liveness/timeout and explicit paid retry.

## Completion snapshot ordering (2026-12-01)

Real Linux Writer acceptance exposed a boundary where a delivery-readiness
snapshot can still contain a running render while the later render read is
already completed. Do not combine those snapshots and treat it as a failed
delivery check. Observe the retained render first; compute readiness only after
that same render is completed. Running/queued work stays running until the next
tick. Completed output still requires every existing delivery check and actual
DOCX/PDF size/hash/signature validation; no readiness rule is relaxed.

Keep safe failed-check IDs in operational diagnostics when a completed render
really fails readiness. Test by completing a held render between the old reads:
the old code must falsely wait and the corrected ordering must finish normally.

DOCX previews for library versions and internal materials reuse sourcePreview and
OriginalFile. GET library/{resource}/versions/{version}/preview and project files/
{file}/preview authorize the same fixed bytes as download, verify hash and format,
and return derived application/pdf without editing originals. No generated
Markdown substitute or preview-only reimplementation. Cross-scope, missing and
non-DOCX paths fail closed; download remains exact original bytes.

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
