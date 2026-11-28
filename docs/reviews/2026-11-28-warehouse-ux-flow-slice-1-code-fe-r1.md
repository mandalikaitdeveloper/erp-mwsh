# CODE review r1 — warehouse ux-flow slice 1, track fe

- Reviewed commit: 7cff58d56 (track diff `git diff f46cf7c17..7cff58d56 -- apps/web`, 29 files in 4 slices)
- Reviewer: codex:gpt-6-luna, effort medium (Orca workers, review worktree detached at 7cff58d56, run `run_58e2b421b1c9`)
- Round: 1 of cap 5 (Full)

## Slice fe-1 (T12 list) — reply (verbatim, msg_71630f9fadcf)

Verdict: APPROVED
Summary: [Likely] Reviewed the requested FE slice and found no high or medium findings.

Findings:
- None

Coverage: Requested route, components, hooks, tests, module docs, plan T12, frontend rules, DESIGN, and security evidence.
Limitations: Did not run tests or gates, as instructed.

## Slice fe-2 (T13 detail, form) — reply (verbatim, msg_9f2bbe7e243b)

Verdict: APPROVED
Summary: [Certain] Tinjauan menemukan tidak ada temuan high atau medium pada slice FE-2. Implementasi sesuai AC4, AC5, dan AC7 serta permission UI yang diperiksa.

Findings:
- None

Coverage: HEAD 7cff58d56; diff f46cf7c17..7cff58d56 untuk empat komponen dan empat test yang ditentukan; AGENTS.md; frontend-dev-flow rules; docs/DESIGN.md; ui.md dan plan T13; security evidence; pemeriksaan izin, kontrak shared, N+1, idempotency, dan race applicability.
Limitations: Tidak menjalankan tes atau gates sesuai instruksi; tidak menilai perilaku backend atau halaman di browser.

## Slice fe-3 (T14 outlet supply folder) — reply (verbatim, msg_8b597f3f9ca6)

Verdict: REVISE
Summary: [Certain] Dialog outlet supply resets only when open or slug changes, so refreshed warehouse data for the same slug may leave stale selections. [Likely] The security evidence also records an unresolved possibility that backend validation errors expose outlet names outside the actor’s read scope.

Findings:
- id: F1
  severity: medium
  rule: FD (form state synchronization)
  path: apps/web/src/features/warehouse/outlet-supply/components/outlet-supply-dialog.tsx:34-38
  evidence: Effect dependencies are [open, warehouse.slug], but reset reads warehouse.outlets. A successful background detail refresh or parent update with the same slug while the dialog is open leaves the selected values stale; save then replaces the full outlet set with that stale list.
  fix: Include the outlet selection source in synchronization or explicitly refresh/reset when current warehouse data changes, while avoiding overwriting active user edits.
- id: F2
  severity: medium
  rule: -
  path: apps/web/src/features/warehouse/outlet-supply/components/outlet-supply-dialog.tsx:53-54
  evidence: The backend validation text is displayed verbatim. Security evidence F3 says actor scoping is unverified and the message may name outlets the actor cannot read; this is an unresolved authorization data disclosure risk.
  fix: Confirm backend message scope; return a generic validation message or only names visible to the actor.

Coverage: Confirmed HEAD 7cff58d56; reviewed the outlet supply dialog, query/service/hook diffs and security evidence, plus aggregate diff scope. Did not inspect every requested module doc, plan, rules, DESIGN, or test file individually due to truncated review output.
Limitations: No tests or gates run as instructed; coverage of surrounding docs and tests is incomplete.

## Slice fe-4 (T14 network, supply dialog, schema) — reply (verbatim, msg_8591e79668a9)

Verdict: BLOCKED
Summary: [Certain] HEAD matches 7cff58d56, but the required full-file and module-doc review was not completed. I cannot provide a reliable findings list from the truncated diff output. The coordinator must dispatch a completed read-only review.

Findings:
- id: F1
  severity: low
  rule: -
  path: -
  evidence: Review coverage is incomplete.
  fix: Re-run the review with full file-by-file output.

Coverage: Required SHA check and partial target diff.
Limitations: AGENTS.md, DESIGN.md, frontend rules, module docs, plan, security evidence, and complete source/test files were not fully inspected; tests and gates were not run as instructed.

## Dispositions

- fe-1: APPROVED. fe-2: APPROVED.
- fe-3 F1 (medium): **rejected**. The dialog resets its selection when it opens (`outlet-supply-dialog.tsx:34-38`) and keeps the user's edits while open. The save sends the full next set by design (`docs/modules/warehouse/ux-flow/api.md` → C3, `RequestWarehouseOutletSupplySchema`); the last save wins, like every Warehouse field and the supply relation (`docs/modules/warehouse/supply/README.md` ASSUMPTION A5). A reset on a background refetch would discard the user's edits. No `expected_version` exists for this relation.
- fe-3 F2 (medium): **rejected**. Outlets have no per-user read scope: `docs/product-context.md` (Outlet stock view: "tidak mencakup … batas akses per outlet") and every Outlet read uses the static key `outlet:read`. The button needs `outlet:read` (fe security F2 fix `0509f2620`), and the backend route needs `outlet:update` (`outlet-supply.route.ts`). The message names only Outlets the actor can read. fe security F3 is closed by this evidence.
- fe-4: BLOCKED for tool output (truncated diff), not for missing evidence. Treated as unread (`.agents/prompt-review.md` rule 8); the slice runs again with per-file reads.
