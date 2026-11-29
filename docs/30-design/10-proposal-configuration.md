# Proposal creation and version configuration data contract

Accepted flow (2026-11-28): a separate Create project page checkpoints shared
information and tender inputs, then opens the shared Version configuration page.
First/new/edit versions use the same four tabs: Version configuration, This-version
materials, Output format, Configuration summary. Navigation accepts incomplete
input. Final creation validates the entire configuration and requires confirmation.
Next writes only the caller's private draft; the final confirmed initial request
creates the project and first version together. Existing-version saves never
modify shared project information.

Creation routes are projects/new/project and projects/new/version. The legacy
projects/new entry restores the draft's page/tab and replaces its history entry
with the corresponding route. Changing these two routes preserves the same draft
controller and loaded catalogs. Checkpoint failures retain the original page and
values. Native history and explicit Back retain values; explicit page transitions
checkpoint the active tab, inputs and request UUID. Later versions use the existing
projects/{root}/versions/new/{source?}; edits use versions/{id}/edit. These share
the version-page structure, navigation, footer and validation.

## Ownership and types

The executable types live in
`portals/packages/shared/src/proposal-configuration.ts`. Public business numbers
are separate from immutable runtime project IDs; opaque IDs are never labels.

| Record | Owned fields |
| --- | --- |
| Project information | number, name, shortName, tenderNumber, customer, agency, ownerId, deadline, description |
| Version settings | label, ownerId, bidder, authorizedRepresentative, scopeMode/lot, writing requirements, title, documentName, templateFileId, optional pageFurniture |
| Version inputs | original files with role/name/content; exact library resource ID/version pins |
| Draft | creation request UUID, project, version, inputs, step 1..5, sourceId, startStage, reuseLibrary, schemaVersion 1 |

Bidder and authorized representative form row two of Compilation version.
They are not project defaults. Each version keeps a frozen project snapshot,
its own identity, input pins and delivery settings. Project edits do not update
old snapshots or old output. Summary/details are read-only until explicit edit.

## Persistence and isolation

Use the existing encrypted runtime document store and file stores. This feature
adds no SQL/Prisma tables or column grants and requires no database initialization.
The existing authenticated organization/workspace namespace, encryption keys and
product authorization apply. No unencrypted copy or client secret is introduced.

| Document key | Scope | Contents and concurrency |
| --- | --- | --- |
| runtime_auth_proposal_{rootId} | workspace/product library | schemaVersion, project value, responsible person and bounded edit history; CAS revision |
| runtime_auth_version_configuration | original runtime container for each version | schemaVersion, value, frozen projectSnapshot, original fileRoles, edit actor/time; CAS plus plan/delivery/selection revisions |
| proposal_draft_{sha256(memberId)} | workspace/product library | schemaVersion 1 normalized draft or null; private member scope; CAS revision |
| runtime_auth_creation_{sha256(memberId:requestId)} | workspace/product library | schemaVersion, canonical payload hash, creating/ready state, reserved project ID and initialization payload |
| bid_plan | each version | responseScope, frozen projectInformation, versionInformation identity, writing requirements; existing revision/approval rules |
| bid_delivery_settings | each version | document title, template and version-frozen output fields |
| runtime_auth_compilation_* | existing workspace version registry | existing version group plus reserved initialization setup and source/start snapshot |

Large original bytes are encrypted file blobs after initialization; the draft
and pending reservation retain bounded base64 until creation can finish. Ready
reservations omit file input bytes. Published lists hide creating containers.
Retrying the same request reuses its reserved container, including after restart;
changing the payload for the same request is rejected. Files use deterministic
per-container IDs so initialization retry does not duplicate an original.

## Validation and compatibility

Draft normalization checks structure, lengths, types, UUID, origin, file encoding,
20 MiB total originals, 15 originals and 100 pins. It does not require a tender,
project name, version name or valid final target-page range. Unknown keys are
discarded. Missing legacy fields get safe defaults. The saved step is restored.
Draft writes never create a project or start a model job. Step1 identifies the
project page; legacy steps2..5 now identify the four shared version tabs. This
keeps schemaVersion1 and existing encrypted drafts compatible without migration.

Final creation validates shared metadata, known member IDs, version settings,
one tender original, canonical file encoding, total sizes, at most one DOCX
template, resource availability and completed readings, duplicate pins, business
number uniqueness and workspace capacity before exposing a project. The shared
client validator presents issues together with links to the relevant step; the
server repeats authoritative checks. Errors retain the entered draft.

Unversioned legacy documents are format zero. Reads do not rewrite them. New
writes carry schemaVersion 1. A legacy bidder falls back from the frozen version
snapshot/old plan when the version field is absent. Explicit empty version
identity remains empty. Legacy shared bidder data is preserved historically but
cannot be edited as shared project information. Anonymous structured planning
and writing context omits both identities. Existing outputs are never rewritten.

## Header, footer and page numbering

`page-furniture.ts` defines the optional version-owned `PageFurniture` value.
Its source is custom configuration or preservation of the selected DOCX template.
Header and footer each have left/center/right slots: none, project name, file
name, tender number, page fields or custom single-line text (at most 120 chars).
Custom configuration also owns page-number format (page and total, page only,
fraction), starting number 1..32768, cover visibility and two separator-line flags.
Hiding cover furniture does not exclude that page from the document's total.
The six writing controls use volume/scope/pages, then quality/figures/supplier
presentation. Specified lots and custom scope expand beside their selector.

The output section is a full-width DS Card. Its template-source dropdown precedes
four aligned rows: header contents, footer contents, page format/start, page options.
The start-number control uses the DS InputGroup. Template-source selection is
independent of concrete file management; compilation continues selecting the actual
template. Existing file IDs/pins are preserved when adjusting display configuration.

New versions receive defaults; missing legacy values remain optional in storage
and receive a UI default when edited. Drafts preserve unfinished values, including
an empty numeric input represented as zero; final validation checks the range and
nonempty custom text. Existing draft schemaVersion1 does not change. Both initial
creation and later version initialization/editing write the same furniture to
version configuration and bid_delivery_settings. No project field is added.

The product render endpoint accepts optional pageFurniture alongside the existing
render input, validates and pins it in runtime_auth_render_{id}, and strips it
before calling the published runtime package. Reusing that request ID with changed
furniture fails. A furniture snapshot participates in the render cache key and is
forwarded only to the product's layout adapter. The delivery manifest retains the
snapshot so editing it marks a previous export stale. Requests without it retain
the existing cache behavior; historical exports are never rewritten.

Custom Web layout writes three aligned cells in each header/footer with real Word
PAGE and NUMPAGES fields, the selected starting number, cover rule and separators.
It preserves template paper/body styles. Explicit template mode also preserves
the template's page furniture and starting number. Without a template it uses the
existing standard A4 layout. Native desktop layout is outside this implementation.
Local verification covers document structure and adapter inputs. Actual Writer/PDF
rendering remains unverified on machines without the document-layout engine.

## Endpoint surface

All endpoints use existing session/C2/member/CSRF and same-workspace project
guards. Host routes use the same runtime; there is no public anonymous write API.

- POST host/proposal-number allocates a public editable business number.
- GET/PUT host/proposal-draft reads/saves the caller's revisioned draft.
- POST host/proposal-extract and proposal-extract-file produce grounded metadata
  suggestions only. Files are read locally; keyword retrieval sends at most
  6000 characters to the metered gateway. These calls cannot create projects.
- POST host/projects with project/version/inputs/requestId initializes the
  project and V01. Confirmation is UI-side; server authority is validation.
- GET/PUT projects/{id}/project-configuration owns shared fields.
- GET/PUT projects/{id}/version-configuration owns one version and its inputs.
- GET projects/{id}/proposal-overview aggregates shared project information and
  all compilation summaries in one read. Progress comes from the existing workflow
  log; version requirements include their persisted quality tier and target pages.
  Initialization readiness stays separate. Material/output counts are scoped
  to each container. Latest activity uses recorded workflow/configuration/name/
  pin/file/task/job/render timestamps and never falls back to creation time.
  Empty/incomplete initialization remains visible without being resumed by reads.
  Summaries additionally include knowledgeCount and templateCount. Knowledge counts
  pinned non-template resources; templates count pinned template resources plus
  project-owned template files (explicit role or selected delivery template ID).
  Categories come from immutable pins, not current library metadata. Tender and
  attachment originals remain in materialCount and are not knowledge resources.
  The overview starts no task and writes no document; explicit operations retain
  the existing authorization and revision checks.
- POST projects/{rootId}/compilations retains existing source/start-stage and
  independent-container behavior, with validated version settings and inputs.

Creation and edits use the existing serialized configuration mutations. A
completed write returns revisions for the next edit; stale revisions fail rather
than overwriting another member. Busy compilations and archived projects keep
their existing write guards. Publication uses the existing protected image path.
