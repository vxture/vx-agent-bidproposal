# Project overview and version navigation

Owner accepts the project overview direction on 2026-11-28. This batch is local
implementation and review only, with no commit/push/PR/tag/deployment requested.

Use the DS detail-page template and existing content-width container. Keep a
compact shared project summary above the compilation-version list. Remove the
permanently expanded version configuration and sparse materials sidebar. Titles,
controls, icons, insets, typography, hover and modal layout follow the published
DS and the accepted HTML kit. No fixed creation-style footer on this browse page.

Provide version-scoped readonly configuration/material/result details on demand.
Version name opens details without editing or starting tasks. Enter/Continue
explicitly navigates to that version's work area. New/derived version, rename,
project-information editing, version-configuration editing and project archive/
restore reuse existing authorized operations. Completed exports retain their
existing preview/download interface. Internal identifiers never become labels.

Add one workspace-scoped readonly overview projection for all versions: actual
workflow record, active execution state, responsible person, scope/bid identity,
material count, completed-result count and latest recorded activity. Initialization
ready is not workflow completion. Never infer updated time from created time or
invent progress when records are absent. Reads must not initialize containers,
write documents or start jobs. Keep later version changes/history independent.

Verify multi-version data/permission isolation and absence of read side effects,
readonly default interactions, operation targets, archive guards, retry/failure,
keyboard paths and narrow layout rules. Update the local preview and HTML kit;
keep production v0.3.16 unchanged until a separate release instruction.

## Local implementation and verification, 2026-11-28

Implemented on codex/project-overview without committing or publishing. The
shared presentation uses DetailPageTemplate, ViewHeader and the existing section
heading/dialog composition. It retains content-width preferences, hanging section
icons, 32px actions, 14/12px text and container-based narrow version rows. Only
hover highlights remain. Project information and version configuration/materials/
results open readonly; edits and Enter/Continue are explicit. Closing panels
restores focus to the corresponding trigger. Archive disables mutations, including
initialization retry, while retaining browse access.

The Web adapter loads one aggregate for browsing and fetches the selected version
only when needed. Catalogs load for creation/editing, not the browse page. Route
changes retain the overview frame and discard obsolete detail responses; failed
edit loads expose retry rather than leaving an indefinite loading state. Refresh
errors remain within the page's content area. Pending versions do not invent scope,
progress, activity timestamps or completed outputs.

Verification passed:

- Shared and Web TypeScript checks.
- 31 service tests, including per-version identity/progress/material/result
  isolation, failed-output exclusion, real rename/activity timestamps, pending
  initialization without read-side retry/writes, method and workspace refusal.
- Eight DS conformance tests; the new stylesheet's namespaced custom property and
  referenced spacing/icon tokens were checked against the installed DS graph.
- Three DOM interaction checks: overview menus/readonly tabs/focus/rename/derive/
  archive/entry; the actual Web adapter's lazy loading, retained frame and failed
  edit retry; and the prior five-step creation/final validation/confirmation flow.
- Changed source ASCII, diff whitespace and strict docs numbering checks.
- The HTML kit was rebuilt and verified: 47 examples, 130 checksummed files and
  five structural tests. Its project-overview example uses the same information
  hierarchy and operation semantics.

The local preview at localhost:58643 is rebuilt with three distinct versions and
honest empty/partial/completed states. These checks do not claim browser pixel,
zoom or responsive geometry acceptance; final visual review remains with the
owner. No production, environment, SQL, platform or RUYIN changes were made.

## Owner visual-review correction, 2026-11-28

Removed the two overview section descriptions. Icon, title and action share a
single 32px row. The table now has centered column headings, a 64px sequence
column, separate response-scope/bidder columns, and a 128px action column with
16px right padding. Version title, type/pages and material/result links share one
text alignment. Compact six-segment progress preserves actual completed-stage
identities; dates and times use separate aligned lines. Narrow layouts retain the
sequence and version grouping.

All overview information uses one published DS Drawer with readonly project or
version content. Configuration/material/result tabs share that drawer. Editing
always enters the existing project/version setup page. The standalone rename
dialog and duplicate rename menu were removed; the version name is edited through
the same version page. Preview saves now update both settings and list labels.
The HTML kit mirrors the single-line headings, table geometry and readonly drawer.

Shared/Web types, overview interactions (including column geometry and six-stage
state checks), actual Web-adapter behavior and creation regression passed after
this correction. The kit build and five verification tests also passed. This
remains local-only and awaits the owner's visual review and release instruction.

## Owner simplification, 2026-11-28

The latest owner review supersedes the previous hanging-icon and eight-column
layout for overview sections. Project-summary and compilation-version headings
have no icons, and their content/borders span the entire page container without
an extra inset. Page-level branding/header icons and other creation-page headings
are unaffected.

The version table has six columns: sequence; version name with six-segment progress
and responsible person; version requirements; material count; latest activity;
actions. Version requirements use two aligned lines for volume/scope and quality/
pages. Quality is projected from each version's saved requirements. Phase names,
execution state and completion count live only in the DS progress tooltip, also
available by keyboard focus. Empty progress remains six neutral segments and never
pretends that missing workflow records are a recorded zero-percent result.

The existing 64px sequence, 128px action column, 16px right inset and centered
column headings remain. Materials show a number only and open the correct readonly
drawer; results remain available through the version's existing menu/drawer.
The shared edit page and single readonly drawer are retained.

Verification: shared/Web types and 31 service tests pass, including independently
stored version-quality projection. Overview DOM checks cover the six-column order,
icon-free headings, six-stage states, tooltip focus, numeric material entry and
shared drawer/edit behavior. The actual Web-adapter regression also passes. The
HTML kit follows the same simplified layout. No publication was performed.

## Progress-column and browser-bottom correction, 2026-11-28

The latest owner review separates progress again, immediately after version
requirements. The table has seven columns: sequence; version/owner; requirements;
progress; material count; activity; actions. Requirements are 200px, progress
176px, materials 96px, activity 144px, with the existing 64px sequence and 128px
action column. Version name uses the remaining width. Progress visibly names the
stage/completion state and retains the six-segment bar; the tooltip adds details.

The global scroll hint is anchored to the browser viewport bottom, never to a
short page's content edge. It is portaled to document.body and uses fixed
positioning with a 6px/safe-area inset. Horizontal position still follows the
visible main content region, excluding auxiliary panels. The original scope is
retained through a hidden anchor; scrolling and content/iframe observers continue
to determine more/end state without being affected by the hint itself.

Shared/Web types and overview interactions pass. A DOM-geometry regression covers
short content below a taller browser viewport, more/end changes, actual scroll
completion, resizing/side-panel centering, portal placement and hidden/absent
scroll regions. These checks are not browser pixel acceptance. The HTML kit shares
the same progress column, labels and browser-bottom anchor. Local-only; no release.

## Balanced columns and two-line version identity, 2026-11-28

The owner screenshot revealed that inline-flex name/person elements still shared
one line and the version column absorbed all surplus width. An explicit column
flex wrapper now puts the version name first and avatar/person on the second line
with a 4px gap. Sequence and action widths remain 64/128px. The remaining width is
distributed 30/20/20/12/18 percent across version, requirements, progress, materials
and activity, replacing the surplus-only name column. The HTML kit mirrors this.

Actual browser inspection was attempted but ended because browser access could
not verify the current URL's eligibility. No browser visual acceptance is claimed.
