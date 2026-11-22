# CODE review r1 (track be) — arrival-sj-document

Reviewed commit: a09080866 (`feature/purchase-arrival-sj-upload-be`; fork SHA 9fb78626f)
Reviewer: Codex CLI 0.170.0, model gpt-6-luna, effort high, `codex exec -s read-only`, new session
Builder: claude:sonnet
Target: `git diff 9fb78626f..a09080866 -- apps/api/ docs/reviews/`

## Reply

Verdict: REVISE  
Summary: [Certain] Route guards are present. Route tests miss required unauthenticated 401 checks for attachment download and delete.

Findings:
- id: F1
  severity: medium
  rule: T02
  path: apps/api/src/test/qc/attachment/attachment.routes.test.ts:92
  evidence: Download test checks success and 403, but no request without a token. Delete tests likewise check 403 and validation errors, but no 401.
  fix: Add unauthenticated download and delete requests; assert 401 for each.

Coverage: Files checked: module README, UI, API, data, flow, full plan; supplied diff; QC attachment and incoming controllers, services, routes, and shared helpers; listed QC tests and setup; contract schema and migration; security evidence; backend rules, auth/security checklists, and testing policy.

### Coverage (owasp.md)
- Idempotency: not found; create and upload hashes, replay, conflict, and parallel cases checked.
- Race conditions: not found; owner-row locks, deferred trigger, parallel deletes, and lock-wait case checked.
- N+1: not found; detail uses one attachment `include`; delete guard uses one `count`.
- A01 Access control / API1 / API5 / API7: found (F1: missing 401 tests); route permission gates and owner/category checks present; no user-supplied URL.
- A02 Misconfiguration / API8: not found; body limit present; no config changes.
- A03 Supply chain: n/a; no dependency changes.
- A04 Cryptography: not found; file content SHA-256 checked; no secret handling change.
- A05 Injection: not found; SQL uses constants and bound values; file names do not form storage keys.
- A06 Insecure design / API6: not found; create and delete invariants checked; no new sensitive flow.
- A07 Authentication / API2: n/a; authentication implementation unchanged.
- A08 Data integrity: not found; activity logs, audit events, constraints, and storage cleanup checked.
- A09 Logging and alerting: not found; mutation logs and file audit events checked; no alerting change.
- A10 Exceptional conditions: not found; storage and transaction failure cleanup checked.
- API3 Object properties: not found; strict shared schemas and mapped DTOs checked.
- API4 Resource consumption: not found; body, file count, file size, and total size limits checked.
- API9 Inventory: not found; no public or integration route added.
- API10 Third-party APIs: n/a; no third-party API call added.

Limitations: Tidak menjalankan tes, gate, atau Git sesuai instruksi. Kecocokan workspace dengan commit target tidak dapat diverifikasi langsung. Residual risiko kapasitas memori dari unggahan paralel tercatat sebagai risiko rendah di security evidence.

## Dispositions

- F1: accepted. The delete route changed in this track (new guards), and T02 needs a 401 case
  per protected endpoint. The download route did not change, but its 401 case costs one request.
  Fix dispatch to a fresh be worker; test-only change.

Business rules touched: none.

## Candidate lessons

- No new lesson: T02 already states the rule, and the plan row of T24 named "401 and 403
  unchanged" without a test for the delete and the download. The fix dispatch names the rule
  rows (L226).
