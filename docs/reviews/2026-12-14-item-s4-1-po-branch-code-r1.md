# Review — item S4-1 whole-branch CODE delta (QA phase, T29)

- Stage: CODE, whole-branch delta, round 1, 5 parallel slices at high effort
- Reviewed commit: `b3550664c` (branch `feature/item-s4-po-qc`). Earlier code was reviewed in the fe and be track records.
- Reviewer: codex gpt-6-luna high (Orca, detached review worktree)

| Slice | Scope | Verdict |
|---|---|---|
| w1 | T25 and T34 shared contract (`f4e018122`, `3899d4fa3`, `4293fcd24`) | APPROVED |
| w2 | T34 BE cleanup and later BE test fixes (`e5d4afb34`, `75d26fbb0`, `094884dd1`, `8b8c95410`) | APPROVED |
| w3 | T34 FE cleanup (`6b8118e0b`) | APPROVED |
| w4 | Conflict resolution of staging sync 2 (`git show --remerge-diff 6727e4710`) | APPROVED |
| w5 | Conflict resolution of staging sync 3 (`git show --remerge-diff 9322358cd`) | REVISE |

## Findings and dispositions

| ID | Severity | Finding | Disposition |
|---|---|---|---|
| QA1-w5-F1 | medium | The old-row shipment save response (`tracking.shared.ts:472`) still emits `rm_code`, `rm_name`, `paired_fg`, outside the item-only shipment item of the shared contract | Rejected. Plan N14 keeps the old-row shipment save open as the legacy QC entry until S4-2, and N15 types its response with internal API schemas (`LegacyTrackingShipmentItemSchema`, `TrackingShipmentSaveResultSchema`). No screen reaches the path (the PO Tracking detail of an old-row PO is 404). S4-2 closes it |
| QA1-w5-L1 | low | No test for set and delete of a production batch on an old-row PO (404) | Accepted. Tests added in `c021c9e09` |

## Baseline (plan O7 step 1, at `b3550664c`)

All green except the full API suite (4 red tests whose fixtures used the RM path: forbid-act-as route list, forecast
sign-off AC16, AC45, BR30). Fixed in `c021c9e09`; the full suite then ran 12896 pass, 0 fail.

Closed: APPROVED (all findings dispositioned) at `c021c9e09`.
