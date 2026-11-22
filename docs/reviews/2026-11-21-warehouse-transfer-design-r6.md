# DESIGN review r6 — warehouse-transfer

- Reviewed commit: `e735cd014` (delta `fe6469222..e735cd014`, branch `feature/warehouse-transfer`)
- Author: `claude:claude-opus-5-5`
- Reviewer: `agy:gemini-4-neon-high` (AGY 1.5.12, `--mode plan --sandbox`), effort high (roster of this run).
- Round: 6 (fix-only round after the cap of 5; scope: fix-only). Verdict: APPROVED. Findings: 1 low. The loop is closed.

## Accepted risks (low only)

- F1 (low): the state diagram of `flow.md` and note N12 of the plan do not draw the request-send
  with `items` from `PACKING_LIST`; the transition table does. Disposition: accepted, not edited,
  so the approved commit stays valid. T25 (records) adds the two edges and fixes N12.

## Reply

Verdict: APPROVED
Summary: All four accepted round 5 findings (F1 atomic `Simpan dan Ajukan` via `POST /:slug/request-send` with optional `items`, F2 `Ubah (draft)` / `AC11` / prepare `Alert`, F3 `BR21`/`AC27`/`A4` `request-send` wording, and F4 `Open questions` / `A5`) and the 2026-11-21 `take` 1–500 revision are fixed cleanly with no high or medium defects introduced. One low consistency finding remains where the `flow.md` state diagram and `plan.md` note `N12` still show `request-send` starting only from `PREPARED`.

Findings:
- id: F1
  severity: low
  rule: -
  path: docs/modules/warehouse/transfer/flow.md:11-14 (with docs/plans/2026-11-21-warehouse-transfer.md:108-112)
  evidence: The delta updated the transition table at `flow.md:37` to `PACKING_LIST or PREPARED → PENDING_SEND_APPROVAL or READY_TO_SEND (request-send)` so `"Simpan dan Ajukan"` saves and submits in one transaction from `PACKING_LIST`. Directly above it, the Mermaid `stateDiagram-v2` (`flow.md:11-14`) still lists `request send` transitions only from `PREPARED` (`PREPARED --> PENDING_SEND_APPROVAL: request send, switch on` and `PREPARED --> READY_TO_SEND: request send, switch off`), omitting `PACKING_LIST`. Likewise, `N12` in `docs/plans/2026-11-21-warehouse-transfer.md:108-112` still states `The states are PREPARED → request-send → PENDING_SEND_APPROVAL (switch on) or READY_TO_SEND (switch off)` before describing `"Simpan dan Ajukan"` as one `request-send` with `items`.
  fix: Add `PACKING_LIST --> PENDING_SEND_APPROVAL: request send (with items), switch on` and `PACKING_LIST --> READY_TO_SEND: request send (with items), switch off` to the state diagram in `flow.md:11-14`, and update `N12` (`plan.md:109`) from `PREPARED → request-send` to `PACKING_LIST or PREPARED → request-send`.

Coverage:
- `/tmp/warehouse-transfer/design-r6/prev.md` (lines 1–61)
- `/tmp/warehouse-transfer/design-r6/delta.diff` (lines 1–169, full diff `fe6469222..e735cd014`)
- `/tmp/warehouse-transfer/design-r6/api.md` (lines 1–91)
- `/tmp/warehouse-transfer/design-r6/flow.md` (lines 1–150)
- `/tmp/warehouse-transfer/design-r6/data.md` (lines 1–149)
- `/tmp/warehouse-transfer/design-r6/ui.md` (lines 1–278)
- `/tmp/warehouse-transfer/design-r6/README.md` (lines 160–260, 385–447)
- `/tmp/warehouse-transfer/design-r6/plan.md` (lines 1–201)

Limitations:
- Read-only review with no shell access; did not run git commands or convention/gate checks, and relied on the provided `/tmp/warehouse-transfer/design-r6/` snapshot files for commit `e735cd014`.
- Per round 6 fix-only scope, did not audit unchanged pre-delta sections (`README.md` lines 1–159 and 261–384, `flow.md` lines 151–158) for medium or low issues outside the delta.

