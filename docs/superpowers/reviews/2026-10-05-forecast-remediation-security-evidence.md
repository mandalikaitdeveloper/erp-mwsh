# Forecast FG / Settings remediation security evidence

Scope: apps/api/src/modules/application/forecast; apps/web/src/features/forecast; apps/web/src/shared/hooks.ts; packages/shared/src/forecast
Skills: backend-security-review; frontend-security-review; backend-code-review; frontend-code-review
Findings: Initial CSV formula injection, leaked queue lock, incorrect Growth history/precision, generated-period boundary, stale frontend drafts and related callback/soft-delete races are resolved in the reviewed working tree. No remaining blocking security or quality finding established in this scope.
Remediation: Shared strict two-decimal/full-period contracts; parameterized transaction advisory lock with retained existing-row CAS; owned Redis token cleanup; escaped report text and formula neutralization; pre-fetch export cap; batched locked Others writes; captured draft versions and guarded async callbacks; GET-only status recovery and duplicate-export guard.
Re-review: Root inspected actual production diffs, route permissions, frontend gates/print escaping and regression evidence. Independent fg_fixes reviewed shared/Growth; growth_fix reviewed FG backend and frontend; frontend_fixes checked documentation against source. Independent specification, security and quality reviews passed after corrections. Full integration gate evidence is recorded separately in the audit closure and implementation plan.
Status: PASS

## Boundaries and evidence

- Existing route/field authorization, actor-owned job status, validated worker payload,
  standard auth refresh, SSR transport, memory-only tokens and httpOnly cookie flow
  remain intact. No new redirect, credential storage, environment variable or upload.
- Raw SQL uses Prisma tagged templates/static identifiers and bound values. Growth
  read/write/history and Others forecast/safety writes are atomic. No request-loop
  DB query was introduced; measured Growth query count is 8/8 for 1/12 periods,
  Others is 9/9. FINALIZED and soft-deleted FG are rechecked under locks.
- No-op Growth saves do not create history. Concurrent first-write history chains
  accurately; competing existing-row updates retain 409/all-or-nothing behavior.
- Failed queue preflight/enqueue removes only its owned token. Successful enqueue
  transfers ownership to worker. Poll recovery retains job ID and does not POST again.
- Numeric CSV cells remain numeric; only untrusted string prefixes are neutralized.
  BOM/CRLF/header and selected-column paths are covered. All print text/identity is
  escaped. CSV spreadsheet execution/manual review was not performed.
- Inspected test evidence: Settings 166/0; FG focused 238/0, affected lifecycle service
  143/0, deletion races 2/0 and over-cap route 1/0; frontend final global/run 47/0,
  navigation 16/0 and draft race 69/0. Superseded failing/overlapping logs are excluded.
- Browser explicitly declined; remote CI and Postman cloud/CLI execution not run.
  PASS covers reviewed scope, not a guarantee that every possible defect is absent.
