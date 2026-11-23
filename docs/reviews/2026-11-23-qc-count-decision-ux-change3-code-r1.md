# CODE review — qc-count-decision-ux change 3 (shipments capped at the shippable quantity)

## Round 1

- Stage: CODE per track (Full). Plan: `docs/plans/2026-11-23-qc-count-decision-ux.md` section "Change 3".
- be: reviewed commit `c1e310ecc` (diff `aef35ea2d..c1e310ecc`), builder Claude Sonnet, reviewer Codex `gpt-6-luna` high read-only. Verdict: REVISE.
  - F1 (medium, T01): AC44 tested on a one-item received-but-not-counted PO, not on a two-item PO with one item counted in full. Accepted: add the two-item test.
- fe: reviewed commit `49ba8b3c5` (diff `00955cb90..49ba8b3c5`), builder Codex `gpt-6-luna` high, reviewer Claude Opus high (`claude -p --tools Read,Grep,Glob`). Verdict: REVISE.
  - F1 (medium, BR31/BR32): `shipmentItemShippableQty` adds back the quantity of an arrived shipment. Accepted: add back only when `arrived_on` is null.
  - F2 (low, FF06): the column mixes base and live data during a conflict. Accepted: show "—" while stale.
  - F3 (low): exact-name query of "Alasan" misses a required "Alasan*". Accepted: regex query.
  - F4 (low, docs): BR32 "the tracking detail shows the shippable quantity" reads as a detail column that ui.md does not have. Accepted: T40 rewords BR32 (the detail API returns it; the sheet shows it).
- Raw replies: `/tmp/qc-count-decision-ux/c3-be-out.txt`, `/tmp/qc-count-decision-ux/c3-fe-out.txt`.

## Round 2

- be: reviewed delta `c1e310ecc..3adef942d` (HEAD `3adef942d`), Codex `gpt-6-luna` high. Verdict: APPROVED, no findings. F1 fixed (two-item AC44 test).
- fe: reviewed delta `49ba8b3c5..5569d913f` (HEAD `5569d913f`), Claude Opus high. Verdict: APPROVED, no findings. F1–F3 fixed; F4 goes to T40.
  - Reviewer note [Guessing]: an arrived shipment with no QC Incoming would keep its items editable. Not reachable: Tandai Tiba sets `arrived_on` and creates the QC Incoming in one transaction (`packages/shared/src/purchase/tracking/tracking.schema.ts:223`).
- Raw replies: `/tmp/qc-count-decision-ux/c3-be-r2-out.txt`, `/tmp/qc-count-decision-ux/c3-fe-r2-out.txt`.
