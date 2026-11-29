# Workspace panels and resource lists

Owner follow-up after v0.3.17: correct the global header, assistant/context panel
seams, resource/template list geometry, and assistant visibility persistence.
Continue in the existing product checkout; retain business data and parked repos.

## Plan and acceptance

1. Replace route-driven assistant visibility with one persistent application state.
   Navigation and task/context events must not reset the owner's open/close choice.
2. Use one48px DS header geometry for the global shell and both side panels.
   Keep panel contents inside their own columns, with one divider and isolated
   drawer layering. Verify narrow/wide mode and creation autofill composition.
3. Resource/template tables share a64px index/selection composite and64px centered
   single-menu action column. Flexible names and bounded short-information columns
   replace the project-table selectors that currently constrain names to64px.
4. Verify actual shared component interactions, selection/filter behavior,
   navigation persistence, types and DS usage. Update the existing preview assets.
   Continue the authorized quality/PR/release workflow after acceptance.

Browser UI automation was blocked by URL eligibility in the prior turn. Current
work uses supplied screenshots and source/DOM checks; do not claim pixel acceptance.

## Status

Implementation and targeted verification complete; PR/release checks follow.

The list uses shared DS Table/Checkbox/TableTitleCell pieces. The index and
checkbox occupy the same64px cell; hover/focus reveals selection, checked rows
retain it, touch devices keep checkboxes visible. Filtered select-all changes only
visible rows; template/knowledge selection is independent. The last64px cell has
one centered menu; Open original remains available there.

Removed route-forced assistant toggles. One stored browser preference is used by
the header, generic chat and project autofill. Generic chat remains mounted when
autofill is active, retaining unfinished input. Task-review events do not close AI.
All panel headers use DS ShellHeader at48px; the content breadcrumb is aligned.
The work column can shrink, drawer stacking is isolated below the shell header,
and the content-panel expand control stays inside its clipping boundary.

Actual served DOM interactions pass for both resource lists, selection/reset,
open-original menu, open/closed AI across five routes, reload restoration and chat
input retention. A real ProjectWorkspace/AssistantDock harness passes simultaneous
task-review/AI state, close/expand controls and matching header geometry. These
checks validate DOM/CSS behavior, not rendered browser pixels.
