# Version planning execution and budget (W3)

Registered before implementation, owner authorization2026-11-30, batch310.
Reuse PlanSession, PlanCandidate, BackgroundRequest, syncBusinessPlan and the
existing runtime jobs/human checkpoints. No second inference engine. The Web
session is a read/presentation client, not the planning task scheduler.

## Data

Existing bid_plan Markdown remains canonical. Optional planning additions store
chapter page budgets, bounded section plans, original requirement/configuration
bindings and actual human confirmation. Old plans lacking additions remain
readable. Stable chapter IDs survive editing/reordering and candidate adoption;
unknown or ambiguous candidate identity is never guessed from a title alone.
Coverage reports distinguish omissions, duplicate associations and inactive or
out-of-volume references. Budget totals equal the version target; sections
carry bounded character targets. W4 will execute those section plans.

Keep bid_plan_candidate and bid_plan_request; add one revisioned
bid_planning_execution goal record with owner, stable job/spec identifiers,
authorization, state, decisions and receipts. Private identity uses runtime_auth_
storage and is never returned. Snapshot history precedes plan replacement.
Changes to requirements/configuration invalidate acceptance; an impact report
compares pinned inputs, stable chapters and saved bodies without rewriting text.

## HTTP

GET /api/workbench/projects/{versionId}/planning-execution returns the execution,
current plan/candidate, coverage, budget and change impact; never starts a job.
POST same route accepts requestId, revision, action and typed action payload.
Actions start/pause/resume/cancel/retry control the bounded goal; accept/reject
decide its real human checkpoint; save-outline/confirm-outline bind planRevision
and matrixRevision. Reject conflicting revisions without discarding local edits.
Repeat command IDs do not duplicate jobs, application or confirmations.

Use existing cookie/workspace/member/archive authorization, project mutation
serialization, task authorization and exact-input context consent. A start goal
consents only to this version's plan_outline input. AI cannot grant itself the
human outline checkpoint. Owner decisions record the real principal. GET never
refreshes that principal or resumes a task. Restart restores authorized goals;
paused/cancelled/error states wait for an explicit valid command.
Interrupted manual saves expose retry-save/discard-save recovery actions for
the same owner after reopening; the original intended outline remains retained
when the owner chooses the current saved plan.

## UI and compatibility

Xiaoyu presents actual goal state, decision and recovery. One DS planning work
surface shows the working directory, budgets/coverage and candidate changes;
details contain purpose, original requirements and planned sections. Manual
adjustment is optional, with dirty/concurrency guards. Version-wide configuration
is a read-only summary linked to its existing editor. Evidence/draft bodies and
rendered historical artifacts are retained. Legacy native models remain usable.

Owner terminology2026-11-30: the AI panel's work-center role and the central
collaboration-space role are responsibilities, not new product-visible names.
Keep the established Xiaoyu and stage names. Navigation is an independently
collapsible framework panel and keeps its state during stage navigation.

Budget estimates use600 characters/page, retaining the existing product's
estimate basis. Optional model effort weights (1..100) allocate the total;
otherwise use associated requirement counts. Chapter units round to0.01 page,
always remain positive and sum to the version target. Named subsection plans
are accepted when supplied; long chapters split to<=6000 target characters per
section. These targets are not actual rendered page counts. Plan tasks carry
the budgets/section plans for W4; W3 does not generate section bodies.

Manual-save receipts are stored before replacing the plan. Retrying the same
request after a lost response finalizes the receipt without another plan write.
Source/configuration changes block late application. Branch availability decodes
the same requirement format as the models and ignores superseded/excluded
history while blocking unresolved pending requirements.
