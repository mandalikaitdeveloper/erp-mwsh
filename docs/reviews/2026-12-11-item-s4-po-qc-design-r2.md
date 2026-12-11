# DESIGN review r2 — item S4 PO and QC on items

Reviewed SHA: a0675113e
Reviewer: codex gpt-6-luna, effort high, three parallel Orca workers in one detached review worktree (user, 2026-12-11)
Scope: whole slice target per slice (r1 coverage was limited), plus the r1 fixes.

| Slice | Target | Verdict |
|---|---|---|
| 1 | data.md, flow.md, BR2/BR7/BR8/BR11/BR15/BR24 (data, migration, locks, unit math) | APPROVED, no findings (needed one nudge: ended its first turn without `worker_done`) |
| 2 | README purchase rules, api.md S4-1 | APPROVED, no findings (limitation: candidate and purchase-coverage references read selectively) |
| 3 | ui.md, BR9/BR13–BR16/BR22, api.md S4-2 | REVISE, 2 high, 3 medium |

## Slice 3 findings and dispositions

- S3-F1 (high) README BR13 — current code gives the FG option only to a Kertas Tester RM with a pair
  (`incoming-arrival.shared.ts:158-190`). **Accepted as a clarity fix.** BR13 is the user's D13 decision (a new
  rule for FG items), not current behavior; BR13 now says what it changes and that the item posts itself. AC12
  states the posting.
- S3-F2 (high) README BR16 — current sampling tests the snapshot text only. **Accepted as a clarity fix.** BR16
  now names the change in `lot-unit.shared.ts` and `sampling-plan.calc.utils.ts:112-117`, the units found by id,
  the name test on their current name, and the screen output.
- S3-F3 (medium) ui.md — corrections, cancel, and issue endpoints had no Elements rows. **Accepted.** Added rows
  for count correction and every goods issue action; cancel does not apply to item incomings (shipment-arrival
  BR10), so api.md now says "no change" for it.
- S3-F4 (medium) ui.md permission matrix — not per key. **Accepted.** One row per action and key, roles defined.
- S3-F5 (medium) ui.md and BR22 — the trigger of the interim 409 was "a document". **Accepted.** The trigger is
  `touchesIncoming` (`tracking.service.ts:664-669`): a file, a destination, or SJ data. BR22, AC23, api.md, ui.md.

Candidate lessons: a design review of a rule change must see that the rule is a change (name the code it replaces);
an Orca Codex reviewer can end its turn without `worker_done` (nudge with `orchestration send`).

## Round 3 (slice 3 delta, SHA 17f186d5b)

Verdict: REVISE. S3-F1 to S3-F5 fixed.

- R3-F1 (medium) ui.md permission matrix — QC reads that show PO references also need a PO category key
  (`packages/shared/src/rbac/permissions.ts:223`). **Accepted.** The matrix now states the scope rule (`:219` for
  PO Tracking, `:223` for QC) and the read rows name the category key.

## Round 4 (slice 3 delta, SHA b9811de9b)

Verdict: APPROVED. R3-F1 fixed; no new defect. DESIGN review closed: slices 1 and 2 APPROVED at a0675113e (r2),
slice 3 APPROVED at b9811de9b (r4). The later commits change only slice 3 files (`ui.md`, README BR13, BR16, BR22,
AC12, AC23, `api.md` S4-2 rows), which slice 3 reviewed.
