# CODE review r2 — RM supplier row errors

Reviewed commit: 76083da84eb3515fc9e4128b5b5916984c962a24
Reviewer: Claude Code 2.1.311, Claude Opus, high; read-only tool allowlist.
Verdict: APPROVED

## Summary

All five r1 findings were verified as fixed. No high or medium finding remains.

## Coverage

- Idempotency: n/a — no mutation or request payload changed.
- Race conditions: n/a — no write path changed.
- N+1: not found — no query or API call was added and there is no call per row.
- A01 / API1 / API5 / API7: not found — routes, guards, scope, URL fetch, and redirects are unchanged.
- A02 / API8: not found — configuration and headers are unchanged.
- A03: not found — dependencies are unchanged.
- A04: not found — secrets and cryptographic operations are unchanged.
- A05: not found — messages render as escaped React text; there is no HTML injection.
- A06 / API6: not found — validation is UX only; the API remains authoritative.
- A07 / API2: not found — authentication and session behavior are unchanged.
- A08: n/a — persistence and activity logs are unchanged.
- A09: not found — logging and alerting are unchanged.
- A10: not found — no internal error details or stack trace are rendered.
- API3: n/a — API request and response mapping are unchanged.
- API4: not found — input limits and resource use are unchanged.
- API9: n/a — routes are unchanged.
- API10: n/a — no third-party API response is consumed.

## Findings and dispositions

### F1 — combined supplier and price errors

Severity: low. Rule: FF01 / DS-M01.

The reviewer found that a Zod 4 object refinement can be skipped when another field fails with an uncontinuable issue. The test reproduced a missing supplier error when the unit price was NaN.

Disposition: fixed after the reviewed commit. Added a refinement `when` guard that permits object-level supplier validation alongside unrelated field errors. Added a test that asserts both row errors appear together.

### F2 — invalid picker styling

Severity: low. Rule: DESIGN.md Forms / DS-M06.

The picker trigger received `aria-invalid` but had no destructive border or ring style.

Disposition: fixed after the reviewed commit. Added semantic invalid-state border and ring utility classes to the trigger.

### F3 — r1 review SHA

Severity: low. Rule: POLICY.md Manual merge rule.

The r1 review record used an invalid SHA. The actual commit is `113068063d83e159c2f1b1671477aa85542154e7`.

Disposition: corrected in the r1 record.

### F4 — existing create/edit resolver casts

Severity: low. Rule: FF02.

The create and edit forms still use `zodResolver(RMFormSchema) as never`. This predates the reviewed diff and is outside this bug's scope.

Disposition: accepted risk for this branch. Consider a separate follow-up to type both form output generics.

## Final verification for this round

The reviewer's verdict was APPROVED. The four low findings are recorded above; F1–F3 were fixed in a later commit. F4 remains accepted because it is pre-existing.
