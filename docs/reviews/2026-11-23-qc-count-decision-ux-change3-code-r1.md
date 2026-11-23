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
