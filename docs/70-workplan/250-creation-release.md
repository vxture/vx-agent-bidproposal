# Project and compilation creation release

Owner authorized end-to-end quality review and publication on 2026-11-29. This
supersedes the local-only instructions for batches230/240. Continue in the existing
product checkout and retain its accepted changes. Do not modify the parked RUYIN
checkout, platform service, credentials or production data outside normal product
operations. No database migration is planned.

## Plan and acceptance

1. Audit shared project creation and first/new/edit version routes: ownership,
   source inheritance, private drafts, final validation, retries, revisions,
   workspace/member authorization and cancellation/error recovery.
2. Repair demonstrated defects; simplify repeated or obsolete layout rules while
   preserving accepted cards, typography, actions and AI dock behavior. Inspect
   export persistence, render identity/cache and actual header/footer generation.
3. Run appropriate shared/Web types, complete product tests, layout regressions,
   build/artifact checks, secret scan and repository guardrails. Record limitations.
4. Commit all accepted product changes on the current feature branch, open a PR,
   pass required checks, squash merge and verify the exact main revision.
5. Tag the next unused patch release through the protected deployment workflow.
   Respect the production reviewer gate. Verify health/readiness, authorization,
   shipped assets and preservation of the original project/document/file baseline.

## Status

Owner review during the audit: template selection spans two content columns,
aligned with the project-name input and page-format control. Include it in release.
The catalog create action explicitly opens project creation, including when a
saved version draft or preview tab is present. Version identity has a leading
document icon spanning its two lines; row hover/focus also highlights more actions.
The icon uses the standard20px DS size inside a padded32px subtle primary container.

- Audit: complete for the registered creation/overview scope.
- Fixes and local verification: complete; formal Linux artifact/layout gates follow.
- PR and exact-main checks: pending.
- Deployment and post-release verification: pending.

Prior acceptance is recorded in230-project-overview.md and240-shared-version-setup.md.
The offline HTML kit is maintained separately and is not a runtime deployment.

## Findings and evidence

Durable submit success now releases the form and navigates to its saved project or
version even if refreshing the outer collection fails. Source-branch changes commit
their selection only after the source configuration loads; failures retain the
previous stage/inputs. Navigation/unload guards include source/file operations.
Removed retired setup selectors and formatted the changed persistence/export paths.

Complete application/workflow/native test suites pass, along with all package
types, desktop artifact reproducibility, six governance checks and deployment-script
scenarios. Shared adapter interactions cover failed checkpoint retention, inherited
source failure, successful create/edit despite collection-refresh failure, exact
targets/revisions and no writes to shared project metadata. Four OOXML regressions
pass locally. The image build additionally runs a real Writer test for configured
six-slot furniture, page/total fields, starting32768 and resulting DOCX/PDF files.

Windows app compilation succeeds, but final standalone tracing cannot create
required symlinks under this host's permissions. The unmodified Linux CI build
and artifact smoke remain mandatory. No local workaround changes publishing output.
Baseline health/readiness is v0.3.16 /6938fed1. No SQL/env/storage migrations.
Direct authenticated record-level production inventory is not available from this
chat; retain encrypted volumes and verify all accessible health/auth/artifact gates.
