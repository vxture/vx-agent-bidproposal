# Separate project creation and shared version configuration

Owner authorized local implementation on 2026-11-28. No publication, commit or
production changes are requested. Preserve the preceding project-overview edits.

Project creation is a separate page for shared information and tender metadata
extraction. Next checkpoints its private draft and opens the shared version page.
Initial, subsequent and edited versions use the same four tabs: version
configuration, version materials, delivery format and summary. Header geometry,
navigation, actions and final validation are shared. Existing project information
is read-only context on the version page; project editing stays separate.

Keep the existing draft schema and step values: step1 is project creation;
steps2..5 identify the four version tabs. Files, request identity, entered values
and selected tab survive backward navigation, draft recovery and reload. Next
does not create a runtime container. Initial creation exposes project and first
version only after final validation and confirmation. Later versions retain the
existing independent source/start-stage semantics and authorization checks.

Validate incomplete navigation, final errors with correct page/tab links, return
to project without loss, checkpoint failure retention, old draft restoration,
same four-tab geometry across first/new/edit modes, source inheritance, no writes
on browsing, correct submit targets and unchanged workspace isolation. Update the
local preview and offline HTML kit. Browser visual acceptance remains separate
when browser tooling is unavailable.

## Implementation and local verification

Both project routes retain one setup controller; only their page composition
changes. Next and explicit Back checkpoint before navigating and keep the entered
project, version, file bytes, request UUID and previous version tab. The legacy
entry canonicalizes via history replacement instead of adding a back-button loop.
Browsing those routes does not reload catalogs or recreate form state. The default
project AI dock closes when entering any version page, giving first/new/edit
versions the same content frame. Project editing remains a separate operation.

The four version tabs and footer are shared across all version modes. The same
configuration validator runs at final summary; initial creation additionally
checks project/tender fields and links those issues back to the project page.
Additional/edited versions validate only their own configuration. Confirmation
is retained for creation; editing saves only the selected version with its existing
revisions. Source-stage inheritance uses the original server contract. First
version shows disabled origin/source controls in the same positions. File reading
temporarily disables navigation; missing/incomplete files do not block Next.

Verification passed:

- Shared/Web types, 31 server tests and eight DS conformance tests.
- Project-to-version preview checks: separate project page, identical four tabs
  across first/new/edit modes, final error links, backward retention, independent
  version identities and confirmation-only initial creation.
- Actual Web adapter: checkpoint failure stays on project page, route changes do
  not refetch catalogs, file/request identity retained, legacy draft restores the
  correct page/tab and final confirmed request creates exactly one project.
- Actual version submission adapter: inherited source preview, correct source/root
  payload, no mutation before confirmation, exact version edit target/revisions
  and no write to project metadata.
- Prior project-overview drawer/menu/edit regression and source/whitespace/docs
  checks. Offline kit removes its independent legacy version-form builder and
  delegates initial/additional versions to the same four-tab builder. Kit build,
  five structural/inventory tests and local project/version interaction checks pass.

The local preview is rebuilt. No commit/push/PR/tag/publication, SQL/environment,
platform or parked RUYIN edits were made. Browser pixel review remains unverified;
this chat's browser-access checks previously prevented direct inspection.

## Ordered requirements and page furniture

Owner button-style correction 2026-11-29: both version-material actions, Select
resources and Add original, use the DS primary/default variant at32px. Retain
their common bottom-aligned group and existing click behavior. Local preview and
offline guidance only; no publication.

Owner compact-row correction 2026-11-29: output metadata uses one32px row with
Project name in the same80px label track as furniture. Its input spans two content
columns; file name spans one and uses an input placeholder instead of a visible
stacked label. Retain its accessible name, version ownership and preview updates.

Owner review 2026-11-29: restore a DS Card around the one-line template setting.
Title is Template layout, field label Template selection. Its selector uses the
same first-content-column width/left edge as header/footer inputs. Restore visible
left/middle/right column names. Reverse the schematic's two main titles: project
above file name. Rename the output-title field's visible label to Project name;
retain its per-version output-title persistence, not shared-project editing.

Implemented across shared first/new/edit pages and the offline kit. The template
selector width is one third of the content area after the common24px column gaps,
using the same80px label track and16px label/content gap. Column captions read
left/middle/right. Schematic project heading follows the version output-title
field, while header project slots retain frozen project metadata. File name is the
second heading. Actual served-page/kit interactions verify all four corrections,
live title updates, independent project metadata and retained draft settings.
Shared/Web types, kit build/verify, whitespace/docs/source checks pass. Same local
preview updated; no publication and no new browser tab opened for this revision.

Latest owner review 2026-11-29: the whole output section becomes a full-width DS
Card with24px inner padding, without the hanging-icon content offset. Template
choice moves above furniture as one dropdown (this-version / compilation template),
with no file-management controls here. Compilation retains concrete template
selection. Furniture uses four aligned labeled rows: header content, footer
content, page format plus a DS start-number input group, page options. All row
labels have four Chinese characters; controls/labels14px and actions32px. Start
number accepts integers1..32768; preserve unfinished drafts and final validation.

Implemented and verified against the same live review URL. Full-width card padding
and heading alignment, template-row ordering, four common row/column tracks, DS
start-number group, single-line page preview, mode/tab/draft retention and final
32768/32769 boundary checks pass. Shared/Web types, eight DS checks, the version
persistence/render-cache regression and kit build/verify/interaction checks pass.
The dropdown changes furniture inheritance only; concrete compilation templates
and old file pins remain unchanged. No service restart or publication performed.

Owner review 2026-11-29 supersedes the flat output control column: group permanent
output metadata and header/footer/page settings into DS Cards; place optional
template controls in their own initially collapsed card when unused. The preview
belongs to the full output configuration, to the right of all cards. Page fields
in the scaled paper must stay on one line. Preserve template and custom settings
on mode changes, existing version/draft ownership and final validation.

Implemented with DS Card/Header/Content/Title. The optional card exposes template
selection/management and furniture inheritance; metadata no longer contains an
always-visible template explanation. Header/footer controls share position column
labels. Labels and values use14px, card titles16px, supporting notes12px; paper
schematic type scales separately and page fields use nowrap. Both source-bundle
and actual served-page DOM/CSS checks pass, along with shared/Web types, eight DS
tests and shared creation/draft regressions. Kit build/verify/interactions pass.
The reusable local review server now serves atomically replaced asset files, with
a review-tab=output entry that opens the correct tab. Existing processes were not
terminated. Actual browser screenshot acceptance remains outstanding.

Owner visual correction 2026-11-29: align the two material actions as one flex
group against the bottom of the section heading. Reorganize short output fields
and furniture controls into one compact left column with an A4 positional preview
on the right. Use the DS secondary background for reset. Narrow containers stack
the preview below the controls. Preserve configuration values and shared version
behavior; update the offline kit. Local changes only, no publication.

Implemented as one output-layout component with metadata/furniture controls on
the left and a 210:297 paper schematic on the right. Template mode labels its
header/footer as template placeholders. Small containers stack the paper below.
Material buttons use one bottom-aligned flex group; reset uses DS secondary/xl.
Shared/Web types, eight DS checks, current-source DOM layout/furniture/shared-flow
checks and offline kit build/verify/interactions pass. Direct browser screenshots
remain unavailable. A separate temporary preview on an OS-assigned localhost port
was started successfully without terminating the existing review process.

Owner requested logical six-control ordering and an inline scope detail input:
volume/scope/pages, then quality/figures/supplier presentation. Desktop scope detail
appears to the right of its selector; constrained containers may wrap.

Delivery configuration must replace the single header-name input with structured
left/center/right header and footer slots. Slots support project/document/number,
custom text, page fields or none. Page-format/start, cover visibility and separator
lines are version-owned; explicit template inheritance preserves template furniture.
Update draft normalization, scoped version persistence and the product render
adapter so validated settings reach actual DOCX/PDF layout and cache identity.
Existing package contracts and historical outputs remain unchanged. Verify version
isolation, render input pinning/cache, field validation and OOXML structure; report
actual Writer-render limitations where the required local engine is unavailable.

Implemented in the shared first/new/edit version form and offline kit. Custom
furniture has six slots, three page formats, page-start input, cover visibility,
two separator switches, positional preview and reset. Template mode preserves its
original furniture and page start. File name replaces the old header-name label.
Defaults and unfinished drafts survive tab changes/recovery; final validation
remains centralized. Per-version persistence includes initial creation as well as
later initialization/editing. Product render snapshots and output cache keys carry
the furniture without changing the published runtime package contract.

Verification: 32 server tests, five delivery tests, eight DS checks and shared/Web
types pass. Four OOXML tests cover six aligned cells, real page/total fields,
cover/start, schema property order, template preservation and colliding part names.
Local UI and offline-kit interaction checks cover ordering, inline scope details,
six slots, preview, draft retention and final validation. Browser pixels and actual
Writer/PDF rendering are unverified here because the respective tools/engine are
unavailable. All changes remain local; no publication is performed.

Final live-preview restart was rejected by automatic approval review with only
"blocked by policy" and no specific reason. No termination/restart retry was made.
The latest source was instead bundled into an isolated DOM test artifact; furniture
and shared first/new/edit flow checks pass against that bundle. The running preview
may still serve the preceding in-memory bundle. Offline kit build/verify and its
six-slot interaction/reset checks pass against the updated generated pages.
