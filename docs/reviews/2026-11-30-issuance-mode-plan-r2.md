# PLAN review r2 — issuance-mode

- Reviewed commit: e662f8266 (delta eaf025e32..e662f8266)
- Reviewer: Codex CLI (Orca worker, dispatch `ctx_9d05723def30`), model `gpt-6.2-sol`, effort `high`
- Author: Claude Code (`claude-opus-5-5`)
- Review worktree `git status --short` before and after: empty (review valid)

Verdict: REVISE
Summary: [Certain] The delta, the sixteen r1 dispositions, and the test path configs were checked. The active Forecast RM order, the web flag race, and the RM check before the write still need explicit decisions.

Previous findings (reviewer): P1, P3–P7, P9–P13, P15, P16 fixed; P2 → P21; P8 → P18; P14 → P22.

## Findings and dispositions (all accepted; fixed in the next commit)

- P17 medium (D10, BR11) — active Others with `sortBy=need_produce` still sort by stored `rm_forecasts` and need a stored row (`rm-forecast.read.shared.ts:375-395`, `:419-438`) while the overlay shows FG_BOM. → N8: while active, the Others list and report use `fetchRmPlanningScope` with an Others filter; T10 tests the FG_BOM order and an Others RM without a stored forecast; `buffer.sort.test.ts` fixture changed.
- P18 medium (FD05, BR4) — an old refetch can overwrite a 409 false. → N6: one flag version counter for answers and authoritative false; T14 test.
- P19 medium (FD01) — `features/auth/auth.service.ts:5-12,66-67` imports the local DTO. → added to T14.
- P20 medium (BR4, L268) — Pilih semua (`permissions-dialog.tsx:113-117`) and the full diff/payload can send hidden keys after a mode flip. → T19 freezes RM Issuance keys while hidden; tests for select all and clear all across a flip.
- P21 medium (D12, D14, T07) — the Serializable snapshot can miss a soft delete before the plain re-read. → N1: `FOR SHARE` on the RM row after the mode lock; 404 or P2034 → 409; T7 tests both schedules.
- P22 medium (FQ06) — no QA path without browser approval. → T24: `test:ui` evidence, else `not verified` and the sign-off waits.
- P23 low (H06) — role endpoint path. → `PUT /api/app/rbac/roles/:id/permissions`.
