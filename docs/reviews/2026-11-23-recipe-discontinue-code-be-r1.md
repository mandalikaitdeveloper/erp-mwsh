# CODE review be r1 — recipe-discontinue

Reviewed SHA: 9e7cfdb20 (bugfix/recipe-show-discontinue-be) · Reviewer: codex 0.171.0, gpt-6-luna, effort medium, `codex exec -s read-only` · Diff: `git diff 0cb8f0ee9..9e7cfdb20 -- apps/api/ docs/reviews/`

## Reply

Verdict: APPROVED  
Summary: [Certain] Backend changes keep `DISCONTINUE` visible and continue to exclude `NEW_LAUNCHING` and deleted FG from list, export, report, and detail reads. I found one low severity documentation inconsistency; no high or medium finding remains.

Findings:
- id: F1
  severity: low
  rule: H05
  path: docs/plans/2026-11-23-recipe-discontinue.md:45
  evidence: T8 says AC13 and AB1 expect `400`, but the module criteria and route tests specify `422 VALIDATION_ERROR`. The security review at `docs/reviews/2026-11-23-recipe-discontinue-be-security.md:32-37` also says the module docs still say 400, though they now say 422.
  fix: Update T8’s expected status to 422, then correct the security review’s F1 description to match the remaining plan mismatch.

Coverage: Checked the saved diff and requested worktree files, including the recipe list/detail, report and export callers, route guards, shared contract, tests, module criteria, plan rows T7–T10 and notes N2–N3, and security evidence. Integrity — Idempotency: n/a, no stock, money, or document POST added; Race conditions: not found, no write path changed; N+1: not found, list/export reads are batched and the report’s pre-existing chunk loop is capped. OWASP — A01 Access control / API1 / API5 / API7: not found; explicit route permissions remain, detail excludes hidden/deleted FG, and there is no user-supplied URL; tenant scope n/a under S09. A02 Misconfiguration / API8: not found, no configuration change. A03 Supply chain: n/a, no dependency change. A04 Cryptography: n/a, no secret or credential handling change. A05 Injection: not found, SQL is tagged and filter values are bound. A06 Insecure design / API6: not found, filter rejects `NEW_LAUNCHING` and export caps remain. A07 Authentication / API2: n/a, no auth change. A08 Data integrity: not found, no write path changed. A09 Logging and alerting: not found, no logging change or new sensitive data. A10 Exceptional conditions: not found, hidden or deleted detail returns 404 and invalid filters use validation errors. API3 Object properties: not found, status is mapped from the FG row and not writable through the recipe request. API4 Resource consumption: not found, pagination and export caps remain. API9 Inventory: n/a, no route added. API10 Third-party APIs: n/a, no outbound call added.

Limitations: I did not run tests, gates, or Git commands, as requested. I reviewed the saved diff and source statically; runtime behavior is not independently verified.

## Dispositions

- F1 (low) already fixed: the feature branch changed plan T8 and README AC13, AB1 to 422 `VALIDATION_ERROR` in `c9a6fde99`, after the fork. The be security evidence keeps its F1 text as the record of that finding.

Loop closed: APPROVED at 9e7cfdb20.
