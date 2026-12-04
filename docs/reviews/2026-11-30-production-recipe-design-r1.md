# DESIGN review r1 — production recipe (item slice S3a-1)

- Reviewed commit: 3256c9cac
- Reviewer: codex:gpt-6-luna, effort high, Orca worker (Codex 0.172.0, Orca 1.4.282), detached review worktree, `git status` clean before and after each slice
- Author: claude:sonnet (Orca worker), positions SA and ARC (Mikael)
- Slices: A = README.md + product-context.md + modules/README.md; B = api.md, data.md, flow.md; C = ui.md
- Round verdict: REVISE (A REVISE, B APPROVED, C REVISE)

## Slice A — REVISE

Summary: Slice A documents a clear migration boundary and gives concrete business rules, screens, and integrity scenarios. One concurrency rule is internally inconsistent: save replay behavior conflicts with the stated stale-version contract.

- id: F1 (A-F1)
  severity: medium
  rule: D12, S11
  path: docs/modules/production/recipe/README.md:267 (the SOP row is at :405)
  evidence: SOP decision S11 says a replay with an old version returns 409, then says "a replay of the same version rewrites the same lines." BR33 says every recipe save increments the FG item version and a stale save returns 409. After the first save, replaying that same submitted version is stale, so both outcomes cannot apply.
  fix: Remove the same-version replay claim or define a distinct idempotency mechanism and specify how it interacts with version increments.
  Disposition: ACCEPTED. Checked README.md:405: the S11 row holds both sentences; BR33 increments the version on every save. Fix: remove the same-version replay claim; a replay after a committed save answers 409 STALE_VERSION and the client reloads (the BR33 path). No BR or AB changes.

Coverage (reviewer): slice A README, changed lines in product-context.md and modules/README.md, rule catalogs, DESIGN.md; scope split, Codebase findings, BR/AC/AB/Coverage/SOP, screen mappings, permission matrix, integrity scenarios (import idempotency, save/import/delete races, lock order, query counts).
Limitations (reviewer): README truncated under command output limited exact review of its latter sections; legacy readers spot-checked only.

## Slice B — APPROVED

Summary: [Certain] Slice B is consistent with BR36, the cross-module helper, FK Cascade, version check, and the documented lock order. Findings: none.
Coverage (reviewer): api.md, data.md, flow.md; README BR/AC/AB/SOP referenced; AGENTS.md rules, product-context.md, both rules references, item trash/edit code, relevant schema/migration, D09, D12-D14, S11.

## Slice C — REVISE

Summary: [Certain] One acceptance criterion tests a column picker that the UI design explicitly does not have. The rest matches the screen patterns, permission matrix, and LoadMoreStatus.

- id: F1 (C-F1)
  severity: medium
  rule: -
  path: docs/modules/production/recipe/README.md:289
  evidence: AC22 tests "print and CSV column picker", while ui.md:57 says "No picker on the screen" and sends default columns for CSV and Print PDF.
  fix: Change AC22 to test the default columns without DESCRIPTION in the CSV file and the print output, or design a picker.
  Disposition: ACCEPTED. Checked README.md:289 and ui.md:57. Fix: AC22 tests the default report columns (CSV file and print output) without DESCRIPTION; no picker (ui.md stays).

## Candidate lessons

- A rule that combines replay idempotency with a version bump contradicts itself when the version increments on every write (A-F1). Confirm the cause in the fix commit (L032).
