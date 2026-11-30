# Project tender sources and immutable original browsing

Registered before implementation2026-11-30, batch330 approved F1-F4. Publication
requires a later explicit owner approval. Reuse encrypted workspace/project
stores; no SQL/environment/credential change. Do not modify installed RUYIN.

## Ownership and compatibility

A workspace library record runtime_auth_sources_{rootId} owns schema1 source
entries, one mainSourceId, sticky first-confirmation lock and append-only command
receipts/history. Entries refer to immutable original bytes in their actual
project/version store (ownerId,fileId,hash,name,bytes,mediaType,addedAt), source
role/timestamp/provenance and optional relationship. Existing byte locations are
not moved. All versions resolve the same project main. Legacy differing main
hashes or missing/ambiguous roles remain readable as conflicts; never choose one
silently. Unknown originals are protected conservatively.

bid_source_adoption is version-owned schema1 exact source/hash references and
revision. Uploading does not adopt. Old versions without a snapshot infer their
existing local originals; a new version explicitly inherits its source version
snapshot. Frozen delivery prevents changing adoption. Replacing an unlocked main
appends an original and switches the project reference while retaining history.
First confirmed effective requirements (including automatic W2 acceptance) lock
the project; observed legacy confirmations and approval also imply a lock.
Revoking confirmation never unlocks. No version-level main override is accepted.

## API and guards

GET /api/workbench/projects/{id}/sources returns project sources, version adoption,
lock/conflicts and view links without creating jobs/writes. GET /sources/{sourceId}
returns source metadata; /file streams the original; /preview returns an original
PDF, a safe Word-to-PDF derived cache, or Markdown. Checks require both requested
version membership and actual owning store membership in the same project.
POST /sources uses typed action upload/replace-main/adopt with command UUID,
project revision, version adoption revision and explicit payload/reason. Repeated
requests are idempotent and changed command payloads are rejected. Mutations are
serialized across the project group through the existing configuration lane.
Adoption runs under the target project mutation lane and refuses active/uncertain
jobs or dirty source handoff. It produces an impact report before confirmation.
Existing file, version-configuration, branch, requirement and task inputs enforce
the same rules. Generic DELETE cannot remove an external original. Direct writes
cannot forge adoption, confirmations or source history. Same-hash duplicates do
not create a second active main; new clarifications do not silently apply.

The frozen source set participates in W2/W3/writing/review/delivery validity.
Requirements from removed or changed evidence become pending verification;
unchanged text, chapter identity and all historic outputs remain intact.
The reader never invokes the AI gateway or edits the original. Preview conversion
uses a bounded fixed server process, validates OOXML, blocks external resources
and stores only derived caches; originals retain their initial hash. Cache has a
bounded lifetime and shared size/concurrency limits, scoped authorization before
each read. Old render engines cannot safely enforce new immutability: rollback
requires a compatible guard build, not an unmodified older release.

## Presentation

Project summary -> tender sources -> compilation versions. Existing DS headers,
one content scroller, global assistant and independent navigation remain. Source
list/reader are shared by project overview, version configuration and all six
stages; no inline file editing. Read-only Next reader route and contextual reading
retain stage/selection and dirty-navigation protections. Original and parsed
source positions are distinct. Narrow screens expand reading without stacked
drawers. Source relationships/adoption are managed in the shared version materials
configuration, separately from the read-only original view.

## Recoverable changes and source decisions

Source commands save a write-ahead pending record before version adoption or plan
changes. Deterministic copies and document compare-and-set effects resume after
an interrupted response; downstream work refuses an incomplete change. Completed
receipts pin the exact command body, and reject a reused UUID with another body.
Source provenance/relationship corrections use qualify: append a dated actor/reason
record while preserving the original entry and bytes. Each version pins its adopted
qualification; new records require explicit adoption and review. Generic workspace
uploads are explicitly internal reference files, distinct from external sources.

Read-only legacy inventory exposes unknown-purpose originals conservatively and
blocks guessing their ownership. PDF.js local CMaps, standard fonts and WASM share
the locked worker version; no external PDF/editor service is required. Linux CI
checks actual DOCX preview, including Chinese/table/image/header/footer/landscape,
and rejects macros, external resources and active fields. Browser geometry and real
project acceptance remain separate from synthetic runtime or DOM regressions.

## Owner correction: reuse the existing document presentation (2026-11-30)

The owner rejected the free-form source list and independent reader chrome.
Source rows must use the existing DS table/title-cell layout with separate
file, purpose, adoption, provenance and action columns. Project headings use
ProposalSectionHeading, as the adjacent summary/version sections do.
Extract the established ResourceDocumentPage frame into one shared DocumentPage;
both resource and tender original routes use OriginalFile and the same frame,
toolbar portal, focus mode, status and scrolling. Source metadata is an on-demand
header action, not another permanent row. DOCX sources use the existing derived
PDF endpoint through a read-only FileAccess preview port; no Office editing or
iframe is introduced. Remove the duplicate source reader/list CSS. Original
ownership, immutable bytes, provenance and adoption semantics remain unchanged.

## Follow-up presentation audit (2026-11-30)

Owner requested the same reuse audit across other pages. Fix the remaining old
version materials/results lists, generic runtime file panel, manual resource-type
table and unframed export PDF. A shared FileTable retains the existing DS title,
index/selection, compact rows and action column; source rows adapt its metadata.
Version materials project the source adoption plus readonly internal/library
references, and open the common DocumentPage/OriginalFile reader. Editing stays
in shared version configuration. Export uses DocumentPage for its embedded PDF
preview; chapter candidates and source excerpts stay contextual content. Settings
use DS Table/DetailList without changing permissions or business operations.
No publication, schema or production-data changes are included.

The same FileTable also replaces the setup's remaining staged-file list, retaining
local removal of unsaved inputs and pinned-selection removal in configuration.
It does not add delete/edit commands to the readonly source or context views.

## Owner correction: project source management entry (2026-11-30)

The overview source-management action opens project settings, never version
configuration. Project settings render the shared source library with project
scope: append attachments/clarifications, qualify provenance and replace the
main before its first effective confirmation. No per-version adoption control
appears there. Version configuration owns adoption only and links back to project
settings for external uploads; originals remain immutable and locked mains direct
the user to a new bid project. Reuse the existing source commands and reader.
The three overview sections use one compact heading-to-content gap and section
spacing; remove compounded gaps from source layout without changing page width.

## Owner correction: same project-page order and heading rhythm (2026-11-30)

Create and edit remain modes of ProposalSetupPage. Project settings must display
tender originals before project information, matching creation. Keep source
commands outside the metadata form but place the source slot before it. Remove
the redundant edit-only explanation and project-information scope subtitle.
Both modes use the same DS heading, page spacing and icon alignment; heading to
content uses space-xs (8px by default) without combining margin and flex gap;
section separation uses space-lg (24px by default) without stacked bottom
padding/margins. No new page,
backend route, schema or publication is required.

## Owner correction: structural reuse, not reordered branches (2026-11-30)

The common outer ProposalSetupPage alone is insufficient. Creation still had a
private tender card/dialog while editing used SourceLibrary and an inline upload
card. Consolidate the actual presentation: TenderSection owns the DS heading and
section geometry for both modes; both file states use FileTable. FileUploadDialog
owns selection, EmptyState, errors, busy protection and footer for creation,
reference uploads and source management. Creation supplies staged file/extraction
handlers; editing supplies persisted source commands/qualification metadata and
lock rules. Metadata remains in the existing shared project form. Remove the old
private creation file card/dialog and inline source upload card rather than
keeping parallel render paths. Preserve tenant/source/confirmation and draft
boundaries; no new page, API, credentials or publication.

## Owner interaction rule: full-item links (2026-11-30)

Important navigation, table/card titles and action links never use text underline.
Only links embedded in prose may be underlined (Markdown document content or an
explicit inline-link marker). Workflow stage identity, state and recorded timing
form one full-width anchor with row hover, current-page and keyboard-focus
feedback. Keep href/modifier-click semantics, time tooltips, collapsed targets
and dirty-navigation guards. Remove the bare global anchor hover underline and
standalone reference-title underline; document prose retains its affordance.
This owner UI rule applies to Web and shared native presentation; no DS fork,
backend or publication change.
