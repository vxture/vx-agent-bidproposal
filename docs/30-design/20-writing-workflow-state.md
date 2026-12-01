# Writing workflow current-state projection

## Owner correction,2026-11-29

The owner rejects the Web iframe integration and authorizes its correction in W1.
This section supersedes the Common Web frame section below, retained as an
implementation record. Web workflow uses Next15 App Router nested routes and
React/DS components in the same document. A version-scoped persistent layout
owns navigation, status, assistant visibility and dirty guards. Stage content
changes without replacing the application shell. Old hash workflow links redirect
to the new routes. Existing business sessions, checkpoints and data formats stay
authoritative. No document copying, iframe, postMessage control mirror, shadow
root, font injection or imperative legacy UI mount is an acceptable Web renderer.
Native packaging can retain its existing adapter until its separate acceptance.

Routes: /projects/{projectId}/versions/{versionId}/{stage}, stage is one of the
six existing IDs. The layout verifies root/version association through the
authorized compilation API before reading version content. React content uses
the existing authenticated runtime endpoints; server authorization stays intact.
The renderer owns component state and cleanup, passes explicit callbacks to
business sessions and uses DS drawers for supporting details. Background work
survives navigation in saved jobs, rather than keeping hidden page renderers alive.
W1 acceptance and release remain pending after this architectural correction.

W1 is owner-approved on2026-11-29 under batch280. Acceptance and publication
remain separate gates. This extends the accepted version configuration boundary.

## Shared read-only verdict

`@bidproposal/workbench/workflow-status` inspects the same saved version sources
for Web navigation, the current-stage frame, project collections and version
overviews. It reuses Requirements source validation, PlanSession coverage checks,
ReviewSession result validation and DeliverySession snapshot comparison.

Reads are memoized within one inspection. Non-GET calls are forbidden. A missing
background job is never recreated by inspection. Unavailable/invalid sources
produce a non-green verdict and a retry entry, without changing saved content.
Version scoping and authorization remain in the existing environment adapters.

`bid_workflow` remains the historical milestone format. A restarted stage retains
previous start/completion pairs in its optional `attempts` array; legacy readers
ignore this additive field. Viewing does not invent
start/completion timestamps. The current projection exposes valid/stale/reason,
pending counts, reportReady, source-target links and the recommended stage.
Only currently valid artifacts contribute to completedStages. Historic completion
times remain available separately and are not proof of current validity.

Dependencies: requirements -> confirmed plan -> accepted chapter text -> current
review -> current render. Delivery settings invalidate render comparison only.
Review generation and remaining findings are separate facts; a generated report
with outstanding findings does not mark the stage complete. Existing files stay
readable as historical/draft output. W5/W6 own richer resolution and delivery
confirmation semantics; W1 does not fabricate those records.

## Common Web frame

The React host uses existing DS section heading, badge and32px buttons for each
stage. Its common footer retains the content container's horizontal padding.
The shared iframe keeps the original business handlers. An explicit shell=1
transport mirrors an allowlisted set of actual controls to the host. Actions are
accepted only from the same-origin parent and only for the selected stage;
disabled/hidden controls cannot execute through the bridge. A handshake hides
duplicate iframe controls only after the host is listening. Other environments
keep their existing controls and use the same read-only state evaluator.

Messages are `bid.presentation` (projectId, section, optional schemaVersion1
status, controls) and `bid.workflow-action` (allowlisted control id). They carry
no identity credentials and do not add service endpoints. The existing collection
and overview record fields now represent current progress; recordedAt remains
historical, not the time of inspection. No SQL or document schema migration.

The saved last-view location is retained. The common frame suggests the next
required action without changing the route automatically. Six stages remain
freely viewable; actions continue enforcing their business prerequisites.

## Q3 browser acceptance (2026-12-01)

The current Web surface is the direct Next15 App Router/React/DS application;
the retired iframe bridge above is historical and is not an implementation path.
Q3 starts the actual application with signed local OIDC and isolated platform/
Atlas fixtures, retaining server scheduling and file engines. Linux runs real
Redis and Writer; Windows records its missing Writer capability explicitly.

Long-lived runtime hosts may outlive a Next development module generation.
Application errors crossing that boundary must retain their typed status/code
using a non-JSON, process-global symbol brand plus strict field validation, not
only a generation-specific constructor identity. Ordinary/untrusted JSON error
objects remain generic failures. Failed progress reads retain the last accepted
snapshot and visibly explain its staleness; successful reads clear that reason.
No new product route, request/response shape or test authentication switch.
When a paused analysis contains an explicitly retryable stopped batch, the
existing production recovery descriptor advertises action `retry` and its model
usage consequence. Plain resume remains blocked. The parent and assistant use
that same descriptor, and retry keeps completed records rather than restarting.
Responsive observation attaches when an asynchronously gated workspace actually
mounts, and reattaches when its region changes. Narrow navigation collapses and
the assistant becomes a modal drawer with existing focus management; no second
page layout is introduced.
Before the host's generic interrupted-task recovery, an interrupted executing,
verifying or suspended task is stopped with
`startup_interrupted`. The upstream outcome is unknown: no automatic replay is
allowed. Existing explicit residual/retry controls own continuation. Completed
task/output records are unchanged, and the original request correlation remains
available for reconciliation. This policy belongs to the product host, not a
change to the shared runtime/kernel recovery policy.

Q4 transport closure: product stream consumption observes cancellation directly,
checks it before accepting results and requests reader cleanup without waiting
for an unbounded network cleanup promise. Local cancellation can finish while
the upstream outcome remains unknown; it never proves provider-side cancellation.
