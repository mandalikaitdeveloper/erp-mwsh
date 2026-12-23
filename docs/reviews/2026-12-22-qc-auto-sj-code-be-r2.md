# CODE review, round 2, be track: QC automatic SJ number

Reviewed commit: `ae6fd4245` (delta from `7e01e8ea9`) · Reviewer: Codex CLI, `gpt-6.3-astra`, effort high (Orca) · Date: 2026-12-22

Verdict: REVISE
Summary: [Certain] I reviewed the nine changed files at ae6fd4245 against all 13 accepted findings. The migration and concurrency fixes hold, but act-as can still hide the receipt mark and the changed-lot count. Fix the log formatting, isolate the long-number tests and clarify the storage order in the evidence.
Findings:
- id: C1
  severity: medium
  rule: BR67, S02
  path: apps/api/src/modules/application/qc/incoming/incoming.controller.ts:84
  evidence: The receive handler appends the internal mark last. With QCI-202612-00001, a 40-character qci-UUID slug, RCV-202612-000001 and a 100-character SJ, the marked description has 239 characters. Acting as warehouse.team@test.local adds 35. The logger at apps/api/src/lib/activity-logger.ts:38 keeps 252 plus an ellipsis. Both marked and unmarked versions lose the same SJ tail and the entire distinction. The test at incoming.internal-sj.receive.test.ts:359 uses a short number without act-as. This is a receive with one number, outside the accepted replacement limit.
  fix: Put the internal label before the SJ value and shorten optional receipt prose to fit the prefix. Check both stored descriptions with this act-as target and a 100-character SJ.
  disposition: accepted; BE fix dispatch
- id: C2
  severity: low
  rule: S02, BE1-08
  path: apps/api/src/modules/application/qc/incoming/incoming.controller.ts:139
  evidence: A combined replacement changing one lot with two 100-character numbers and target warehouse.team@test.local needs 260 characters with the count. The selected 253-character fallback omits the count entirely. An SJ-only change and a combined save then log identical descriptions. This target has 25 characters. The accepted limit concerns number truncation above 27. Both new maximum-length tests use zero changed lots.
  fix: Add a shorter format retaining the internal label, both numbers and the changed-lot count. Test a combined save with a 25-character act-as target.
  disposition: accepted; BE fix dispatch
- id: C3
  severity: low
  rule: T06
  path: apps/api/src/test/qc/incoming/incoming.internal-sj.replace.test.ts:455
  evidence: Both long-number tests select the first row containing the same LONG_REAL. The act-as test writes qc-admin@test.local, which incoming.fixture.ts:121 leaves behind between cases. If that test runs first, its row satisfies the ordinary test even when the ordinary request logs nothing. The preload resets the database only at file boundaries.
  fix: Scope each lookup to its expected actor and a unique value. Clean the act-as actor in the fixture and assert exactly one matching row per case.
  disposition: accepted; BE fix dispatch
- id: C4
  severity: low
  rule: H02, T10 plan task
  path: docs/reviews/2026-12-22-qc-auto-sj-be-security.md:66
  evidence: The corrected evidence still says the receive service checks the mark before any write. A direct call with a valid new Packing List, sj_number_absent and sj_number stores the object at incoming.receive.service.ts:231. The service rejects the combination at line 250 and attempts cleanup at line 484. HTTP validation rejects it before storage.
  fix: State that the service repeats the SJ checks before database writes, after file storage, with cleanup on refusal. Keep the separate route-only batch validation note.
  disposition: accepted; BE fix dispatch
Coverage: Reviewed 7e01e8ea9..ae6fd4245, all nine delta files, r1 C1–C13, the dated QC design, T4, T25, T7–T10 and N4. No shared contract file changed. R1 C1 and C4–C11 pass static inspection. C13 matches the plan exception. R1 C2, C3 and C12 have the remaining cases above. The supplied f2a68f33b evidence reports passing API conventions, architecture, typecheck, QC, tracking, parity and migration checks. Only the security record changed afterward.
### Coverage (owasp.md)
- Idempotency: not found. Retries after intervening writes compare original responses and newer database state. Replays skip logging.
- Race conditions: not found. Distinct authorized IDs, 409 STALE_VERSION, winning actor and number, one SJ event, same-key race and finally cleanup checked.
- N+1: not found. N4 checks the detail statement count before changes, after a batch edit and after replacement.
- A01 Access control / API1 / API5 / API7: not found. Incoming route guards, category checks, identity source and denial tests checked. No URL fetch. Tenant isolation n/a under S09.
- A02 Misconfiguration / API8: not found. Body limits retained. No header, CORS or public route changes.
- A03 Supply chain: n/a, no dependency changes.
- A04 Cryptography: n/a, no credential or key changes.
- A05 Injection: not found. Static trigger pattern, bound fixture SQL and multiline log sanitization checked.
- A06 Insecure design / API6: not found in the delta. Reviewed box lines, HOLD, suggestion refresh and abuse cases. BE-SEC-01 remains accepted.
- A07 Authentication / API2: not found. Existing authentication and act-as identity retained.
- A08 Data integrity: not found. Named I23 refusals, one-statement restoration, legacy rows, legal replacement and I22 checked.
- A09 Logging and alerting: found C1–C3. No alerting change.
- A10 Exceptional conditions: found C4 in evidence. Checked upload cleanup and refusal paths.
- API3 Object properties: not found. Strict HTTP validation and unchanged response mapping checked.
- API4 Resource consumption: not found. Bounded strings, capped bodies and conditional timeline read checked.
- API9 Inventory: n/a, no new endpoint.
- API10 Third-party APIs: n/a, no new external consumer.
Limitations: Static review only. No file edits, tests, builds or gates. Test results come from supplied evidence. No O7 scan output was available. team:whoami could not reach origin/main.
