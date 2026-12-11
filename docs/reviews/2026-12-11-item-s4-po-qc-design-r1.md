# DESIGN review r1 — item S4 PO and QC on items

Reviewed SHA: 162434364
Reviewer: codex gpt-6-luna, effort high (Orca worker, detached review worktree)
Author: claude-opus-5-5
Note: the worker ended without `worker_done`; the reply was read from its session log. Its Limitations say it did
not open every named source, so round 2 runs as three parallel slices over the whole target (user, 2026-12-11).

Verdict: REVISE

## Findings and dispositions

- F1 (high, D13) `data.md:60` — "frozen" factor recomputed from the current conversion; behavior on a later
  conversion edit not stated. **Accepted.** The ratio is written only when the line unit is set or changed and is
  never recomputed after a conversion edit. Applied: `data.md` Field meaning, `flow.md` unit steps, README BR8, AC28.
- F2 (medium, D13) `data.md:49` — unique `(po_id, item_id, unit_id)` with NULLs distinct. **Accepted as a
  clarification.** The unit CHECK makes all three columns non-null on item rows, so the key always applies there;
  old rows have NULLs and never take part. The service also refuses a duplicate with 422 and maps P2002.
  Applied: `data.md` Models.
- F3 (medium) `README.md:178` — `DECIMAL(20,6)` cannot hold 100/3; AC26 would compute 99.999999 KG.
  **Accepted.** The line keeps an exact ratio `item_unit_ratio_n` / `item_unit_ratio_d` (`Ratio` of
  `packages/shared/src/lib/unit-ratio.ts:2-6`). Applied: `data.md`, `flow.md`, `api.md`, `ui.md`, AC26, AC29.
- F4 (medium) `api.md:29` — "active PO" and the concurrent save are not defined. **Accepted.** BR11 names the
  statuses (`purchase-order.shared.ts:31-36`), the source, and the month (`po.service.ts:1290-1300`); `flow.md`
  Locks names the `FOR UPDATE` row lock in id order (`po.service.ts:1336-1347`; the earlier `FOR SHARE` text was
  wrong). Applied: README BR11, AC30, `flow.md` Locks.

Candidate lessons: an Orca reviewer can finish without `worker_done`; read the reply from `~/.codex/sessions`.
