# Security Review — purchase-manual-draft-br1, ERP backend track (T1)

Scope: apps/api (`modules/application/purchase/po/po.service.ts`, `activePoLineWhere`; tests `src/test/purchase/po/po.service.test.ts` and `src/test/purchase/po/candidates/candidates.service.test.ts`). Also read: the three callers of `activePoLineWhere` (`findActivePoByRm`, `assertNoActivePoLineForRm` at the two call sites) and `candidates.service.ts:348`.
Skill: backend-security-review
Reviewed range: `3a11feef2..HEAD` (fix `2ac0b2970`)
Reviewer: Claude Code (claude-sonnet-5-5), building session (self-review; the CODE review gate is another model family and belongs to the coordinator)
Findings: F1 (information). No high, medium, or low finding.
Remediation: none needed. F1 is accepted.
Re-review: done on commit `2ac0b2970` (slot `flamboyan_br1_test`, Redis db 7, serial). RED before the fix: 3 "issue #359" tests failed, 162 passed. GREEN after the fix: `po.service.test.ts` and `candidates.service.test.ts` 165 pass, 0 fail. `bun run --cwd apps/api typecheck` clean (no error output). check:security output: see the line at the end of this file.
Status: PASS

## Findings

### F1 — information — a MANUAL PO no longer holds an RM (BR-1)

A user with `purchase` create rights can now keep a MANUAL PO and a Work Order PO with the same RM in one month. This is the decided behavior (user, 2026-11-20). It adds no access: the same permission keys, the same rows, and no new route. A MANUAL PO still counts as PO Open in Recommendation and Forecast RM, so no stock or money number changes. Accepted.

## Remediation

| Finding | Disposition | Action |
|---|---|---|
| F1 information | Accepted | No change. Product decision of 2026-11-20 |

No finding is blocking. Status is PASS.

## Review of the requested areas

1. Authorization (S01, S05): no route, permission key, or scope check changes.
2. Untrusted input: no input path changes. The new filter is a constant `source: { not: "MANUAL" }`, typed by Prisma.
3. SQL (D04, D05): no raw SQL. The change adds one Prisma where clause.
4. Integrity: the filter only narrows the BR-1 guard. The unique constraint `(po_id, rm_id)` stays. The `source !== "MANUAL"` skip for the saved PO stays.
5. N+1 and data exposure: no change. Same single batched query, same response shape.

## Coverage (owasp.md)

- Idempotency, race conditions, N+1: not found. No new write path, no new loop.
- A01 Access control / API1 / API5: not found. No route or scope change.
- A03 Supply chain: not found. No dependency change.
- A05 Injection: not found. No raw SQL.
- A08 Data integrity: not found. The guard is narrower by decision; constraints are unchanged.
- Other items: n/a. No env, crypto, auth, logging, or resource change.

## check:security

`bun run check:security -- --base d12bbc2e3 --head HEAD` exit 0: `security-quality: PASS (7 changed files, 1 security scope(s))`. Rerun on the commit with this line: same PASS line.
