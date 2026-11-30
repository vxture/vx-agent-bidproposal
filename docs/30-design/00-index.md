# 30-design - Architecture, ADRs, domain design, DB schema

Design documents for this repo: architecture, architecture decision records
(`decisions/`), domain design, and database schema docs.

bidproposal's domain is the platform integration surface itself, so its business-face
database is the three contract schemas (`vx_provision` / `local_authz` /
`local_usage`) and nothing more - those names are reserved org-wide and a product
copied from bidproposal must not reuse them for its own domain data.

Domain documents use the strict org underscore family
`{kind}_{domain}_{NNN}_{slug}` (kind in data/design/ops), enabled once a product's
domain code is registered in the taxonomy domain-code table
(`070-docs-taxonomy.md` section 5).

## Subdirectories

- [10-proposal-configuration.md](10-proposal-configuration.md) - shared project,
  version and private-draft encrypted document contracts and compatibility.
- [20-writing-workflow-state.md](20-writing-workflow-state.md) - shared current
  validity projection, historical milestones and the six-stage Web frame (W1).
- [30-tender-execution.md](30-tender-execution.md) - durable Xiaoyu W2 execution,
  pinned evidence, human requests and structured requirement compatibility.
- [40-planning-execution.md](40-planning-execution.md) - W3 planning goals,
  stable outline identities, coverage, budgets and change impact.

- `decisions/` - architecture decision records (`ADR-NNN`, append-only, stable IDs)
