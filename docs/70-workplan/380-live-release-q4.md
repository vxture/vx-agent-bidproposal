# Q4 - Publication and small real-source acceptance

Owner started Q4 on2026-12-02 and selected the22,527-byte local inquiry DOCX
`D:\stonesomker\OneDrive\询价函-项目服务平台大模型调试实施开发服务采购.docx`
for a separate acceptance project, with minimal model usage. The Qinling project
is outside this run: preserve its original file, completed work and paused state.

## Release and acceptance

Release consolidated Q1-Q3 through draft PR87, exact head01caa3c5. Final CI
46686032246:712 tests and4 browser cases, five required contexts, Sonar,
standalone/API smoke and real Writer/download checks all green. Squash via PR,
verify the new main SHA's checks, then tag v0.3.30 through the existing protected
production workflow. Keep the reviewer gate and all credentials unchanged.
Qinling was visually confirmed paused/cancelled before publication; no active
model call was shown. Do not resume it.

Read the selected source once, upload the immutable original to an explicitly
named small acceptance project, use source-based scope and a concise response
budget. AI drives the actual six-stage workflow; only missing company facts or
substantive decisions require human input. Do not invent qualifications, price,
signatures or delivery acceptance. Avoid replaying completed calls. Record task
correlations/progress only as needed to diagnose actual stalls. Download DOCX/PDF
through the product and verify readable content, source requirements, template/
fields, chapters, TOC/page numbers and rendering. Do not upload private source
or generated business files to the public Git repository.

The small-file run replaces live Qinling recovery for this acceptance. Unresolved
source decisions or missing facts must be reported honestly; software fixture
success is distinct from real-model quality. Preserve rollback v0.3.29.

## Pre-publication regression

Main50dfe1c passed the required checks, but browser-delivery46692402157 exposed
an intermittent stop that stayed executing after production_pause. Trace stayed
streaming with no terminal callback. The stream reader must explicitly observe
the caller signal and must never await unbounded transport cleanup when returning
a cancelled call. Cancellation remains an unknown upstream outcome and does not
authorize automatic replay. Add an uncooperative-stream regression and repeat the
actual browser cancellation path before publication. No deployed code changed.

The stream abort regression and all 14 Atlas stream tests pass locally. The
selected source is readable DOCX. Its summary scoring split (40/30/30) disagrees
with the detailed tables (20/50/30); real acceptance must surface that source
decision rather than silently rewrite it. Supplier identity, qualifications,
price and signatures remain user-provided facts. Real model calls have not
started in this checkout's Q4 run.

## Q4 table evidence follow-up

Read-only inspection of the selected DOCX found four tables with no gridSpan or
vMerge entries. The canonical reader currently adds merged-table-grid-needs-review
to every DOCX table. The product keeps that raw extraction warning, but its AI
context currently drops the reader's original cell-position/anchor metadata.

Carry exact cell anchors and an evidence-derived merged/unmerged/unknown summary
into new extraction contexts and source exception plans. Existing paid extraction
and verification records remain unchanged; a future targeted review can hydrate
anchors from the same immutable reading units. Do not edit the mirrored reader,
shared packages or originals. Keep missing/ambiguous anchors unknown, all raw
warnings, source flags and strict quotation checks. Bound the added context by
the existing byte budgets. Deterministic regressions must cover plain tables,
actual merges, incomplete anchors and hydration of old saved segment plans.

## Live acceptance and read-only fault replay

v0.3.30 / main94b33a01 was published through PR88 and protected deployment
46699906143. Main46698858177 passed713 tests and four actual browser cases.
The separate small-source run passed upload, ten-page original preview, two
extraction batches and two source-verification batches. It then produced six
REVIEW_VALIDATION_FAILED issues and six REVIEW_REJECTED issues. The owner asked
to continue diagnosis. The run is paused; preserve all paid outputs. No automatic
replay, large-file calls or Qinling changes are authorized by this diagnostic.

Implement typed source-result validation diagnostics, a read-only replay of
saved verified results in the existing authenticated tender view, retained safe
independent-verdict reasons, and truthful settled/paused operation projection.
Replay must never write business state or invoke AI. Preserve private operation
documents and project access controls. Add deterministic regressions for exact
failure locations, no-replay reads, refusal reasons and paused operations. Use
the deployed diagnostic to identify the real failed check before changing its
acceptance rule. No private source/model output belongs in the public repository.

Owner decided the test draft follows detailed scores20/50/30 while retaining the
original40/30/30 conflict explicitly. This is a draft decision, not a change to
the external original or permission to invent missing supplier facts.

## Independent exception-verdict contract

The generic verification system prompt rejects unresolved missing evidence and
material conflicts, while exception-review constraints explicitly allow a human
disposition that preserves them. For tender_exception_check only, independently
judge whether each disposition is justified, including a correct human result.
Reject unsupported automatic resolutions, invented facts and waived conflicts.
All final-production/source-coverage verification retains its stricter admission
rule. This resolves the instruction conflict; it does not certify the old
negative verdict's reason, which was not retained, or authorize a paid retry.

Deployed v0.3.31 replay confirmed the first failed group had a saved, independently
verified output but failed local disposition shape validation on its first issue.
The second group's saved output failed reference validation on a blank paragraph.
Add allowlisted field/count details so shape limits and empty quotations are
distinguishable without exporting text. Make existing limits and the already
supported empty reference list for human dispositions explicit in the prompt.
No acceptance threshold, genuine conflict or quote-matching rule is relaxed.
Run the same deterministic result/source validation before independent AI
verification, retaining the generation even when invalid. A malformed generation
must consume no verifier call. Both local and independent acceptance remain
required, followed by the existing current-source check before adoption.
