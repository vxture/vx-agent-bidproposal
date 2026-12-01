# W2 Xiaoyu tender execution

## Autonomous review revision (2026-12-01, A1-A3)

Owner approves implementation, then consolidated acceptance and separate release
approval. Batch340 defines tests and boundaries. Reviewer output instructions
must be independent of generation instructions. Repair malformed review output
with bounded, durable verification-only attempts bound to the exact saved task,
result, context and checkpoint; never regenerate a completed deliverable to fix
review formatting and never treat prose as a pass. Evidence-based second review
may resolve source structure/lot doubts only after exact citation validation,
with assistant audit history. Missing material and real business decisions stay
human. Separate automatic, processed and human work in the existing workspace.
The owner selects first lot plus common clauses; the live all-lot configuration
has not yet been changed. Keep original sources immutable, preserve completed
source jobs, and invalidate scope-dependent conclusions normally. No production
deployment, restart or checkpoint approval in this implementation batch.

A2 is a bounded product-controller review operation through the same authenticated
AIGatewayPort, not a new kernel task definition or a contract migration while old
jobs are active. Its durable operation ID, input digest, goal authorization,
generated review and independent typed verdict are recorded separately. It has
no tools or source writes. Wait for any existing relationship job page to settle
before changing candidate dispositions. Existing job contract hashes, original
task records and paid outputs stay exact. Unknown dispatched outcomes never
silently replay after restart. The UI calls these source review operations,
without pretending that they are kernel task instances.

Owner authorization:2026-11-30, batch300. This design is registered before code.
It implements W2 only; acceptance and publication remain separate decisions.

## Ownership and persistence

The existing BidRuntime owns a version-scoped TenderExecution controller. It
composes the existing reader, BackgroundJobs, BatchAnalysisSession,
SourceVerification and Requirements. It is not a second inference engine or
browser scheduler. Its saved execution and decisions live in one revisioned
`bid_tender_execution` document. Private pinned identity uses the existing
`runtime_auth_` namespace and is never exposed in execution responses.

Each execution pins the current version configuration, authorized file IDs and
hashes, response scope, contract/policy fingerprint and parser version. File
roles come from version settings. Unknown roles become human requests; library
reference files and layout templates are excluded. Plain viewing never grants
execution or silently creates an execution. The user starts one bounded W2 goal.

Save checkpoints before submitting jobs; use stable job/submission IDs. Pending
work resumes after process restart using saved identity and existing task
authorization. Explicit continuation may refresh identity only for the original
subject/workspace. A hidden/closed assistant does not cancel server work.

Human requests have stable IDs, pinned inputs, evidence and allowed decisions.
They are resolved through typed commands with revision checks; arbitrary chat
text or model output cannot impersonate a human decision. Reliable ordinary
requirements are automatically checked and accepted with automatic provenance.
Actual task consent/human verification remains a real decision.

The explicit W2 goal includes consent to use this version's pinned tender
evidence in the three declared W2 task kinds. The controller records that
authorization and delegates exact-input context consent through the existing
BackgroundJobs requestHash/contractHash approval. It never auto-approves a
human business verification checkpoint or unrelated task. This avoids asking
the user to approve the same document use once for every bounded batch.

## HTTP contract

All routes use the existing product cookie, workspace authorization, project
membership/archive checks and project mutation serialization:

- GET `/api/workbench/projects/{versionId}/tender-execution`: read execution,
  current basis, structured requirements and pending requests. No writes/jobs.
- POST same route: `{requestId,revision,action}` where action is `start`,
  `resume`, `pause`, `cancel` or `retry`. Start is the W2 goal authorization.
  Repeated request IDs return their saved outcome; conflicting revisions fail409.
- POST `.../tender-execution/decision`:
  `{requestId,revision,issueId,choice,note,value?}`. Only server-defined choices,
  current evidence and valid input are accepted. Record the actual principal.
- POST `.../tender-execution/requirement`:
  `{requestId,revision,id,patch,note}`. Validate editable structured fields,
  invalidate previous confirmation and schedule recheck within the authorized
  goal. Source claims must refer to actual selected source excerpts.

Responses omit private identity, expose schemaVersion, revision, run/goal,
files, progress, pending decisions, current requirements and result summary.
Errors use existing WorkbenchError status/code semantics. Changes to this
contract update this document in the same batch.

## Data and downstream compatibility

Requirements retain their stable IDs and the current Markdown document. A new
optional ninth Structure column stores typed attributes, source relations,
automatic/human provenance and effective state. Old7/8-column documents remain
readable. The full structured payload is part of evidence binding. Canonical
requirements remain one document, not independent metadata and confirmation
stores. Reject an old-client write that would strip known structured fields.

Inactive/replaced rows remain available through history while downstream models
consume effective rows only. Source changes invalidate affected confirmations.
The execution stores source processing/decision records, not a second editable
requirement matrix. Partial application is replayable using stable candidate
identity and conditional document writes. Losing the response cannot duplicate
a task, requirement, decision or confirmation.

## Processing and presentation

The automatic chain is basis preparation, original reading, bounded extraction,
source verification, cross-source consolidation, safe application and final
coverage/validity check. Save unresolved image/table/ambiguity issues; do not
declare complete by ignoring them. Independently runnable files continue when
one source needs a decision. Retry transient failures with a bound; authorization,
quota and deterministic failures become actionable requests.

Xiaoyu shows goal, actual progress and grouped requests. The two stage pages
show evidence and results with DS gradient/surface hierarchy, consistent grid,
typography and purposeful motion. Detail drawers share the global assistant's
responsive layout rules. Final acceptance includes real execution, recovery,
version isolation, legacy data and visual inspection.

The persistent version shell owns one fixed workflow context header. It combines
the stage title/status, project/version identity and current stage facts. W2
analysis shows actual verified file coverage; requirements shows effective and
confirmed requirement counts. Both link human requests to Xiaoyu. Later stages
use their existing validity/recovery projections. Do not repeat the stage title,
ordinary notice or a mission card above the working surface. Important stale or
unavailable warnings remain visible with recovery. The header and bottom action
row sit outside one flex-sized content scroller.

Owner refinement2026-11-30: the header uses DS ShellHeader md (48px) in one
unwrapped row. Show stage identity, the real project short name, numbered version,
one current state, at most one stage metric, human requests when present and
compact project/material actions. Merge execution/validity into one honest state;
stale/unavailable states take precedence. Hide the optional metric before
truncating project copy; retain version identity, state and human requests. Do
not expand header height in narrow containers. Normal descriptions belong to
empty content or tooltips. Remove headings that merely repeat the page/table;
keep source, history and different document sections distinguishable. The
existing DS navigation remains responsible for links, collapse and keyboard
behavior; its top control geometry aligns with the same header baseline at all
densities without cloning the navigation.

Owner surface correction2026-11-30: matching geometry does not imply matching
chrome color. The workflow header uses DS background surface; task/material and
Xiaoyu headers use card surface to match their panels. The sidebar top band
inherits its sidebar surface. Shared header geometry must not apply the global
header's brand tint or sticky shadow. Global chrome and content cards retain
their existing colors. The left navigation is an independent DS surface; do
not extend a content-header divider across its top control band.

## Execution feedback and recoverable source requests (2026-11-30)

Registered before implementation after live V01 acceptance. Starting/resuming W2
opens the existing global Xiaoyu panel immediately and shows submission feedback
in the main content area before the response. Main content shows one prominent
execution card with actual stage, current batch/file coverage and pending issues;
Xiaoyu shows the same execution as a detailed stage/file flow. All counts derive
from current saved jobs/readings; never invent an overall percent, ETA or model
usage. Pending submission, running, paused, waiting, failed and disconnected
states stay distinct. No new scheduler, assistant or global visibility override.

GET/POST tender-execution responses add a read-only progress projection containing
per-file reading state/units, extraction and verification job step counts/state,
and relationship job counts/state. It omits task input, private identity and raw
model context. Reads do not create/retry jobs or change execution revisions.

Unchanged ticks must not rewrite execution state. A stale command refreshes the
display with a Chinese recovery message while retaining the user's decision
inputs; never replay a human decision automatically. English runtime diagnostics
are mapped to actionable Chinese at the W2 boundary, with safe fallback copy.

Readable PDF units continue through extraction even when some units contain
images/sparse text. Such issues retain exact unit/page locations and Chinese
reasons, remain explicit pending human review, and prevent final completeness
until resolved. Truly missing readable content remains blocking. Existing saved
extraction requests are enriched from their pinned reading when continued; no
silent issue dismissal, source replacement, OCR invention or automatic human
acknowledgment. Empty notes do not become fake confirmation; supplying a note
about missing materials alone does not claim the issue is resolved.

## Live task evidence and stalled presentation (2026-11-30)

Owner reported a long-lived4/12 extraction counter. Diagnose without replaying
paid work. The generic job can remain running while its task is suspended;
the saved goal state is not evidence that a model call is currently active.

Extend the same read-only progress projection with current batch number, actual
task state, existing runner running/queued/idle observation, actual task update
timestamp and count of recorded capability outputs. Never call poll time an
activity timestamp. Expose only safe fixed Chinese reasons for suspended/error
states; no prompt, credentials, provider URL or source content. Show a task's
suspension, human checkpoint, queue or absent driver before the broad goal label;
these states must not animate as active model execution. Existing task detail is
the inspection entry, not a new retry/recovery engine. Reads do not create work,
rebind identity, resolve a source issue or reset completed batches.

This fixes an observable presentation defect but does not certify the live fifth
batch's cause until an authorized runtime record is obtained. Existing bounded
provider retries and kernel suspension remain authoritative. No speculative
automatic retry, arbitrary timeout cancellation or unsupported task revival.

## Owner-authorized automatic timeout (2026-11-30)

The owner subsequently requested automatic abandonment rather than indefinite
waiting. This supersedes the preceding no-timeout scope, not the prohibition on
automatic paid replay. Keep the existing90-second provider call ceiling and
three bounded transient attempts. Add a product batch watchdog to the existing
server-driven W2 tick, never a browser timer or second scheduler.

A batch with no observed task state/output/activity change for10minutes requests
cancellation; a queued batch has a separate15-minute limit. Human checkpoints,
intentional pauses and completed/failed/cancelled tasks are exempt. Persist the
observation baseline and rule before stopping; ordinary polling does not advance
the baseline. Reset it only for a different batch, genuine task activity or an
explicit user continuation. A process restart retains the deadline. Missing task
admission is observable preparation, not an indefinitely running model call.

The existing job cancellation API prevents further dispatch and lets an in-flight
request settle at a safe point. Persist a timeout issue and pause the goal. Retry
an interrupted cancellation intent through the same server tick after restart;
never mark an uncertain in-flight request as already cancelled. Main, header and
Xiaoyu distinguish stopping from stopped, retain every completed batch and output,
and never apply late results or advance to later stages automatically. Human
source requests remain untouched. Explicit retry requires a settled job and uses
the existing failed-step retry, preserving completed steps and request identity.
Generic resume cannot bypass an unresolved timeout or replay paid work. The UI
states that retry may incur model usage. No new endpoint, source/schema migration,
credentials change, private runner method or live project mutation is introduced.

## Code regression investigation and scoped retry (2026-11-30)

Owner prioritizes repairing actual execution, starting from the previously
working path. Two adapter gaps are confirmed from the published public API:
generic resume only unpauses a job, not a suspended task; BackgroundJobs.retry
accepts error jobs only and is a no-op for cancelled jobs. The prior product
timeout mock incorrectly allowed cancelled-job retry. Correct this before
publication and pin the actual runtime behavior in integration tests.

For a suspended batch expose an execution-failure request, never a source
exclusion decision. Explicit retry first pauses the owning job, requests safe
task cancellation through TaskRunner.cancel, then lets BackgroundJobs.tick
observe the settled cancelled task as job error. Only then reauthorize and use
the public retry API, preserving the same job, request binding and completed
steps. A paused job with no unsettled task can resume its pending steps. Refuse
retry while a task remains running/queued/nonterminal; do not create replacement
jobs, rewrite runtime records, call private methods or recover unrelated tasks.
Timeout stops use this same path. Persisted intent is still honoured before the
startup recovery sweep. No automatic paid replay or source/human decision.

Verification must traverse the actual Harness, BackgroundJobs and Atlas HTTP
adapter: twelve extraction batches, first four successful, fifth receives a
temporary upstream response then suspends, pause/resume offers explicit recovery,
upstream recovery plus authorized retry completes the original twelve batches
without replaying the first four. Synthetic upstream validates protocol and
control flow only; production fifth-batch cause/model quality remain unknown.

The longer HTTP recovery fixture also exposed a second post-extraction failure:
requirements Markdown trims cell edges on decode and strips carriage returns on
encode. Exact quotes with leading/trailing whitespace or CRLF consequently fail
their stored evidence digest after reload, while a just-saved summary can still
claim confirmation. Preserve boundary whitespace and CR using numeric entities
in the existing Markdown serialization, with ampersand escaping first and decoding
last so literal entity text remains literal. Keep the nine-column/schema1 format,
source checks and immutable originals unchanged. Test exact quote/digest roundtrip
and confirm reopened requirements through the complete HTTP recovery chain.
Previously lost whitespace is not guessed or silently rewritten on reads.

Preserve safe failure correlation at the real gateway boundary: typed plane,
validated error code, HTTP status, retryability and UUID request correlation only.
Keep these in bounded server failure logs and the transient suspension reason;
never raw upstream message/cause, prompts, source text, tokens or provider URL.
This prevents the former generic temporary-error conversion from destroying all
diagnostic distinction. It cannot reconstruct missing historical live errors.

Startup must also respect an ordinary user-paused W2 goal. Before the generic
recovery sweep, safely stop its linked interrupted/suspended tasks so a deployment
cannot silently restart model usage. Preserve human checkpoints (not interrupted)
and all outputs; the goal stays paused and explicit retry remains available.

## Continuation and failed-batch recovery (2026-12-01)

Owner reports the ordinary Continue button briefly enters running and returns
to waiting after about three seconds at batch5/12. Investigation confirms the
footer maps every nonrunning state to resume. Resume only unpauses nonterminal
jobs and skips error jobs, so unresolved job failures immediately block again.
It is not evidence of a new provider call or of the live fifth-batch root cause.

Use one state-derived primary action in the footer and Xiaoyu: settled error or
suspended current batch -> explicit retry of unfinished batch, settling timeout
-> inspect/wait, human/source decision -> inspect request, intentional ordinary
pause -> continue. Do not label failure recovery as Continue. Server-side generic
resume must reject unresolved linked failures before changing state or unpausing
anything. Retry uses the existing revision-bound decision endpoint and public
same-job recovery; only the failed step changes. Deduplicate old suspended and
failure incidents for that job after successful explicit retry, record actor and
intent, retain source/material requests, and resume a previously paused goal only
when that retry was explicitly submitted. Failure may incur AI usage; human
source choices still require their reason. Operational retry does not require
typing an invented business justification. No automatic paid replay.

Owner also rejects the full-production introductory card at the top of the page.
Do not render an unstarted goal card in either content or Xiaoyu. Keep the explicit
whole-flow start in the existing action area when no child goal is active; show
only actual active production progress, not repeated authorization instructions.
Current W2 recovery takes precedence over advertising a second goal. No endpoint,
storage schema, provider settings, credentials or original-file changes.

Root-cause acceptance is separate from recovery acceptance. Persist each actual
gateway failure's safe executionDiagnostic correlation in a private task-bound
runtime_auth_execution_failure record before propagating it, using existing
encrypted product-document storage. Read progress may expose only validated
plane/code/status/request UUID and a local Chinese explanation, never raw error
prose or source/token/URL fields. For old tasks, parse only the already-defined
safe bracket marker or anchored Atlas symbolic-code prefix; unrecognized legacy
errors remain unknown. Session expiry, entitlement/quota refusal, incomplete
model output, transport timeout and source-validation problems must not all read
as a provider outage. Historical original errors cannot be reconstructed from a
cancelled state. No live root-cause claim without actual task evidence.

The default server gateway owns this observation around both pinned-identity
authorization and the actual turn resolver. Clear the previous diagnostic before
each new turn so a recovered transient failure cannot be blamed for a later
unrelated failure. A diagnostic-storage failure never replaces the execution
error. Exercise this same composition with isolated identity/Atlas ports, rather
than testing only an injected gateway that bypasses authorization and retention.

The whole-production retry must use this same revision-bound child recovery when
analysis has failed; a generic child retry cannot bypass the new failure guard.
Only an explicit production retry chooses retry-job, preserving its actor and
goal scope. Ordinary resume never replays it. Completed child goals do not hide
the existing whole-production start action; paused/active children still block it.

## Visible execution diagnostics (2026-12-01)

Owner requests debugging information and a clear place to view it. Keep ordinary
Chinese progress/error summaries in the main workspace. Xiaoyu detailed progress
adds a collapsed Debug information entry with a copy action: current batch/task,
actual runner state, last gateway turn ID, authorization/calling/returned/failed
phase, start/phase-change timestamps, elapsed duration and safe failure correlation.
Show an explicit no-record message for legacy tasks; do not invent their history.

The same server executionGateway emits bounded structured lifecycle logs tagged
bid-execution and records the latest turn in an encrypted private task document.
Each turn has a new UUID; terminal events report the duration of that turn only.
An in-flight read may calculate current elapsed duration, but diagnostics never
change task activity timestamps, heartbeat, inactivity signature or timeout budget.
Calling means the product entered its AI adapter, not that the remote provider
acknowledged processing. Returned means a reply arrived, not business acceptance.
Only fixed enums, IDs, timestamps and safe failure metadata are copied or exposed;
never authorization data, URLs, source text, prompts or raw responses. Existing
document/export protections apply. Diagnostic persistence is best-effort and cannot
alter execution outcome; no new public route, credentials or deployment settings.

Cancelled-batch local acceptance must verify a new fifth-step task completes while
the old cancelled record and first four task/output identities remain unchanged.
It also exposed progress selection confusing source-verification jobs with
extraction jobs: both reference the same analysis manifest. Select extraction
progress only from jobs containing analyze_tender_batch steps; verification keeps
its own review job. Advancing review must not reset the saved extraction count.

## Live timeout diagnosis (2026-12-01)

Owner supplied the actual retried fifth task ti_5e6270d941134646b71408460836c389:
turn bf681665 started02:38:43, later turn f8741c2f started02:40:14 and failed
02:41:45 after90.1s with CALL_TIMEOUT. Owner did not stop it. This proves a real
retry and client timeout; it does not prove a permission denial or the remote
provider's cause. Product authorization succeeded before calling; Atlas token
exchange, request/response and decoding are still folded into that one phase.
The last call duration alone does not identify the later automatic cancellation.

Add observation at the existing Atlas adapter boundaries: token exchange,
request sent, response headers received, plus safe generated request UUID and
actual HTTP status. Propagate this through the existing TurnResolver diagnostic
callback without changing public routes or model protocol. Preserve UUID/phase
when a transport or body-read timeout is thrown. Keep the90s call/10s exchange
limits and existing retry contract; do not extend timeouts or lower batch size
without actual upstream evidence. Observer failures never affect execution.

Record safe task stop reason and time at existing product-owned cancellation
paths so automatic inactivity/production failure can be distinguished from an
explicit retry or restart pause. Do not change those stop rules or infer old
stop reasons. Expose these safe fields through existing progress/detail only.
Inspecting a running task opens task history without invoking the verification
review event, which accepts only pending verification checkpoints. Real business
review retains that separate event and its checkpoint validation.

## Route and payload correlation (2026-12-01)

The owner verified DeepSeek routes and supplied the operator view showing
chat/default and chat/extract primary deepseek-v4-flash. Treat that as routing
evidence; do not keep asking for the same configuration or silently change it.
The owner now authorizes systematic diagnosis, repair, testing and publication
while away. Preserve protected release gates and the original project/results.

Retain the actual capability, effective endpointCode and UTF-8 request byte count
in the existing private execution trace. This distinguishes extraction from its
independent verification, catches a deployment endpoint override, and measures
the actual serialized request without logging material. Validate symbolic IDs
and nonnegative safe integers before projection. Missing old fields stay absent.
No prompts, tokens, response bodies, endpoint URLs or identity data enter the
trace. Observations do not change the request, retry, timeout or job activity.

Check the real local HTTP boundary for one bounded extraction snapshot per call,
matching exactly the saved step context, rather than assuming a healthy simple
model probe establishes the real batch works. Keep initial 24,000-byte batch
budgets and completed batches. Actual live AI completion remains an independent
gate; public liveness and synthetic recovery cannot satisfy it.

## Confirmed late-success correction (2026-12-01)

Owner supplied the exact Atlas record for request
a3c6e67d-cccb-4c1c-883a-cc013be16086, task
ti_10edc3bd372b464d8c5ceb3e3ac2fed8: success, deepseek-v4-flash,
137437ms and42046 total tokens. The matching product turn aborted after90.1s.
The screenshot also shows two same-task successes at139700ms and174199ms.
This is evidence of a product deadline mismatch and overlapping paid retries,
not proof of a provider-account refusal. Reported output-token counts are usage,
not proof that all tokens became visible JSON; reasoning breakdown is unknown.

Supersede the earlier instruction to retain90s: use one bounded240s deadline
for the complete nonstreaming Atlas call, including response-body consumption.
That covers the observed174.2s call with margin while remaining below the
documented300s public proxy idle limit and existing10-minute inactivity limit.
Keep token exchange10s and model routing/source/batch budgets unchanged.

A local Atlas request/body timeout or abort has an unknown upstream outcome.
It must not become TransientError and silently mint a new request UUID. Fail
the task once, retain correlation, and use the existing explicit same-job retry
after inspection. Identity exchange failures remain eligible for their bounded
retry because no model request was sent. Explicit Atlas retryable errors keep
their existing provider-declared behavior. No runtime-kernel changes are needed.

Update Chinese failure guidance to distinguish unknown remote outcome from a
confirmed rejected call. Do not invent model-specific request parameters or
alter central DeepSeek thinking configuration without the actual Atlas contract.
The observed large output usage remains a separate optimization question.
Tests must cover delayed success past the old deadline, full-body deadline,
exactly one model request for ambiguous timeout through the real Harness,
explicit recovery retaining the first four outputs, and genuine503 retries.

## Stream progress instead of a total-duration guess (2026-12-01)

Owner rejected the240s approach before publication: any longer healthy task
would hit the same artificial boundary. PR78 merged but NO v0.3.26 tag was cut;
v0.3.25 remains live. This section supersedes the proposed task-call total limit.

The actual Atlas repository is vxture-foundation/vxture-atlas, not vxture.
Verified authoritative source854e3fd9c40420ec4beeb1762e9cbfdd22b453d0:
docs/20-specs/10-http-surface.md, service/src/types/runtime.types.ts and
service/src/runtime/runtime.controller.ts. POST/v1/chat with stream:true emits
SSE data JSON: text/reasoning deltas, complete tool_call, done metadata and
typed error. A final data:[DONE] closes a successful stream. Done carries the
resolved model, usage and full opaque reasoning envelope. Omit timeoutMs:
Atlas explicitly defines omitted as no total deadline for streaming. Streaming
client disconnect cancels Atlas's upstream through its existing abort signal.

Runtime task/verification calls use that stream and add NO elapsed-total timer.
Reset a120s inactivity timer only for nonempty valid text/reasoning deltas or
a valid tool_call; comments, empty events, partial network bytes and page polls
are not model progress. Complete silence fails once with the retained request
UUID; never automatically repay an ambiguous timeout/abort. Keep a bounded
header/first-output wait using that same inactivity guard. Generic debug chat's
one-shot interface remains separate and bounded; do not silently downgrade a
failed task stream to another paid JSON call.

Accumulate body text/tools privately and accept it only after valid done plus
[DONE], followed by existing output/verification validation. Preserve the full
done.reasoning object for tool continuation; never merge reasoning deltas into
business content or reveal raw reasoning in progress/logs. Bound untrusted SSE
frame/result memory with explicit failure, not truncation or silent completion.

Existing traces retain only counts, last real-data time and activity kind. Persist
progress at most once per2s plus phase/terminal transitions; per-token data never
becomes a log or document. The existing10-minute batch watchdog may reset only
from those server-observed activity counts/timestamps, never elapsed display,
polls or header heartbeat. Wire user cancellation through the existing task
cancel state to AbortController so both the product reader and Atlas stop.

Acceptance: a live local stream crosses240s while real deltas continue without
abort; inactivity expires despite heartbeats/empty frames; split UTF-8/SSE,
reasoning/tools/opaque envelope, error/missing done, actual cancellation and
first-four recovery pass. Main/detailed UI shows real received progress rather
than an assumed spinner. Do not change model routes/thinking, credentials,
platform source, original materials or completed results.

Owner additionally requires visible character feedback in the actual work page.
Show received body characters, separately counted thinking characters and the
last genuine data timestamp in both main workspace and Xiaoyu detail. State
labels distinguish thinking/generation/verification and settled output. Use
Unicode code-point counts, not byte length or a model-completion percentage.
No raw chain of thought is displayed. Remove the spinning mark while real
stream activity is present; terminal validation, not character count, completes
a batch. Intermediate text remains private until validation succeeds.

Whole-production progress uses the same safe counts for planning, evidence,
writing and review. Its inactivity signature must explicitly select stable
task state/count/time, not serialize an elapsed-duration trace. Analysis keeps
its existing dedicated activity card to avoid duplicate counters on one page.

## Stream interruption and page-independent execution (2026-12-01)

v0.3.26 is live at db56ca53 with protected deployment46564611523. Owner evidence
proves extraction advanced past batches5/6 and reached source verification.
An earlier verification task failed with raw `terminated`. The latest supplied
record is a manually resumed batch6, ti_1d96f8fc26494377b71601dc6b461874,
request09e3dc81-e281-41fb-a72d-9ebf7eff394e, receiving real reasoning at11:49:04.
The owner navigated to the home cards between operations. This does not prove
navigation caused failure or that the resumed task finished.

Investigate route unmount and home progress separately from server execution.
Read polling may stop on navigation, but jobs and model streams must continue
without an execution page. Test through the real server driver, including no
browser polling. A native fetch/socket failure must retain safe Atlas-plane
correlation and a Chinese explanation. Never adopt a partial stream or
automatically replay an ambiguous dispatched request. Explicit retry must keep
all extraction results and earlier completed source-verification steps.

Keep source quotations and historical records exact. Future AI explanatory
fields use Simplified Chinese while IDs, enums, JSON keys and source quotations
remain unchanged. Present legacy exact `terminated` as an interrupted response,
without claiming a particular network cause. Raw provider errors stay private.
Original-document doubts remain human requests, separate from transport faults.

## Relationship planning with compact evidence (2026-12-01)

Owner authorizes handling the stopped phase5 and its pending requests. Actual
screenshots confirm extraction12/12 and source verification17/17 completed,
but no relationship task started; exact live controller error remains unknown.
Browser control and ordinary SSH reads are unavailable. Do not fabricate live
decisions or claim that a reproduced capacity defect proves the live cause.

Replace repeated full-evidence relationship manifests with schema2: canonical
groups stored once, each pair represented by its indices. Keep existing14KB
item/18KB group and900KB document bounds; do not truncate or omit any pair.
The eight-group cap is an artifact of expanding all inputs into one saved job.
Create sequential bounded job pages with at most80 steps and at most800KB
serialized request metadata per page, below the existing1MiB document limit.
Each model turn still gets the complete same group pair, no larger prompt.
Persist deterministic page identities and exact input digests. Resume the
current page; completed pages/results are immutable and are never replayed.
Pause/cancel/recovery and whole-production ownership include every page job.
Aggregate progress across all pages; do not mark complete before every pair
passes the existing independent verification and output coverage validation.

Existing schema1 plans/jobs remain supported with their original identifiers,
contexts and result bindings. A changed digest invalidates the plan through
the existing source-change path. Capacity errors retain safe counts/symbols
and Chinese guidance; source materials, original quotations and human doubts
remain unchanged. Safe controller diagnostics expose no raw provider prose.

Acceptance includes a long262-row fixture rejected by the old repeated plan,
all-pair coverage, serialized document/job/context bounds, actual Harness page
execution, current-page retry/restart preserving prior tasks/bytes, legacy
in-flight compatibility and cross-page pause/cancel. Publication is still held
until explicit release authorization; completing local repair is authorized.

Owner then reports sending only 'continue execution', after which progress is
0/0 and the main tender row displays excluded. Existing generic chat has no
mutation tools and that phrase does not match tenderIntent, so causality is
unknown; do not claim AI excluded it. The product does expose file-wide exclude
on ordinary source doubts, including the main tender, which violates the
one-project/one-main-source rule. Reject main-file exclusion server-side and
omit that choice from live request presentation. Explicit resume may restore
an excluded main file only when its immutable ID/hash still matches current
project basis, recording the owner command and re-opening its obsolete doubts.
Reuse saved reading/extraction/review identities; never re-upload or replay.
Generic scoped continue must resolve an existing goal deterministically or
explain ambiguity, not merely generate an answer pretending to have acted.

## Legacy project task compatibility and repeated controller failures (2026-12-01)

Registered before code after authenticated live diagnosis. v0.3.27 is deployed
at7173420d (run46595890775); the same immutable main PDF is restored with12/12
extraction and17/17 source review intact. The saved run explicitly reports
Task not declared by this product. Its1.17.2 project snapshot lacks
reconcile_tender_requirements;33 tasks are settled. The253-pair compact plan
exists but no relation job started. A resolved global failure ID was reused,
leaving the new incident hidden and causing repeated controller attempts.

Use the existing ProjectRuntime.upgradeProject API, not direct storage/DDL.
Before creating a job needing missing current task declarations, supplement
only the requested missing tasks and their missing context types from the
installed contract. Preserve all prior task definitions, policies and evidence.
Use product contract1.17.3. Refuse newer/unknown conflicting declarations,
archived projects, unsettled tasks and any unfinished/retryable job. Never
change an active job's contract binding or replay paid work. Existing tender
goals whose policy exactly matches the current contract with only the former
1.17.2 version retain that exact policy/digest and all saved plan/task IDs.
Any semantic contract change still invalidates through the existing policy rule.

A repeated global controller failure reopens its current card, retains the
prior resolution in history, refreshes the safe code/detail, and stops further
scheduler attempts until an explicit continuation. Migrate the live legacy
waiting/error/resolved-card combination once through the same rule. Success
clears stale error diagnostics. Chinese missing-task/upgrade-blocked guidance
must distinguish this pre-model failure from model or permission failure.

Acceptance: reproduce the exact old project snapshot, complete earlier source
jobs, restart on the new host, then run relationship review through real Harness
without replaying prior task/result bytes. Refuse upgrades with pending jobs or
unsettled tasks, preserve old definitions, test conflicting and current snapshots,
and test recurrent failures/history/no-repeat behavior. Keep the existing five
checks, Sonar, Writer/image checks and production reviewer gate. Live recovery
remains separate from synthetic software checks and source-doubt decisions.

## Q2 AI protocol and source-evidence reliability (2026-12-01)

Owner-approved batch360 covers protocol, historical evidence replay, independent
verification and measured scale baselines. Source-exception policy v2 requires
an independently cited lot heading or explicit common rule for a scope decision,
plus a distinct disputed-clause quotation. Both are matched to original units;
a later heading cannot govern an earlier clause. A heading must identify the
disposition's lot relative to the configured response scope. Quotation repair
alone cannot change scope or exclude a clause. Known conflicting obligations
and incomplete image/text evidence cannot be waived automatically. Typed
independent semantic verification is still mandatory; matching words alone do
not prove support. Unrecognized or missing scope evidence remains unresolved.

New decisions retain v2 policy, actor, immutable quotations and scope basis.
Old pending v1 review plans are blocked before inference; historical completed
documents are not rewritten. Existing explicit review retry creates a new plan.
No bulk acceptance or automatic live-data migration is part of this batch.

Malformed UTF-8 is a typed non-retryable protocol error. Explicit upstream
refusals retain the locally generated request identity when the upstream omits
it. Continuous meaningful reasoning/text uses inactivity, never total duration;
partial output and unknown remote results cannot become acceptance or silent
paid replay. Private reasoning is absent from progress and evidence.

New source-review plans order historical candidates by original segment position
to avoid storing the same source pages in many interleaved batches. This changes
neither candidate IDs/text nor any saved old job. Relationship review still
examines every group pair. CI retains a synthetic 89-page/634-candidate planning
baseline and local HTTP metrics; these do not claim live model quality or cost.
## Q1 execution recovery and shared status (2026-12-01)

Owner-approved batch350 defines the state/action matrix before implementation.
Whole production must report an actionable blocked state when its child is
cancelled. Explicit restart creates a linked goal and preserves the cancelled
snapshot, original files and exact completed results. It must settle old calls
and activate the current response scope before dispatch. Residual jobs may carry
independently verified completed steps through product-owned mappings; public
runtime job/task state is immutable. Repeated commands use durable recovery intent.
Whole-flow and phase progress share aggregated page counts and distinguish pending
automatic review from active execution. No new runtime contract or scheduler is
introduced. Q1 is held for software acceptance and separate publication approval.
