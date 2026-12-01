# CODE review r2 — item stock S7a, track be

- Reviewed commit: b60a52c24
- Reviewer: codex:gpt-6-luna high (9 slices of 2 files)
- Verdict: REVISE

Findings and dispositions (orchestrator):

- b1, b4, b7, b8, b9 APPROVED.
- b3 F1 medium (retry after the Warehouse went to Trash answers 404): rejected. The Warehouse Trash is a soft delete (findUnique finds the row at stock.service.ts:350; deleted_at checked at :360 after the in-lock replay at :356); a Warehouse with an item stock movement cannot be permanently deleted (BR48, AC78, FK Restrict). Confirmed by r3.
- b6 F1 medium (Ringkasan 422 test may pass for valid bodies): rejected. stock.report.test.ts:202-215 asserts 422 for each body separately on both routes; the suite passes. Confirmed by r3.
- b2 F1-F2 low (held locks without finally), b5 F1 low (AC59 response unchecked): accepted, fixed in b82fcdedc.
