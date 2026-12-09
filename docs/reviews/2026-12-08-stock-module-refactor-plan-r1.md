# PLAN review r1 — SOP architecture refactor (stock module and cross-module rules)

Stage: PLAN · Round: 1 · Reviewed commit: `9d24f2daf`
Reviewer: codex:gpt-6-luna, effort high (user choice, start-feature step 4, 2026-12-08)
Author: claude:sonnet-5.5 (doc author); orchestrator claude:opus-5.5
Transport: `cli` row (`codex exec -s read-only`), spec `/tmp/sop-audit/specs/doc-r1-plan.txt`

## Reviewer reply (verbatim)

Verdict: REVISE
Summary: The plan covers the stated requirements and maps all 52 ACs to tasks. Resolve the outstanding DESIGN review record before the start bundle, and correct the stale acceptance range in Discovery.
Findings:
- id: P1-F1
  severity: medium
  rule: Flow §5, §7
  path: docs/plans/2026-12-08-stock-module-refactor.md:614
  evidence: T4 requires the DESIGN review to be closed at line 503, but the ledger says “DESIGN review pending.”
  fix: Complete and record the DESIGN review before the start bundle, or correct T4’s verification if that review is recorded elsewhere.
- id: P1-F2
  severity: low
  rule: L007
  path: docs/plans/2026-12-08-stock-module-refactor.md:297
  evidence: Coverage C13 names “AC1–AC46,” while the plan defines AC47–AC52 at lines 256–261; the addendum success signal also ends at AC46 on line 20.
  fix: Update the success and coverage ranges to include AC47–AC52.
Coverage: Checked Discovery BR1–BR38 and AC1–AC52 against tasks T1–T40; reviewed task ownership, dependencies, contract lock, permissions, command scripts, environment notes, ADR 0029, stock API docs, slice 1, and the relevant rule catalogs. Integrity classes: Idempotency—BR12/AB6 preserve identifiers; Race conditions—AB8 preserves lock behavior; N+1—AC44/T19–T20 add query-count checks. OWASP: A01/API1/API5—route permissions and scope cases AC19/AB1–AB5; API7—no new outbound URL; A02/API8—no config change; A03—no dependency change; A04—no crypto change; A05—D05 sort allowlist; A06/API6—AB1–AB11; A07/API2—401/403 coverage in AC19; A08—unchanged behavior and stored identifiers; A09—no logging change; A10/API3—no error or wire-shape change; API4—no resource-limit change; API9—Postman update in AC26; API10—no external API change.
Limitations: Did not run tests, gates, scripts, or Git commands. Review was limited to the requested plan and supporting documents.

## Dispositions

- P1-F1 (medium): procedural; closed by this record and the DESIGN record, and by the ledger rows. T4 Verification names the review records.
- P1-F2 (low): accepted and fixed in `8c1f9b28e` (success signal and C13 cite AC1–AC54).

Candidate lessons: none.
