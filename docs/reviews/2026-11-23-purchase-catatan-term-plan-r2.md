# PLAN review r2 — Purchase "Catatan" term (with the BR8 DESIGN delta)

- Reviewed commit: 8e4bc92de; delta `git diff 793264f0a..8e4bc92de -- docs/modules/purchase/catatan-term docs/plans/2026-11-23-purchase-catatan-term.md`
- Reviewer: Codex CLI 0.169.0, gpt-6-luna, effort high, read-only

Verdict: REVISE (r1 F1–F4 confirmed fixed; BR8 field states and messages confirmed; no FE caller depends on the English text)

## Findings and dispositions

| ID | Severity | Disposition |
|---|---|---|
| F5 | medium | Accepted: the cancel route makes `reason` required (`po.route.ts:78-82`), so an omitted `reason` never reaches `po.service.ts:1589-1590`. BR8 now covers the missing value; AC12 tests a missing and an empty `reason` at the route; AC2 tests the service rule directly (`po.service.test.ts`). |
| F6 | medium | Accepted: the contract track may write `packages/shared/src/purchase/po/po.schema.ts` and `po.schema.test.ts`. |

## Candidate lessons

- Covered by the r1 candidate (check that the route schema lets the input reach the service).

## Raw reply

Verdict: REVISE  
Summary: [Certain] Findings F1–F4 are fixed, and T4 and T7 both cover AC12. The plan still says an omitted `reason` reaches the service, but the cancel route requires it before the service runs.

Findings:
- id: F5
  severity: medium
  rule: L007
  path: docs/plans/2026-11-23-purchase-catatan-term.md:41
  evidence: T7 says omitting `reason` lets the service rule at `po.service.ts:1589-1590` run. The route derives `cancelSchema` with `.required({ expected_version: true, reason: true, cancellations: true })` at `po.route.ts:78-82`, then validates the body at line 98. An omitted `reason` fails route validation and cannot reach the service.
  fix: Update AC2 and T7 to verify the missing-field route validation and its Indonesian issue message, or change the route schema if service-level validation is intended.

- id: F6
  severity: medium
  rule: -
  path: docs/plans/2026-11-23-purchase-catatan-term.md:38,64
  evidence: T4 adds `packages/shared/src/purchase/po/po.schema.ts` and `po.schema.test.ts` to its files, but the contract track’s “May write” list omits both paths.
  fix: Add both PO schema paths to the contract track’s “May write” list.

Coverage: Checked the r1 dispositions and dependency graph; BR8, AC12, and the UI contract-message table against the schemas and cancel route; validator issue details; T4/T7 coverage; and frontend searches for default Zod messages or parsing. The listed field states and proposed empty/length messages fit their applicable schema or route state. No frontend caller found depends on the old English issue text; the PO editor test only asserts that “Too small” is absent.
Limitations: Did not run tests or Git commands.