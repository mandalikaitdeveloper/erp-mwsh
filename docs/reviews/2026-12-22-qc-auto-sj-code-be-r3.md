# CODE review, round 3, be track: QC automatic SJ number

Reviewed commit: `df98d8af3` (delta from `ae6fd4245`) · Reviewer: Codex CLI, `gpt-6.3-astra`, effort high (Orca) · Date: 2026-12-23

Verdict: REVISE
Summary: [Certain] The four round 2 examples pass static inspection at df98d8af3. The new fallback still drops the lot count at the promised 25-character target and regresses full SJ logging at 27 characters.
Findings:
- id: C1
  severity: medium
  rule: S02, BR71, BE1-08
  path: apps/api/src/modules/application/qc/incoming/incoming.controller.ts:160
  evidence: With two 100-character numbers, warehouse.team12@test.local (27 characters) and one changed lot, the shortest text totals 256 characters. The previous fallback used 255. apps/api/src/lib/activity-logger.ts:38 keeps 252 plus dots, losing the last two SJ characters and the count. Two numbers differing only there now look identical. Even warehouse.team@test.local (25 characters) with 100 changed lots totals 256 and loses the entire count. Receive allows 100 rows and PATCH allows 200 lots. The test at incoming.internal-sj.replace.test.ts:471 changes one lot.
  fix: Add a shorter fallback such as "SJ internal <old>→<new>;<count>". Verify the stored text at 25 and 27 characters with one and 100 changed lots.
  disposition: accepted; BE fix dispatch. A last text without the numbers always fits and points to the Riwayat, so no longer target reopens this
- id: C2
  severity: low
  rule: S02, BR67
  path: apps/api/src/modules/application/qc/incoming/incoming.controller.ts:111
  evidence: A marked receipt with QCI-202612-00001, RCV-202612-000001, a 100-character SJ and a 50-character target needs 256 characters even without the slug. The logger removes four SJ characters. The label survives. Account emails allow 100 characters (packages/shared/src/user/user.schema.ts:9). This receipt has only one number.
  fix: Add a final compact receipt format with the Incoming number, label and SJ. Test the stored suffix with a 100-character target.
  disposition: accepted; BE fix dispatch. A last text without the numbers always fits and points to the Riwayat, so no longer target reopens this
- id: C3
  severity: low
  rule: T10 plan task, S02
  path: docs/reviews/2026-12-22-qc-auto-sj-be-security.md:13
  evidence: The revised evidence guarantees the count for a 25-character target, contradicted by C1. Its A09 row at line 54 still shows the previous label positions and says clipping starts above 27 characters. An auditor following that row would miss the 27-character regression.
  fix: Update the A09 examples and Re-review limits together after testing the maximum lot count.
  disposition: accepted; BE fix dispatch. A last text without the numbers always fits and points to the Riwayat, so no longer target reopens this
Coverage: Reviewed all five files in ae6fd4245..df98d8af3 against the dated QC design, plan T7, T8 and T10, and round 2 C1–C4. No shared contract changed. The receive suffix checks catch a missing label or truncation. The combined replacement assertion catches a missing one-lot count. Distinct SJ values, actor filters, exact single-row assertions and fixture cleanup prevent stale matches. C4 matches storage at line 231, SJ validation at 250 and cleanup at 484 of incoming.receive.service.ts. The author reports 869 incoming tests, 74 architecture checks, conventions and typecheck passing at 47eda2674. Only evidence changed afterward.
### Coverage (owasp.md)
- Idempotency: not found. Both handlers skip replay logging. Checked stored replay and conflict cases.
- Race conditions: not found. Lock order, concurrent replay and stale replacement checks remain intact.
- N+1: not found. Formatters use existing DTOs. No new production query.
- A01 Access control / API1 / API5 / API7: not found. Checked Incoming guards, category checks and denial tests. No URL fetch. Tenant isolation n/a under S09.
- A02 Misconfiguration / API8: not found. Body limits retained. No header or CORS change.
- A03 Supply chain: n/a, no dependency changes.
- A04 Cryptography: n/a, no key or credential changes.
- A05 Injection: not found. Both SJ paths use withoutControlChars. Test lookups use Prisma filters.
- A06 Insecure design / API6: not found in delta. The approved one-time replacement with history stands.
- A07 Authentication / API2: not found. Request identity and act-as attribution retained.
- A08 Data integrity: not found. Transactional events retain both numbers. Only operational log formatting changed.
- A09 Logging and alerting: found C1–C3. No alerting change.
- A10 Exceptional conditions: not found. Checked HTTP refusal, direct service validation and file cleanup order.
- API3 Object properties: not found. Strict validation and response DTOs unchanged.
- API4 Resource consumption: not found. Checked SJ, item, lot and body limits.
- API9 Inventory: n/a, no new endpoint.
- API10 Third-party APIs: n/a, no new integration.
Limitations: Static read-only review. No tests, builds, gates or edits. The act-as cases invoke the formatter and logger directly. No O7 scan output was supplied. team:whoami could not reach origin/main.
