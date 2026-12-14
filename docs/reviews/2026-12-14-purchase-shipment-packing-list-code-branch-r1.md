# CODE review round 1: Packing List as the main shipment document (Codex gpt-6-luna medium)

Verdict REVISE, then fixed. Raw output: /tmp/purchase-packing-list/out-code-r1.md

- **F1 (medium): `KIND_ORDER` lists only two kinds and could drop `OTHER`.** Accepted as a robustness fix. `ARRIVAL_DOCUMENT_KINDS` holds only `SURAT_JALAN` and `PACKING_LIST` (`incoming-forms.ts:59`); `OTHER` exists only as a label of stored files, so the menu never offered it. The order is now derived from `ARRIVAL_DOCUMENT_KINDS` with `PACKING_LIST` first, so no kind can be dropped.
