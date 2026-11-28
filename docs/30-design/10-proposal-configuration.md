# Proposal creation and version configuration data contract

Accepted flow (2026-11-28): Create project, First-version configuration,
This-version materials, Output format, Configuration summary. Navigation does
not require previous steps to be complete. Final creation validates the entire
configuration and requires confirmation. Incomplete input is a private draft.

## Ownership and types

The executable types live in
`portals/packages/shared/src/proposal-configuration.ts`. Public business numbers
are separate from immutable runtime project IDs; opaque IDs are never labels.

| Record | Owned fields |
| --- | --- |
| Project information | number, name, shortName, tenderNumber, customer, agency, ownerId, deadline, description |
| Version settings | label, ownerId, bidder, authorizedRepresentative, scopeMode/lot, writing requirements, title, documentName, templateFileId |
| Version inputs | original files with role/name/content; exact library resource ID/version pins |
| Draft | creation request UUID, project, version, inputs, step 1..5, sourceId, startStage, reuseLibrary, schemaVersion 1 |

Bidder and authorized representative form row two of First compilation version.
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
Draft writes never create a project or start a model job.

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
- POST projects/{rootId}/compilations retains existing source/start-stage and
  independent-container behavior, with validated version settings and inputs.

Creation and edits use the existing serialized configuration mutations. A
completed write returns revisions for the next edit; stale revisions fail rather
than overwriting another member. Busy compilations and archived projects keep
their existing write guards. Publication uses the existing protected image path.
