# Template and knowledge file workbench

## Confirmed scope

Improve template management and knowledge resources first, using one shared
file workbench. DOCX/XLSX/PPTX use the existing ONLYOFFICE service; PDF uses
PDF.js; Markdown uses ReactMarkdown/remark-gfm rendering and a source editor;
PNG/JPEG/WebP/GIF use the shared image viewer. No additional format containers.

## Delivery sequence

1. Shared format allowlist and original-file retrieval. Preserve immutable
   versions and source download regardless of extraction success.
2. Replace extracted-text-only viewing with a full-size file workspace:
   title/version/actions at top, preview center, optional details panel. Use DS
   controls and page structure. Both collections invoke the same component.
3. Image: fit/original size, zoom/pan, rotation, download; GIF play/pause with
   static fallback. PDF: pages, thumbnails, search, zoom and download. Markdown:
   source/preview/split, editing, dirty-state protection and versioned save.
4. Office: view/edit session, load/error/retry, final-save new version, reopen
   verification. XLSX formulas/charts and PPTX layout receive separate checks.
5. Upload intake: drop/select, format/size validation, progress/cancel/retry,
   version conflict handling. Upload state and AI extraction state are distinct.

## Existing boundary requiring implementation

The published runtime ProductLibrary accepts only PDF/DOCX/MD and immediately
starts extraction. Do not merely expand the browser input: images/XLSX/PPTX
must retain original bytes and versions without pretending extraction support.
Implement a compatible product adapter or obtain a runtime package extension;
never modify installed dependencies. Current upload limit remains 20 MiB until
backend storage and edge limits are deliberately changed together.

## Acceptance

Actual file rendering and edit/save/reopen, not only HTTP success. Keep prior
versions intact. Test foreign workspace, expired sessions, stale versions,
oversized and mismatched files, viewer failure and unsaved navigation. Never
send private files to public conversion services. Office preview acceptance
does not establish production callback acceptance.

## UI

Same geometry and actions across template/knowledge cards. Collection header
uses DS ViewHeader; search/filter/view switch stay in the toolbar. File type,
version and update time are primary metadata. Extraction status belongs to
management details and does not block viewing the original file.

## Management implementation 2026-11-27

Resource display name/type are durable metadata, independent of immutable
version filenames. PATCH requires stored revision and records actor/before/after.
Types remain inside the original collection. New-version import requires latest
version and metadata revision; it retains display name and previous file hashes.
Upload intake now selects first, confirms explicitly, and retains errors/retry.
Card/list/detail expose edit-information and upload-version actions separately.

Product adapter stores images/XLSX/PPTX as original versions without claiming AI
extraction. Image signatures and upload byte limits are validated. Existing
PDF/DOCX/MD extraction remains available; reference is retained as a legacy type.
The Web host supplies authenticated Blob retrieval and Office session callbacks.
Original viewer is separate from parsed text. PDF currently uses browser PDF
viewing, not the planned PDF.js controls; Markdown source/preview is read-only
until editing and dirty-state save handling land. Office backend is not yet
configured/deployed for product saves. Native adapter parity and browser QA are
still pending. Do not label this entire workbench production-complete.

## Approved HTML alignment (2026-11-27)

Implement the approved information and version pages locally: shared DS tabs,
form and table, upload initiated only through a DS dialog, pending upload status
at the top of the version tab and result feedback. No synthetic upload percent.
Reading space modes preserve the header for content expansion and hide it for
focus. Format-specific pagination controls remain owned by the actual viewer.
## HTML reconciliation follow-up

The first local preview was not equivalent to the approved design: it replaced
Office bytes with extracted Markdown, left the preview AI trigger disconnected,
and omitted the reading controls. Reconcile these before claiming acceptance.
PDF now uses the pinned PDF.js renderer and bundled matching worker; continuous
pages, four layout options and current-page navigation operate on real pages.
Office viewing obtains a read-only signed session automatically. Editing remains
an explicit action and is hidden for historical versions. Do not fabricate
Office pagination in the outer shell: the Office viewer owns that operation.

## Whole-page content width (2026-11-27)

Apply the DS ContentWidthContainer to the resource page frame as a whole, including
its heading, tabs and panels. Default preferences retain 1200 / 1536 / 1920 caps.
Only expanded/focused reading lifts the cap; it must not unmount the reader.
Do not show an empty version picker when there are no original files. Represent
missing files as a purposeful empty state with an upload action, and use the
original-file adapter only for versions that actually exist.

## Information browse/edit states (2026-11-27)

The information panel is left-aligned within the shared 1536 default page frame,
with a 1440 inner ceiling. Retain two columns when space permits. Default to
read-only data; Edit opens the form with Save and Abandon actions. Save success
returns to browse state; failures preserve the draft; Abandon restores persisted
values without a request. All three navigation tabs use 14px / 600 typography.

The 1536/1440 rule applies to the entire resource page: default outer cap 1536
includes two 48px gutters, leaving 1440 for the heading, navigation and every
panel. Responsive gutters shrink on smaller widths. Version history must not
add a second centered container or extra horizontal inset. Expanded/focused
reading alone removes the shared cap and gutters.

## Complete resource metadata (2026-11-27)

Keep the Edit action ghost. Support description (1000 characters), usage notes
(2000), and up to ten tags (24 each) alongside name/category. Persist validated
metadata with revision checks and audit history; preserve it through uploads and
Office saves. The host supplies organization/workspace display names. New uploads
record the verified creator/updater; historical missing identities stay unknown.
The read-only panel shows record timestamps and file version details from data.

## Separate details and document pages (2026-11-27)

Supersedes the resource Tabs layout. A single constrained details page displays
resource information and version history as two stacked sections. Open actions
navigate to a document route (/file/<version> within the resource hash route),
with browser Back support. This route defaults to full content width, preserves
the global header and AI toggle, and supports focus mode hiding header chrome.
Focus changes do not remount the actual reader. The format-specific reader owns
zoom and page layout. Metadata drafts and detail scroll survive a reader visit.

All ownership and creation/update records belong in the left information column;
the right column contains only file artwork, version summary and Open actions.

Version history shares the information form's responsive left-column track.
Keep its table, separator and upload action within that column. Upload uses the
DS ghost button and aligns to the same trailing edge as the metadata Edit action.

## Public resource identity and information hierarchy (2026-11-27)

Internal UUIDs are never user-facing text or route labels. Allocate a persistent
workspace-scoped business number (TPL/DOC-date-sequence), allow validated unique
custom numbers, and show it first in Resource information. Add a short document
name used by resource cards and the document title. Preserve both through new
versions and Office saves. Use three consistent sections: resource information,
resource ownership, and version information; 14px base text. The right side uses
A4 artwork as the open action, without a duplicate read-file button. Usage notes
contain domain requirements only; never populate them with UI instructions.

Details use the DS ViewHeader divider (dashed), not a product solid border.
Remove the inner details scroller: heading and all three sections flow naturally;
only the whole page scrolls when needed. File readers retain their own document
scrolling. Business numbers are also used by resource navigation routes.

The detail cover reuses the very same ResourceArtwork and ResourcePreview as the
resource cards, including tenant short name, icon, short document title, category,
paper decoration, rules and seal. Only the A4 geometry differs. The ViewHeader
also uses resourceTitle, matching cards and the independent document page.

The original filename and version/size summary sit above the A4 cover, replacing
"Current file". Do not repeat that summary underneath the artwork.

## People and change sources (2026-11-27)

Creator/updater/uploader refer to verified user ids with display-name and avatar
snapshots. Their sources are separate fields (upload, local import, metadata
maintenance, Office edit, API import). Display the person first, then the source
in muted parentheses; never substitute an import mechanism for a person's name.
New versions retain the original creator and earlier version actors. Product
handlers obtain actors from the authenticated principal, never from upload input.

## Reference history and standard card (2026-11-27)

The right column uses the full ResourceVisualCard component with its normal
height, width 100% of the column, no A4 overrides. Below it, References is an
open vertical list (project/compilation name, responsible person, pinned resource
version, selectedAt timestamp, archive state). GET library/<id>/references
reverses existing runtime library pins across accessible project compilations;
unpinning removes a reference and replacing the resource never updates pinned
versions. No reference is fabricated for preview; an unreferenced resource is
shown as such. Project names navigate through the host's existing project route.

File identity and References are peer sections of Resource information,
Resource ownership and Version information: use h2 with the same 16px/600
heading style and spacing. File/version auxiliary text remains subordinate.

## Shared card insets (2026-11-27)

ResourceVisualCard owns one fixed 276px height everywhere: 184px artwork, 90px
footer and two 1px outer borders. Footer content uses 12px top, 16px sides and
16px bottom padding; title is 20px, actions 32px with an 8px gap. This explicitly
replaces DS CardFooter's assumption that the parent supplies bottom padding.
Only width adapts in home, collections and the detail aside. No page-specific
height or footer inset overrides are permitted for these shared cards.

Resource card metadata, both inner groups and every inline action control are
32px high in all surfaces, independent of DS density-derived button height.
The outer 276px card and footer insets stay shared and unchanged.

Shared resource status badges sit at the top-right of the card, above its artwork.
They do not occupy the footer title row or alter the fixed card/footer dimensions.

## Card artwork fits its container (2026-11-27)

Decorative paper layers are bounded by top/bottom insets inside the existing
184px preview, not 320px sheets cropped by overflow. The identity, two-line short
title, category, rules and small seal fit that height. The status uses an opaque
DS card background, foreground text and a border for contrast over paper layers.
Overall card height stays 276px in every context.

## Global resource card actions (2026-11-27)

Card artwork, title and blank space enter Resource details. The footer keeps
Open (DS primary button) / More at 32px, without a redundant Details action;
More uses a 32px box and 24px icon. Open
navigates to the card's immutable displayed version in view mode. Detail-page
cards omit self-navigation and the redundant Details action. Control clicks,
menu actions, text selection and pointer scrolling must never bubble into the
card navigation. Metadata edit/upload/version/reference shortcuts have explicit
destinations. Home, collection cards, list rows and detail cover share this rule.

Local implementation verified on 2026-11-27: Web and preview routes preserve the
displayed version. The shared reader requests a view session before an explicit
edit request. The preview's existing signed Office evaluation fixture still
grants edit rights; its view-only session needs re-signing at the service and is
not accepted as a read-only integration check. The local machine cannot resolve
the worker02 signing host. No service or credential settings were changed.
DS DropdownMenu shortcuts enter metadata editing, the upload dialog, version
information or reference records. Downloads read the displayed version's bytes.
The HTML kit includes the same shared cover/action example at
resource-template.html#management/collection and the knowledge counterpart.
Type checks pass across all packages; both resource service regressions pass;
DOM interaction checks cover home, collection, list, detail, menu isolation,
selection/drag guards and 32px/24px sizing. HTML build/inventory and five kit
checks pass. This batch is local only; no production release was requested.

Owner follow-up: remove Usage notes from both read and edit forms; keep the
single Description field. Stored historical usageNotes are preserved. Document
opening and editing are separate actions: Open always requests view mode;
Edit is explicit, with Return to viewing. Historical versions cannot enter edit.
The reader validates the signed mode and edit permission before mounting Office;
an edit-only configuration cannot masquerade as the default viewing session.
Pending Office changes disable Return to viewing until the editor reports saved.
Resource information, ownership and versions now share one continuous left
column. The right cover keeps Open / More, with Download current version as its
only menu item; collection menus retain management shortcuts. User provided
worker02's Tailscale address; SSH times out because this local machine currently
routes it via WLAN and has no active Tailscale connection. The existing signed
edit fixture is retained; no unsigned or modified JWT is used for viewing.

## Global main-content scroll hint (2026-11-27)

One shared PageScrollHint observes the active main page's actual scroll viewport.
Show a subtle down chevron while content remains below; at the end show
"-- Reached the bottom of the page --" (localized in the UI). Anchor it 6px from
the viewport bottom, with 12px muted text / 14px icon, no panel, reserved footer,
or layout changes. It is decorative and never intercepts pointer interaction.
Use the same component in the Web shell and local preview; replace the former
project-only footer. Recalculate after route, content, viewport and panel width
changes. Sidebars, menus, dialogs and iframe document internals are not inferred
as page scroll state; a readable same-origin project frame can supply its actual
scrolling element. HTML samples follow the same global frame behavior.

Verified locally: all package type checks pass; HTML build/inventory and five
suite checks pass. Simulated viewport interaction checks cover down/end states,
short pages, asynchronous content growth, return scrolling, side-panel isolation,
content width changes, route reuse, and no duplicate project footer. The live
local preview is rebuilt; no production deployment is included.

## One document bar and centered reader states (2026-11-27)

Remove the stacked document heading and original-file toolbar. One document bar
owns Back, identity, version, viewer controls, mode, Download, explicit Edit and
Focus. Format-specific viewer controls join the bar without adding another row
at desktop widths. Narrow screens may wrap this one bar. Browsing remains the
default and history read-only. Reader failures use a centered DS EmptyState with
Retry and Download original in the available reading area; loading uses the same
placement. Retry performs real file/session requests. Existing reader content is
retained when an edit/view transition fails. HTML design follows this composition.

Verified: all package type checks pass. Document interaction checks confirm one
bar, real retry requests, exact-version downloads, focus/exit without losing the
bar, Markdown/image toolbar composition, and preserved view/edit permissions.
Reader startup failures (Office, PDF, image) enter the same centered state. HTML
template/knowledge samples validate one bar, error/loading layout and retry
behavior; five kit checks pass. Live Office read-only signing remains blocked by
the disconnected local Tailscale path; no successful live read is claimed.

## Detail columns and document controls refinement (2026-11-27)

Owner swaps References to the left after ownership, and Versions to the right
below the current file card. Versions use lightweight neutral cards without
artwork/shadows: version/latest, filename/type/size, actual uploader/time, Open
and More (download that immutable version). Keep upload at the section heading.
Document mode sits beside the title; right actions are icon buttons (download,
four-corner focus), explicit Edit, then version selector. The focus symbol must
differ from the global header's diagonal fullscreen symbol. Collection search
uses DS InputGroup with an explicit leading addon and no inner fixed input width;
reset controls stay square 32px and cannot shrink. HTML and preview stay aligned.

Default product typography uses 14px body/values, 12px filters/secondary text,
16px page/section headings, 14px card/document headings and primary actions,
10px limited decorative captions. Brand marks and original document body
typography keep their own rules. The same scale is published in the HTML design
guide and implemented in the offline pages, not only written in Markdown.

Validation: all package types pass. Product interaction checks cover three
immutable versions, descending order/latest badge, per-version file retrieval,
read-only history, management shortcuts, title-adjacent mode, icon/Edit/version
ordering, corner focus and Escape, leading DS search, filtering/reset, square
32px controls, and computed 16/14/12px type roles. Matching template/knowledge
HTML checks and generated design-guide content pass; kit inventory and all five
package checks pass. Local preview rebuilt; production remains unchanged.

## Markdown reading and back navigation (2026-11-27)

Markdown modes use Reading / Source / Compare (localized); hints explain each.
The reading viewport owns a centered 880px document column with independent
document typography, restoring headings, paragraph spacing, bullets/numbering,
quotes, code, task lists and horizontally scrollable tables after Tailwind reset.
Source uses a separate monospaced surface; split keeps both readable. Product
interface type scale must not flatten original document headings. Resource and
document Back controls use the DS arrow-left icon and the single label Back,
with destination in the tooltip. HTML includes the same Markdown reading example.

Verified with the retained Markdown sample and a separate semantic fixture:
24/20/16px document heading hierarchy, 14px body, 880px reading width, paragraph
spacing, restored unordered/ordered lists, quotes, table overflow, fenced/inline
code and task lists. Raw HTML remains disabled. Reading/Source/Compare labels,
hints and both Back destinations pass, as do existing knowledge/version/download
flows. HTML reading example and five kit checks pass; visual browser acceptance
is not claimed from these DOM/style checks.

## Markdown full-width editing correction (2026-11-27)

Owner rejects the added 880px reading cap: Markdown fills the document viewport
with normal gutters, independent of the management-page width. Compare displays
Reading on the left and Source on the right (top/bottom on narrow screens).
Latest Markdown exposes explicit Edit, Save and Discard in the document bar;
editing starts in Compare with a live reading preview and source textarea.
Save uploads UTF-8 Markdown through the existing versioned resource path, checks
the base version/revision, preserves original bytes and navigates to the saved
version. Failed or conflicting saves retain the draft. History stays read-only.
Unsaved changes block route/version changes and warn before refresh/close; users
save or discard explicitly. Offline HTML follows the composition without
claiming persistence to the product backend.

Owner then selects two centralized reading layouts: Page (default, 1536px outer
frame / 1440px content with 48px gutters) and Print (A4, 20mm page margins).
The switch floats at the reading pane's top right; it does not create another
header. These layouts are independent of Reading/Source/Compare and work while
editing. In Compare the reading pane stays left, editable source right. Print
CSS removes application chrome and uses named A4 pages; no browser print dialog
is opened by switching the layout.

Floating means an overlay: no reserved toolbar row, pane padding or added top
spacer. The reader keeps its ordinary 24px content gutter in either layout;
the switch stays absolutely positioned at the viewport's upper-right corner.

Owner's visual correction: unify the switch at 32px with centered 12px labels,
instead of forcing 28px items inside the DS small-control frame. Keep at least
32px from the viewport edge was the initial correction, superseded below.
The control remains outside document flow in both layouts.

Previous owner alignment: fix the switch's left edge to the version selector's left
edge above. Use a document-canvas overlay, independent of the reading column and
paper width. Share the selector width (168px desktop / 120px narrow) and header
edge gutter (24px / 16px). Page/Print, Reading/Compare and document scrolling
must not change this alignment. The switch does not reserve a row or content gap.

Verified the final shared alignment in the product and both HTML resource
examples across Page/Print, Reading/Compare, scrolling, editing and focus.
The overlay belongs to the full document canvas, not the paper/reading column.
Shared-package types and HTML inventory/five kit checks pass; local preview
revision is rebuilt. Visual browser acceptance remains unverified.

Latest owner direction supersedes version-selector alignment: keep the switch
at the document canvas's upper left, 24px from the left and top. It uses its
content width, independent of the version control, paper width and split pane.
Page/Print, Reading/Compare and scrolling keep the same overlay position.

## Project card hover-only feedback (2026-11-27)

Owner rejects persistent selection styling on project cards. Remove click-focus
lift, outline, expanded accent and filled Open treatment; these remain hover
feedback only. Remove the execution-specific perimeter glow/orbit, which can be
mistaken for selection. Background task state remains visible through the
working text/spinner and segmented progress sweep. Keep the DS keyboard-only
focus cue on the actual action. Apply the same visual rule to the HTML kit.

Verified the rebuilt local preview: card click/focus keeps its resting border,
shadow, outline and transform; hover rules and task spinner/progress sweep remain.
HTML build/inventory and five kit checks pass; diff whitespace check passes.

## Quiet reading layout control (2026-11-27)

Owner asks for a single faded transparent button at rest. Keep the fixed 24px
upper-left anchor and reveal Page/Print beside it only on hover, focus or click.
Use a 32px DS ghost icon action with an accessible label and expanded state.
Pointer exit, focus leaving, outside interaction and Escape collapse the options;
Escape returns focus to the trigger. Switching layouts preserves content and
scroll. Match the HTML design without rerendering the page on hover.

Verified the product and both HTML resource examples: resting trigger is the
transparent faded 32px DS book icon; hover/focus/click reveal the choices,
pointer exit/outside interaction/Escape collapse, and Escape returns trigger
focus without exiting document focus mode. Layout changes retain the article
node, scroll offset and editor/draft. Shared-package types, HTML inventory and
five kit checks pass. Local preview rebuilt; visual acceptance remains pending.

Verified locally: Page/A4 switching, overlay positioning with no reserved row,
Reading-left/Source-right, live Markdown editing, discard without writes, dirty
route/unload protection, conflict draft retention and save locking. A real local
sample save produced version 4 and reopened with the retained UTF-8 content;
historical versions remain read-only. The same HTML reading/edit/discard/sample
save checks pass for templates and knowledge. HTML inventory plus five kit tests
and product diff whitespace checks pass. Package type checks passed for this
batch. The preview is rebuilt; direct browser inspection is unavailable in this
chat, so these checks do not constitute pixel or browser-print acceptance.

## Production release boundary (2026-11-27)

Owner authorizes shipping the current resource workbench and interface changes.
Production release includes metadata/business numbers/short names, actor records,
original downloads, image/PDF/Markdown readers, Markdown versioned save, reference
history, card operations, global scroll cues and the quiet layout control.

Office L1 session contract remains open at platform issue #756. The release
exposes an authenticated fail-closed session response only: no shared Document
Server JWT, direct native file ticket or save callback is enabled by environment
variables. Preserve the native bridge prototype separately for adapter work.
Office originals remain downloadable; online Office viewing/editing is unavailable
until the platform adapter exists. Do not present a public sample as production
file acceptance. No platform configuration, database schema or worker01 changes.

Local full test run passes after correcting product CSS variable namespaces;
PATCH now resolves the verified updater display profile as POST already does.

Pre-release inspection confirms live v0.3.11 / 0ea34dbb and healthy readiness.
Its prior deploy run completed recreation/health checks but then failed with an
unexpected EOF in shared /tmp/deploy.sh after a long image pull. Deploy and
rollback now syntax-check and transfer to product/run/attempt-specific remote
paths, preventing another product's workflow from replacing a running script.
Environment approval, five required contexts and deployment semantics stay intact.

Release v0.3.12 did not reach production: run 46017653094 attempt 2 timed out
after 45 minutes while GHCR downloaded the final image layer. Live v0.3.11 stayed
healthy. Bound the primary pull to three minutes and the existing ACR fallback
to ten minutes; limit base-service pulls to two minutes. Recreate only after a
successful image pull. Controlled tests cover primary success, timeout fallback,
and double failure leaving the serving stack unchanged. Retry as v0.3.13 through
the normal protected release path; do not move the existing release tag.

## Latest file and historical versions (2026-11-28)

The current visual card is the latest version and shows a small NEW badge before
its version number. The lower version area lists earlier versions only; never
repeat the current file there. Hide that area and its history note when there is
only one version. Keep Upload new version in the current file's More menu so a
single-version resource can still grow. Historical Open/Download target their
own immutable version. Apply the same presentation to templates, knowledge and
the HTML kit. Existing file bytes and version counts are unchanged.

Knowledge-cover eyebrow uses the stored resource category's display label,
matching the Resource type field and filter. Remove the fixed Knowledge text;
template covers continue to identify the tenant. Collection/detail/home reuse
the same shared artwork, so category changes propagate everywhere.

Verified single/three-version detail states, latest NEW marker, no repeated
current version, preserved upload/download menu, exact current downloads and
historical read-only opening. Collection category labels pass for cases,
qualifications, products, solutions and people; template tenant is unchanged.
Both HTML examples pass single/three-version checks. All package type checks,
HTML inventory/five kit tests and diff whitespace checks pass.

## Configuration review batch (2026-11-28, local only)

Owner requests local edits and design-kit updates only; no commit, PR, merge,
release tag or deployment until an explicit Publish instruction.

Use Yucer's DS management navigation and overview composition in a smaller
Jadera configuration area: resource types, template types, members and account.
Type keys remain stable workspace/product metadata; support add/rename/delete,
revision conflicts and refuse deletion while a resource uses the type. Render
category labels from the registry everywhere. Certificate covers require an
explicit certificate type/style; legacy qualification material uses plain paper.

Use one DS Dialog/FileTrigger import panel for knowledge, templates and new
versions, with validation, retained selection/errors and actual pending status.
Never append intake to the collection page. Missing creators can be backfilled
once using a selected known workspace person; existing creator ids are immutable
and updater always comes from authenticated principal. Log this attribution
change and preserve timestamps/original bytes/history. The platform currently
has no product-callable full member roster; use only verified product identity
snapshots within the exact workspace and label this limited directory, never
claim complete/live platform membership. Do not modify platform sources.

### Compilation review additions (2026-11-28, local only)

- Version actions: minimum 32px height, 12px separation; row-aligned dialog fields, 32px controls, 32px/14px footer actions and a creation review step.
- Four quality levels: low, normal, high and very-high in UI and validators.
- Independent branches select a source version and starting workflow stage. Freeze preceding documents and originals before initialization, retain provenance and source revisions through branch offsets, exclude tasks and downstream results.
- Existing version selection returns to compilation configuration.
- No release, remote write or production data modification in this batch.

### Local implementation and verification checkpoint

- Implemented shared DS import dialog, configurable workspace resource/template
  types, explicit certificate covers and write-once missing-creator selection.
- Implemented simplified configuration overview/navigation and type CRUD.
- Implemented row-aligned compilation creation, four quality levels, source and
  stage selection, creation review and configuration-first version navigation.
- Branches freeze upstream documents, completed evidence records, originals and
  exact pinned reading identities. Source revision bindings survive independent
  edits via persisted offsets. No tasks, session grants, downstream results or
  output files are copied. Failed/cancelled request pointers cannot restart.
- Encrypted reopen, interruption recovery after source edits, source isolation,
  idempotency, stale writes, in-use type deletion, creator lock, forged updater
  and cross-workspace directory checks pass. App suite: 336 tests; business
  workflow suite: 114 tests; all package type checks pass. Last branch follow-up
  also passes after completed-evidence/pointer filtering.
- Local preview DOM interaction checks pass for import/configuration, creation
  review, four quality levels, stage inheritance and coworker creator selection.
  This is not visual/browser acceptance. The version preview route uses explicit
  interaction-only sample data; real branching is tested against the server.
- HTML kit updated in the existing Vxtpl v2.0.0 directory: 45 offline examples,
  128 checksummed files and five kit tests pass. Added configuration and
  compilation-version examples; offline changes remain page-memory only.
- No commits, remote writes, PR, merge, tags or deployment performed. Full
  platform member roster remains unavailable; known-product-member selection
  is explicitly labeled. Office session integration remains separately gated.

### Card action consistency follow-up (2026-11-28, local only)

Unify resource Open and project Enter/Open actions: outlined neutral default,
primary fill when their card is hovered, the same 32px geometry and keyboard
focus treatment. Apply through shared presentation to home, collections, detail
and historical cards; mirror the HTML kit. Keep action destinations unchanged.
No publication authorized.

### Resource cover crop follow-up (2026-11-28, local only)

Owner clarifies that paper artwork continues behind the opaque card footer,
with its bottom intentionally hidden rather than scaled to fit the preview.
Retain the shared 276px card and 184px artwork viewport; extend paper layers
90px below that viewport and stack the unchanged footer above them. Apply to
home, knowledge, template and detail cover cards and mirror the HTML kit.

### Header typography, search and refresh follow-up (2026-11-28, local only)

- Launcher Home uses the same DS panel-row icon/text grid as its entries.
  Three groups use dashed dividers matching the top separator; narrow layouts
  stack the groups and convert dividers to horizontal rules.
- Load the published DS font stylesheet globally, with direct fontsource deps;
  use DS font families for body, headings and body-portaled popovers. Remove the
  workbench-only font-loader override. Preview must serve the same font bytes.
- Expanded search removes the search trigger and its reserved slot; insufficient
  header width collapses navigation into the existing gradient launcher. No
  overlap and no extra header row; preserve keyboard close/focus restoration.
- Owner scope clarified: unify Jadera pages first, no website/platform changes.
  Application refresh keeps chrome/data while revalidating current reads; a
  browser document reload shows a neutral structured loading surface. Local
  preview style changes must replace CSS without document reload; new app bundles
  are offered explicitly so pending edits are never discarded automatically.

### Header/refresh verification checkpoint

Implemented aligned DS launcher rows, three dashed group separators and narrow
stacking, measured navigation collapse, search trigger removal and focus return.
The document imports the public DS fonts stylesheet with direct locked fontsource
dependencies; body-portal panels and same-origin workflow frames share the DS
font families and actual semibold faces. No platform/website files were changed.

Added one shared current-page refresh dispatch with duplicate-request suppression
and draft guards, wired to project/library/version/configuration pages and an
explicit header action/F5. Reads retain the current shell and last loaded data.
Current workflow iframe refresh stays inside the content area and respects all
existing before-unload draft guards. Immutable open originals are not reloaded
unless their viewer failed. Native browser document reload uses a structured
neutral loading frame, without caching identity or business data.

Local preview now serves all 28 referenced DS font files. CSS revision changes
replace only the stylesheet and preserve the mounted header/input; script changes
show an explicit Load update action and respect draft guards. DOM interaction
checks pass for header alignment, search collapse/focus, refresh retention and
blocked dirty forms. This does not claim visual browser acceptance.

338 app tests and all package type checks pass. Font loading and asynchronous
refresh/deduplication/guards have regression coverage. Prior card action/cropped
cover checks still pass. HTML kit inventory/five tests and interactive header
pattern checks pass. No commit, push, PR, tag or publication performed.

## Release authorization (2026-11-28)

Owner explicitly authorizes publishing the accumulated configuration, compilation,
card, typography, search and refresh batch. This supersedes the local-only release
restriction above for this batch. Use a protected PR and squash merge, verify the
five required checks on the exact main commit, then tag and pass the production
environment gate. Preserve existing product configuration, project data, original
files and version history. Local preview tools/data and the offline HTML kit are
outside the product release. No platform, worker01 or RUYIN checkout changes.

The full platform member roster and Office session adapter remain unavailable;
the product keeps the explicit known-member scope and fail-closed Office behavior.
Local tests and DOM checks do not establish visual browser acceptance.

## Project and compilation configuration separation (2026-11-28, local only)

Owner approves an independent two-step creation flow: project information first,
then the first compilation's configuration. Submit creates the project and V01
together; intermediate input remains a scoped draft, never a project-list item.
Subsequent versions use a dedicated version page without re-entering or changing
project information. Project details are read-only with explicit project/version
editing; the six execution stages remain separate from configuration.

Project-wide fields include business number, full/short name, tender number,
customer, bidder, responsible person, deadline and description. Compilation fields
include label, responsible person, lot/scope, writing requirements, exact source
and resource selections, source/start stage and delivery settings. Each version
pins its own inputs; project edits do not rewrite historical delivery settings.
Use published DS controls and content width, 32px controls, 14px labels and draft
guards. Keep uploads in a dialog. Validate and persist both levels, enforce CAS,
scope and idempotent initialization, and preserve legacy projects. Synchronize
the existing local preview and HTML kit. No release is authorized for this batch.

### Implementation and local verification

Implemented a dedicated two-step project/first-version page, a separate subsequent
version page, read-only project/version details and explicit editors for each level.
Project information and version settings have separate persisted revisions. Initial
creation reserves an idempotent container and hides interrupted initialization from
project lists; retry after encrypted reopen completes the same project. Private
workspace/member-scoped drafts remain outside the formal list. Version input pins,
source originals, delivery settings and project snapshots remain version-local.
Planning/writing receive the version's response scope and project snapshot; Web
planning/export show a summary and link to the dedicated configuration editor.
Native adapters retain their existing configuration surface until they expose that
host navigation capability. Version details are separate from the six workflow steps.

340 app tests, 115 shared workflow tests and seven desktop adapter tests pass;
all workspace type checks and the Web workflow asset build pass. Focused tests
cover drafts, scope, idempotency, interrupted creation/reopen, independent revisions,
fixed resource pins, source originals and unchanged historical delivery snapshots.
DOM/CSS interaction checks cover two-step state retention, upload dialog, draft
save, creation confirmation, read-only details and subsequent version editing.
These checks do not establish visual/pixel browser acceptance.

The existing local preview uses the shared components with interaction-only project
samples retained in the browser session. It does not write production projects.
The real durable server path is covered by the service tests above. Existing
knowledge/template preview data is retained. Vxtpl v2.0.0 now includes 46 offline
examples and 129 checksummed files; five kit tests and the new two-step/standalone
version interaction checks pass. No commit, push, PR, tag or deployment performed.

### Creation form review (2026-11-28, local only)

Owner requests project name/tender number, short name/editable automatic number,
customer/agency, responsible person/bid time, then description in that row order.
Move the side summary to a third Configuration summary tab. Open AI assistance
by default. Pasted excerpts supply validated suggestions through the existing
product gateway; apply blank fields automatically, preserve manual edits and
require explicit selection for replacements. Source text is data, never commands.
Extraction cannot create projects or guess missing facts. Distinguish local
extraction demonstrations from live AI. Mirror the offline kit and local preview.
No publication is authorized.

### Free creation navigation and final validation (2026-11-28, local only)

Remove prerequisite validation from all five creation tabs and Next actions,
including native form constraints. Empty/incomplete configurations remain
navigable and draftable. At Create proposal, collect project, first-version,
file and output-format issues together, with links to the relevant step. Keep
the tender requirement at final creation, confirmation, server-side validation,
and retry protection before project/container writes. Mirror the offline kit.
No publication is authorized.

Implemented final aggregate validation in the shared configuration module and
reused it before server creation writes. Tabs and Next no longer validate, and
creation disables native form validation so hidden/required/range controls cannot
block navigation. The final summary lists all detected issues with step links;
failed creation focuses that list, and issue links focus the target step. Drafts
accept incomplete values. Existing project/version editing behavior remains.

Shared/Web type checks, ASCII and diff checks pass; all 28 service tests pass.
The final-validation regression verifies missing tender rejection before a
container or creation reservation exists, incomplete draft persistence, and the
existing successful/idempotent creation and interrupted retry. DOM interactions
verify empty tabs and Next across all five steps, invalid range/required values
without intermediate blocking, six simultaneous issues, correction links/focus,
retained values, removed-original revalidation and confirmed creation. Existing
five-step and shared-heading/dialog interactions also pass. The offline example
passes the same navigation/error/correction flow; all five kit tests and the
46-example/129-file inventory pass. Preview rebuilt. These are DOM/CSS checks;
browser pixel acceptance and publication are not included.

### Shared creation presentation review (2026-11-28, local only)

Unify five-step section headings through one DS-backed heading composition with
icon, title, second-line description and end-aligned actions. Replace the zero-
padding ghost-button step navigation with DS Tabs, including padded targets,
keyboard navigation and retained validation. Use shared dialog layout adapters
over DS DialogContent/Header/Footer for all five presentation modules that render
dialogs: proposal setup, resource import, compilation controls, rename and type
settings. Centralize spacing, viewport bounds and bottom actions; keep content
and business behavior at each callsite. No new visual foundation or publication.

Implemented ProposalSectionHeading over DS Stack/SectionHeader for every heading
in the five-step flow, including tender and summary. All use icon/title/second-line
description with consistent spacing; actions align with the description bottom.
The step switcher now uses DS Tabs and padded 32px targets. Manual keyboard
activation and explicit tab/panel associations remain. The earlier prerequisite
validation is superseded by the final-only validation recorded above.

WorkbenchDialogContent/Header/Footer centralize viewport-safe standard/spacious
geometry, title spacing and bottom actions across all five dialog-rendering shared
modules. Upload/import, resource selection, create/discard, rename, compilation
create and type create/edit/delete use this composition; controls use DS xl and
the upload selector retains DS action. Removed per-dialog width/footer overrides
and the zero-padding legacy step styles. Offline kit mirrors shared heading/tab/
panel presentation and its existing version/folder remains unchanged.

Shared/Web types and diff checks pass. Local DOM/CSS interaction checks cover all
five heading variants, DS tab padding and keyboard validation, tab/panel links,
all listed dialogs and cancellation, upload/reselect/metadata, five-step field
retention and final confirmation. Five kit tests, inventory and offline creation
interaction pass. Browser pixel acceptance is not claimed. Rebuilt local preview;
no commit, push or publication performed.

Implemented five creation steps: project, first-version configuration, version
resources, output format, summary. Steps retain the same draft object and only
final confirmation creates the project/version. Section headers use DS icons.
Response scope offers all lots, specified lots and custom scope, with mandatory
details for the latter two and compatible reads of older free-text scopes.
Six short controls use three columns, reducing by content-container width.

Supplier presentation adds on-demand, named and anonymous options while accepting
legacy metrics/providers values. On-demand supplies an explicit allowlist to the
writing context; named includes specified suppliers; anonymous clears the supplier
field, omits bidder identity from the model project context and carries an explicit
anonymous-output instruction into planning and writing. No generated-document
anonymity acceptance against a live model is claimed in this local UI batch.

Shared/Web/workflow types pass. 27 service tests, all 116 workflow tests and the
five offline-kit tests pass. Local DOM/CSS checks cover five-step navigation,
material/format isolation, DS icon headings, three-column short controls, scope
choices/validation, supplier selection/clearing, draft retention, step back and
final confirmation. Matching offline interaction passes. Preview rebuilt locally;
no commit, push, tag or publication performed.
### Tender-first creation clarification (2026-11-28)

Owner requires uploading the tender before entering project configuration. Add
upload/read/extract at the start of step one, retain the file in the draft and
first-version inputs, and require it before advancing. Deterministic local text
retrieval selects only project metadata excerpts (maximum 6000 characters) for
one AI extraction. Do not run analysis, planning or generation during creation.
Cache extraction per workspace/member/file hash for 15 minutes to avoid repeat
model calls. No model tokens are used by the offline document reader or keyword
retrieval; this does not promise a fixed token saving or complete text extraction
from scanned files. Parsing failure preserves the selected file and manual/paste
fallback. A full requirement analysis remains a distinct later workflow task.
### Tender-first local acceptance

Implemented upload/read/extract at the beginning of step one with the requested
field order, agency persistence, an editable reserved business number and default
AI assistance. The third tab owns the former side summary. Model suggestions are
validated against exact supplied quotes; blank-only application preserves manual
changes, with explicit selection for replacement. Offline reader and deterministic
retrieval do not invoke AI. Model input is limited to 6000 characters of selected
metadata snippets, with duplicate lines removed. Same-member/file results reuse
an in-memory 15-minute cache. Original files remain in the draft/first version.

344 application tests, 115 workflow tests and seven desktop adapter tests pass;
all workspace types pass. Focused tests cover grounded extraction, identity/write
field rejection, explicit time normalization, bounded snippets, cached extraction,
no project creation during parsing and unreadable-source refusal. Local DOM/CSS
checks cover real Markdown upload/reading, field filling, manual protection,
explicit replacement, default AI and the third summary tab. Local inference uses
an explicitly labeled field-recognition demonstration; live gateway/model quality
and browser pixel acceptance are not claimed. The offline kit's 46 examples,
129-file checksums and five tests pass, plus matching interaction checks. No
commit, push or publication performed; existing preview resources are retained.

### Creation controls review (2026-11-28, local only)

Rename step one to Create project. Consolidate supported formats, size limit and
metadata extraction scope into one upload subtitle. Move editable automatic-number
guidance to a keyboard-accessible DS tooltip, preserving two-column alignment.
Use the published DS DatePicker with a time Input, retaining the existing time
when changing the date and clearing both together. Replace owner native selects
with DS Select plus UserAvatar/display names for project and version owners.
Preserve historical owner references without displaying internal identifiers.
Reserve at least 48px below footer actions with device-safe-area support. Mirror
these controls and rules in the existing offline kit. No publication authorized.

### Field composition and compact footer review (2026-11-28, local only)

The wrapped file-purpose label shrank because DS Label is an inline label with
flex layout, not a form-field container. The installed DS already provides Field
and FieldLabel, including a labeled grid orientation for full-width controls.
Migrate 25 wrapped controls across project/version setup, compilation controls,
resource import, rename and type configuration to these published components.
Keep checkbox labels as inline labels and connect field labels to control IDs.
Use FieldLabel's built-in hint for automatic-number guidance.

Keep draft feedback inside the action row immediately before Save draft, with
single-line truncation and full-text title. It must not add a form row after save.
Project description starts at one 32px row and grows with content or width changes,
including extracted text; clearing collapses it again. Reduce field/section gaps
while retaining at least 48px below actions. Mirror the existing HTML kit locally.

Shared and Web type checks pass. Local DOM/CSS interaction checks cover the six
creation corrections, avatar/member selection, keyboard tooltip, DS calendar
date/time preservation and clear, FieldLabel/control association, inline draft
feedback without new form rows, one-line description growth/clear, original-file
upload and the third summary tab. Source remains ASCII and diff checks pass.
The offline kit passes its five tests, 46-example/129-file inventory and matching
creation interaction checks. Preview is rebuilt at the existing local address;
these checks do not establish browser pixel acceptance. No publication performed.

### Published DS control sizes (2026-11-28, local only)

Owner clarifies that DS supports 32px controls directly; default 24px is not a
component limitation. Use Button/FileTrigger size="xl" (32px/label typography),
the public control-xl/label utilities for NativeSelect, DialogContent width="lg"
and DialogFooter. Remove local import-dialog width, form spacing, select height
and footer button height/font definitions. Apply the same published sizing to
tender upload and the existing resource/template import dialog. No new base
component, DS source modification or release is required.

Shared/Web types and diff checks pass. Local DOM/CSS checks verify tender and
template import use the published lg dialog width, xl file/action controls,
control-xl select and DS footer. Open/cancel interaction passes; obsolete custom
width/height/font selectors are absent. Offline kit inventory and five tests pass.
Browser pixel acceptance remains with the owner; changes are local and unpublished.

### Project information heading actions (2026-11-28, local only)

Move the first-step Cancel, Save draft and Next actions into DS SectionHeader's
action slot beside Check project information. Its description slot owns the
project-wide scope text on the second line. Retain inline draft/error feedback
before Save draft, with single-line truncation. Render one action group only;
remove the first-step duplicate bottom footer and preserve content-bottom safety
space. Project editing uses the same heading; later steps keep their existing
step actions. Mirror the current offline kit without publishing.

Shared/Web type checks pass. Local interaction checks verify DS title/action
placement, second-row scope text, one xl action group, inline draft status, tender
upload and step forward/back with retained fields. Offline heading/creation
interaction, five kit tests and the 46-example/129-file inventory pass. These
are DOM/CSS checks, not browser pixel acceptance. Preview is rebuilt locally.

### Heading grid, AI seam and scroll guidance (2026-11-28, local only)

Use the supplied Yucer screenshot as a visual reference for a full-width global
header with the AI dock beginning immediately below it. In Jadera, remove the
proposal wrapper's duplicate left border and keep ShellDock as the border owner.
Scope the proposal dock to static positioning so common narrow-screen drawer CSS
cannot detach it from its own column. Both general chat and proposal assistance
use the published ShellHeader lg slot layout (56px), without competing custom
height/padding rules. Align proposal AI body insets to the same semantic spacing.

Replace the SectionHeader internal grid-row override with a DS Stack end-aligned
business layout: the untouched SectionHeader is the left column and actions the
right. Hide empty feedback so it does not create a double gap between buttons.
Retain native overflow scrolling in the proposal main page, hide its system
scrollbar and use the existing framework PageScrollHint for more/end guidance.
No Yucer source changes, production data writes or publication are included.

Shared/Web type checks and diff checks pass. DOM/CSS interaction checks verify
untouched SectionHeader internals, the end-aligned outer Stack, hidden empty
feedback, both AI ShellHeader instances, one dock border and static proposal dock
positioning. Simulated main scrolling switches the framework hint between more
and end, centered on main content rather than the AI pane. AI scrolling does not
change the main hint. Draft saving, tender upload, manual field retention and step
forward/back still pass. Offline interaction, five kit tests and inventory pass.
These are not browser pixel checks. Preview CSS hot updates now require the script
revision to match, preventing new styles from being paired with an old DOM during
structural updates; the existing Load update action keeps those changes together.

First-step tender upload no longer shows File purpose or its fixed disabled
selector. The entry point already fixes the tender role; later version-original
upload keeps editable role selection. The information section heading is Project
information, without the Check prefix. Mirrored in the local offline example.

The tender section title is Tender file; upload/change remain action labels.
Its file metadata and extraction feedback use the same grid text column as the
title, including narrow-screen button wrapping. Fixed-purpose tender intake hides
the redundant role row; subsequent version-original intake keeps role selection.

### Upload empty-state review (2026-11-28, local only)

Owner requests a generous upload dialog with the published DS EmptyState, icon,
compact centered file selection action and a bottom action row. Replace the
full-width FileTrigger and hand-written resource picker with DS EmptyState for
both proposal originals and resource/template import. Use the existing DS action
size (48px) for the file selector and keep selected filename/size in the state
content, never as a stretched button label. Retain lg dialog width and provide
viewport-bounded 512px minimum layout, flexible body and bottom-aligned DS footer.
Keep file limits, role/type selection, validation and final upload behavior.
Mirror the local offline example and do not publish.

Shared/Web type checks and diff checks pass. Local DOM/CSS checks verify DS
EmptyState icon/content and action-size selector without full-width styling,
selected filename/size, bottom DS footer, tender upload/extraction, reopen reset
and shared template import. The full five-step creation interaction still passes.
Offline five-step interaction, inventory and five kit tests pass. Browser pixel
acceptance is not claimed. Preview rebuilt; no publication performed.

### Version configuration review (2026-11-28, local only)

Owner requests response-scope choices under This-version writing configuration,
three short controls per row, four-character figure labels, Supplier presentation
with on-demand/named/anonymous behavior, and Writing requirements without a repeated
version prefix. Use DS SectionHeader and icons for the setup sections. Separate
this-version resources as creation step three, output format as step four and
move the summary to step five. Retain version-local persistence, drafts and final
creation confirmation; preserve legacy saved writing modes when reading them.
Supplier presentation must reach planning/writing context, not only the labels.
No publication is authorized.

### Stable creation actions (2026-11-28, local only)

Use one bottom action area for all five creation steps, outside the scrolling
content and confined to the main column. Remove the first-step heading exception.
Keep a stable primary-button width, a disabled Previous action on step one, and
inline status before Save draft. Reserve footer space in the layout rather than
covering fields or AI content. Narrow layouts use the same two action rows across
steps. Preserve free navigation, final validation, drafts and confirmation.
Mirror the offline kit and do not publish.

Implemented one layout-reserved footer outside the main scroll container. All
five steps retain the same action nodes, primary width and Previous slot; the
external submit button follows the active panel's form. Footer controls, divider
and background use the same content-width container and horizontal insets as the
page. The footer does not span the AI column or overlay fields. Section content
now starts beneath heading text using the DS icon-width plus gap; the icon hangs
in the left column across fields, materials, formats, summary and feedback.

The local preview update action previously returned silently when dirty-page
guards rejected refresh. Explicit update now checkpoints an incomplete creation
draft before navigation, waits for the saved state and uses a revision URL while
preserving route/query. Busy readers and failed checkpoints retain the page and
report a retryable reason. Normal refresh/navigation still protect unsaved data;
later edits restore protection. This does not change production refresh behavior.

Shared/Web type checks and diff checks pass. DOM interactions verify one stable
footer and submit association across all five steps, free navigation, final
aggregate validation/confirmation, draft checkpoint before unload, failure
retention and restored guards after edits. The update-client simulation verifies
checkpoint ordering, revised-URL navigation and visible retry errors. Five kit
tests, inventory and offline final-creation interactions pass. Browser control is
unavailable in this chat, so in-app click/pixel acceptance remains unverified.
Local preview rebuilt; no publication performed.

### Version-local bid identity (2026-11-28, local only)

Move Bidder and Authorized representative to the version configuration step.
The First compilation version section keeps version name/owner on row one and
Bidder/Authorized representative as the two items on row two (owner refinement).
Both belong to each compilation version, not shared project information or an
editable summary. Persist and validate them with version settings, show them
read-only in the summary/details, and pass the chosen version values to planning
and writing. Legacy bidder values fall back from the frozen version snapshot;
an explicitly cleared value stays empty. Branches may set their own identity
without altering earlier versions. Anonymous writing excludes both identities
from its structured context. Mirror the offline kit; do not publish.

Implemented version-owned bidder/authorizedRepresentative fields, length checks,
read-only summaries/details and legacy draft/frozen-snapshot fallback. Project
editing preserves historic data without offering the legacy bidder as shared
configuration. New creation, version edits and stage branches write the selected
identity to versionInformation in the plan, and identity changes invalidate plan
approval. Writing tasks carry the selected version identity, while anonymous
structured context omits both fields and legacy project identity keys.

Shared/Web type checks pass. All 29 service tests and 14 focused planning/writing
tests pass, including version isolation, stage branching, legacy snapshot fallback,
clear/save/reopen, final field limits and writing-context identity. DOM checks
verify the exact four-field order (two columns), version draft persistence,
read-only summary and legacy draft recovery without refilling explicitly cleared
values. Five kit tests, inventory and offline final-creation checks pass. Local
preview and kit updated; no publication. Pixel acceptance remains user-reviewed.

## Creation-flow implementation and release authorization (2026-11-28)

Owner accepts the creation flow and authorizes completing the necessary data
structures and publishing the accumulated project/version creation changes.
This supersedes local-only restrictions for the changes after v0.3.15. Retain the
five-step UI and version-local identity. Add versioned encrypted-document records,
bounded draft shape normalization and restored draft step, formal field ownership
and endpoint/persistence documentation, regression verification and the existing
protected PR/main/tag/environment release path. No platform, worker01, RUYIN or
production schema/configuration changes. Preserve all existing project records,
original files, resources and historical output; snapshot the current state and
retain the v0.3.15 rollback image before deployment.

Implementation verification: the draft and project/version/reservation records now
carry schemaVersion 1; legacy reads normalize without overwriting the originals.
Draft step is saved and restored, unknown fields are discarded and malformed
shapes cannot be persisted. Empty required fields and incomplete final ranges
remain draftable. Formal storage and API contract: 30-design/10-proposal-configuration.md.
All 472 unique tests pass (349 app, 116 workflow, 7 native adapters), all package
types and six governance checks pass; the focused 30 service tests include draft
normalization. The production baseline is healthy v0.3.15 / 99ffde9d. Local host
SSH timed out, so direct per-record production inventory is unavailable. Release
uses the existing protected workflow and retained volumes, with no schema/env
changes. Protected CI/build, exact-main verification and live acceptance follow.

PR #63 first CI build and Sonar passed. The Linux test scan additionally included
the newly tracked CSS file and caught a missing --bidproposal- custom-property
prefix; corrected --bidproposal-section-inset without changing the layout or
weakening the existing check. Focused design-system tests pass; CI rerun follows.
