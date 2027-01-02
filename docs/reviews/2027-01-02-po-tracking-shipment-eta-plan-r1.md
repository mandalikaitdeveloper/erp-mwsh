# PLAN review r1 — PO tracking shipment ETA

Reviewer: codex:gpt-6-luna high (Orca, dispatch ctx_625989f3ef40). Reviewed commit: 4db2f580b.

Verdict: REVISE

Findings:
- F1 medium (L217, L268): T14 has no rendered UI case for AC2 (entry order) and AC5 (no unshipped line).
  Disposition: accepted. T14 Verification names both cases with their rendered values.
- F2 medium (H06, T08): api.md promises that a stored replay without `po_eta_lead_days` parses; no test proves it.
  Disposition: accepted in part. A key stored before the release holds a hash over `eta_date`, so the same key with the
  new body returns 409 `IDEMPOTENCY_CONFLICT` before the parse (`tracking.service.ts:765`). api.md now states that, and
  T10 (N3) adds that legacy key case.

Coverage and limitations: see the reviewer reply (read-only, no tests run).
