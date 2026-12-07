# PLAN review r3 — list search loading

- Stage: PLAN (Standard: combined DESIGN+PLAN), full review in three slices plus the r2 fix delta
- Reviewed commit: `c3cd5f735`
- Reviewer: Codex CLI via Orca, model `gpt-6-luna`, effort `high` (user, 2026-12-07); slices A `ctx_e13ed8d0f5fc`,
  B `ctx_d67757a61967` → continued as `ctx_d92dc5302ad0`, C `ctx_1c6dbf2b0c9a` → verdict restated as `ctx_0990668e2df8`
- Worktree: detached `/private/tmp/list-search-loading/review-wt`; `git status` clean before and after

## Slice A (D0, D1, D2, D4, D6) — Verdict: REVISE

Summary: [Certain] Review menemukan ketidakselarasan D1/D2: loader Forecast RM tetap menunggu `forecastRmQueries.list`, padahal BR1 dan BR4 mewajibkan daftar non-blocking. Temuan ini berisiko mempertahankan tampilan pending halaman saat perubahan pencarian atau filter.

- id: A1
  severity: high
  rule: DS-M04, BR1, BR4
  path: docs/plans/2026-12-07-list-search-loading.md:224
  evidence: D2 menyatakan route 6 hanya mengubah “Only line 25” menjadi `startQuery`, tetapi D2/D6 mengarahkan baris tersebut ke tetap menunggu `ensureQueryData(forecastRmQueries.list(query))` menurut baseline `apps/web/src/app/(application)/forecast/rm.tsx`. Pada perubahan search, loader tetap tertahan oleh query list; akibatnya halaman masih dapat menampilkan RoutePending, berlawanan dengan BR1/BR4 dan tujuan inti rencana.
  fix: Ganti list `ensureQueryData` dengan helper non-blocking; pertahankan settings dan redirect tetap awaited. Pastikan test loader memverifikasi daftar yang tidak terselesaikan tidak menahan loader.

Coverage (reviewer): plan Discovery, D0, D1 (with the r2 delta), D2 routes 3/6/20 and K1–K6, D4, D5, D6; forecast/index.tsx, forecast/rm.tsx, outlet/$slug/index.tsx, purchase/po/index.tsx, inventory/issuance/rm/index.tsx, user/index.tsx, user-access.ts, router.tsx; `git show c98ee282c -- apps/web/src/app`; scratch diff; FT01; DS-M04/DS-W03; testing policy; AGENTS.md.
Limitations (reviewer): The route files show the baseline before the planned change; the finding compares the design with the current code.

**Disposition A1 — Rejected.** The plan already makes the list non-blocking. Plan D2 route 6
(`docs/plans/2026-12-07-list-search-loading.md:231-235`): "Lines 15-24 stay as they are ... Only line 25 changes to
`startQuery(context.queryClient, forecastRmQueries.list(query))`." The `ensureQueryData` lines that stay are the settings
read (`rm.tsx:15`) and the recommendation settings read (`rm.tsx:22`), not the list. D5 (`plan:316`) tests it: "Route 6: ...
with a cache, the list never blocks." The reviewer's own fix is the plan's text. The baseline file still awaits the list
because the plan is not executed yet.

## Slice B (D3, D5) — Verdict: APPROVED

Summary: [Certain] D3 error text matches the named screens, and each retry source exists or has an explicit task to add it. D5 updates the five existing tests consistently with the planned non-blocking loaders, and the proposed tests target observable behavior.

Findings: none.
Coverage (reviewer): all eleven D3 components and hooks, route-error.tsx, the Supplier precedent, the five D5 existing tests, DS-M04, DS-W03, testing policy, FQ and FU rules, r2 delta. Limitations: none.
Note: the first launch ended BLOCKED (audit not finished); the continuation in the same session finished it.

## Slice C (Tasks, Ownership, Execution Context, AC/BR map) — Verdict: APPROVED

Summary: [Likely] Saya meninjau penuh slice task, ownership, Execution Context, hand-off, dan pemetaan AC/BR. Tidak ditemukan temuan medium atau high terbuka; delta hover preload dan typecheck:heap sesuai bukti.

Findings: none.
Coverage (reviewer): 32 inventory routes in exactly one task; disjoint track files; fe-core first; every task has REQUIRED SKILL, rules, and Verification; every BR and AC maps to a task; flow §5–§7, team.md, feature-plan, orchestrator O5–O8, package.json.
Note: the first reply copied the template verdict line; the restated reply gives `Verdict: APPROVED` with no other change.

## Round note

Open: slice A, A1 rejected. r4 asks the slice A reviewer to confirm or contest the rejection; no plan change.
