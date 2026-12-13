# QA final review r4 (Amendment S3-C) — termin-tracking S3

- Reviewer: codex exec -s read-only, model gpt-6-luna, effort medium
- Spec: /tmp/purchase-termin-tracking-s2s4/code/qa-s3-r4/spec-q.txt

```text
Verdict: REVISE
Summary: **[Certain]** BB39–BB44 cover AC54–AC58, and WB11 covers BR36–BR38. AC55–AC57 combine multiple AC clauses in single black-box rows, contrary to the one-row-per-clause requirement.

Findings:
- id: F1
  severity: medium
  rule: L268
  path: docs/qa/2026-12-12-termin-tracking-s3.md:68
  evidence: BB41 combines three AC55 clauses: rejecting an edit without a document, saving an edit after attaching one, and allowing a received legacy shipment edit.
  fix: Split BB41 into a separate row for each AC55 clause.
- id: F2
  severity: medium
  rule: L268
  path: docs/qa/2026-12-12-termin-tracking-s3.md:69
  evidence: BB42 combines AC56’s rejection for unfinished item B with the successful shipment containing only finished item A.
  fix: Split BB42 into separate rows for the rejection and successful-save clauses.
- id: F3
  severity: medium
  rule: L268
  path: docs/qa/2026-12-12-termin-tracking-s3.md:70
  evidence: BB43 combines AC57’s successful note-only edit with the rejected quantity increase.
  fix: Split BB43 into separate rows for the note edit and quantity increase clauses.

Coverage: `/tmp/purchase-termin-tracking-s2s4/code/qa-s3-r4/q.diff`; `docs/modules/purchase/termin-tracking/README.md`; `docs/qa/2026-12-12-termin-tracking-s3.md`; `apps/api/src/test/purchase/tracking/tracking.shipment-documents.test.ts`; `apps/web/src/test/purchase/tracking/tracking-shipment-sheet.test.tsx`; `apps/web/src/test/purchase/tracking/tracking-form.test.ts`; `apps/web/src/test/purchase/tracking/tracking-detail.test.tsx````
