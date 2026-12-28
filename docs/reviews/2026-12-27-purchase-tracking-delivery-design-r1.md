# DESIGN review r1 — purchase-tracking-delivery

- Reviewed commit: 373f930217
- Reviewer: Codex CLI 0.179.0, model gpt-6-luna, effort high (user 2026-12-27 changed from medium; the medium run stopped unread, L557)
- Transport: cli, `codex exec -s read-only` in a detached checkout, CODEX_HOME=~/.codex
- Date: 2026-12-27/28

## Slice pu4-d1-s1

```text
Verdict: REVISE  
Summary: The ETA rules allow PO ETA revisions after a shipment exists, which conflicts with the recorded Q4 decision that PO ETA revisions apply before the first shipment. The rest of the reviewed requirements and screens are internally consistent.

Findings:
- id: S1-F1
  severity: medium
  rule: BR7 / user Q4
  path: docs/modules/purchase/tracking-simplify/README.md:269
  evidence: BR22 allows a PO ETA revision while status is `ORDERED` or `PARTIALLY_RECEIVED` and some quantity remains undelivered. Q4 says Purchasing revises the PO ETA before a shipment exists; after a shipment exists, the shipment ETA is revised. The UI also exposes `Ubah ETA` based on those BR22 conditions.
  fix: Restrict PO ETA revisions to before the first shipment, or reconcile BR22 and the UI with the recorded Q4 decision.

Coverage: Read AGENTS.md; product-context.md Domain Vocabulary; both slice files in full, including Business rules, Acceptance criteria, Clarifications, and SOP decisions; backend and frontend rule catalogs; and docs/DESIGN.md. Checked the cited source claims and the ETA decision against the slice requirements and screens.

Limitations: No tests or gates were run, as requested.
```

Disposition S1-F1: Accepted as a clarity fix, not a rule change. User R1 (2026-12-27) extended Q4: the PO ETA stays revisable while Belum dikirim > 0 after a partial shipment. BR22 is correct; add a Clarifications note that R1 supersedes the "before shipment" limit of Q4, and cite R1 in BR22.

## Slice pu4-d1-s2

```text
Verdict: REVISE  
Summary: The slice is broadly consistent with the recorded business decisions. One migration instruction names a trigger function that no longer exists under that name, so following it would miss the active QC trigger.

Findings:
- id: S2-F1
  severity: medium
  rule: D04
  path: docs/modules/purchase/tracking-simplify/data.md:126
  evidence: The migration says to replace `qc_arrival_sj_document_check`, but migration `20261221100200_qc_delivery_note_names` renames that function to `qc_arrival_delivery_note_document_check` at line 48. The active function and trigger must be identified by their post-rename names before adding the Packing List guard.
  fix: Name the current function and trigger after confirming the latest migration definitions, then describe replacing the active function.

Coverage: Read AGENTS.md, product-context vocabulary, both backend and frontend rule indexes, README Business rules and Acceptance criteria, SOP decisions, Clarifications, and all three slice files in full. Checked cited tracking search behavior, purchase coverage calculations, QC attachment deletion and physical receipt contract, and relevant migration history.  
Limitations: Did not inspect every implementation file listed in the request; review was limited to the cited claims and migration definitions relevant to this finding. No tests or gates were run.
```

Disposition S2-F1: Accepted. migration 20261221100200_qc_delivery_note_names/migration.sql:48 renames the function to qc_arrival_delivery_note_document_check.

## Slice pu4-d1-s3

```text
Verdict: REVISE  
Summary: The PU4 neighbor deltas are mostly consistent. One migration instruction names a trigger function that no longer exists under that name, so the proposed replacement would miss the active function.

Findings:
- id: S3-F1
  severity: medium
  rule: -
  path: docs/modules/purchase/tracking/data.md:129
  evidence: The migration says to `CREATE OR REPLACE` `qc_arrival_sj_document_check`. The latest migration renames that function to `qc_arrival_delivery_note_document_check` and points the attachment trigger at the renamed function (`apps/api/prisma/migrations/20261221100200_qc_delivery_note_names/migration.sql:48,146-152`). The shipment-arrival delta also names the old function at `docs/modules/purchase/shipment-arrival/README.md:327`.
  fix: Name `qc_arrival_delivery_note_document_check` in both design deltas and specify replacing the current function body while preserving its attached triggers.

Coverage: Read AGENTS.md, the product vocabulary, backend and frontend rule catalogs, DESIGN.md, the tracking README sections Business rules, Acceptance criteria, Clarifications, SOP decisions, all six slice files, and the PU4 change sections in the tracking and shipment-arrival neighbor docs. Checked the cited migration history and relevant schema evidence.  
Limitations: Did not run tests or gates, as requested.
```

Disposition S3-F1: Accepted. Same cause as S2-F1 in tracking/data.md:129 and shipment-arrival/README.md:327.


## Finding from the invalid medium run (verified by the orchestrator, carried into this round)

- id: M-F1 (medium run pu4-d1-s1, gpt-6-luna medium)
  severity: medium
  path: docs/modules/purchase/tracking-simplify/ui.md:217
  evidence: the `Ubah ETA` panel row `ETA saat ini` names permission "tracking write", while the detail shows the ETA with read.
  disposition: Accepted. Separate the read of the ETA (tracking read + category read) from the revision action (tracking write).


## Result

Verdict r1: REVISE (medium findings only; no high). Every accepted finding goes to the doc author in one fix batch; r2 is a delta round.
