# Security review: basis fix 1 of the recommendation approval (N19, L1-R2-F1 second half)

Date: 2026-12-25
Branch: feature/recommendation-approval-v3-basis-fix-1
Plan: docs/plans/2026-12-24-recommendation-approval.md (N19)
Position: BE (Orca worker, task `task_2662ea10131e`; this run is the security checkpoint of basis fix 1)
Reviewer: claude:claude-sonnet-5-5, the model that also built the fix. The Codex CODE review of the fix reads the same range.
Range: `635ad3cbfe..4b27572c97` (the Fork SHA to the fix commit).
Commits: fix `4b27572c97`.

Scope: apps/api/src/modules/application/forecast/internal/sign-off/
Skill: backend-security-review
Findings: none. Severity count: High 0, Medium 0, Low 0.
Remediation: none needed.
Re-review: code at `4b27572c97` (range `635ad3cbfe..4b27572c97`). `bun run check:security -- --base 635ad3cbfe --head HEAD` on `938a62b2aa`: exit 0, `security-quality: PASS (17 changed files, 1 security scope(s))`. No production change after `4b27572c97`; the evidence file is the only change after it. No new route, no new permission key, no raw query, no dependency change.
Re-review: code at `d3eaf66986` (range `635ad3cbfe..d3eaf66986`), after the CODE review r1 low fixes (BF1-R1-F1 to F5). `bun run check:security -- --base 635ad3cbfe --head HEAD`: exit 0, `security-quality: PASS (18 changed files, 1 security scope(s))`. The only production change since `4b27572c97` is a doc comment in `sign-off.approver.shared.ts`; the other changes are tests. No new route, no new permission key, no raw query, no dependency change. Findings: none.
Status: PASS

Status rule: PASS means no high or medium finding is open.

## What changed

The release guard `assertApprovalReleased` (503 `RECOMMENDATION_NOT_RELEASED` until `approval_released_at` is stored) now runs in the four
sign and revoke functions of a Recommendation unit (BR20, A20, L1-R2-F1):

- `signOff` and `revokeSignOff` in `sign-off.shared.ts`.
- `approverSignOff` and `approverRevoke` in `sign-off.approver.shared.ts`.

The guard comes first in each function. For the two approver functions it comes after `assertApproverKey` (403 first). For the two
maker functions the caller owns the permission check (`requirePerm` in the route), so it also runs after that check. In all four it comes
before the unit lock (`lockUnits`) and before the unit classification (`assertLegacyUnitsOpen`). A refused call opens no transaction
and writes nothing. The guard reads the singleton row `recommendation_release_settings` (id 1). Release is a one-way write by the
legacy backfill, so a read before the transaction cannot admit a write into an unreleased state.

The sign and revoke endpoints keep no stored replay: they take no `idempotency_key`, and a second call answers 409 or 404 from the row
state. The read-only view (`GET`) has no guard in this fix and still answers before the release.

## Routes reviewed

12 routes reach the changed code. No route was added. No permission key was added. No middleware changed.

- RM: `POST /forecast/rm/sign-off`, `/sign-off/revoke`, `/sign-off/approver`, `/sign-off/approver/revoke`.
- Discontinue: the same four paths under `/forecast/discontinue/sign-off`.
- Prodev: the same four paths under `/prodev/projections/:id/sign-off`.

Each keeps `requirePerm` or `requireAnyPerm` first, then `forbidActAs`, then `validate("json", …)` (BSEC001). No handler was added, so no new
`logActivity` call is needed; the existing handlers keep theirs. The 503 is thrown before the handler logs an effect, so a refused call logs none.

## 🔴 Must fix

None.

## 🟡 Should fix

None.

### Coverage (owasp.md)
- Idempotency: not found. The four endpoints take no `idempotency_key` and post no stock or money; a document status change is decided by the partial unique index and the guarded `updateMany` (unchanged). The fix adds no write.
- Race conditions: not found. The guard reads a one-way setting. The unit lock and the guarded updates are unchanged and still run inside the same transaction after the guard.
- N+1: not found. One `findUnique` by primary key per call; no loop.
- A01 Access control / API1 / API5 / API7: found none. The 403 key check still runs first on both approver functions (test: `sign-off.release-guard.test.ts`, 403 before release). The fix only tightens access: a write before the release is refused.
- A02 Misconfiguration / API8: n/a. No config, header, or CORS change.
- A03 Supply chain: n/a. No dependency change.
- A04 Cryptography: n/a.
- A05 Injection: n/a. The guard uses a Prisma `findUnique`; no raw SQL.
- A06 Insecure design / API6: found none. The fix closes the gap of L1-R2-F1: a legacy unit that migration B filled before `approval_released_at` could be signed or revoked with a half-filled legacy set.
- A07 Authentication / API2: n/a. No token or session change.
- A08 Data integrity: found none. A refused call stores nothing (test compares the sign-off rows before and after for all four paths).
- A09 Logging and alerting: not found. The 503 uses the existing `ServiceUnavailableError`; no user text enters a log.
- A10 Exceptional conditions: found none. A missing settings row also gives 503 (fail closed), as in `assertApprovalReleased`.
- API3 Object properties: n/a. No response or schema change.
- API4 Resource consumption: not found. One primary-key read per call; no new list.
- API9 Inventory: n/a. No route added or removed.
- API10 Third-party APIs: n/a.

### ✅ Checked, no issue
- Authorization: 12 routes keep their keys and `forbidActAs`; the approver key check (403) still comes before the guard.
- SQL and N+1: no raw SQL added; one primary-key read.
- Fraud and integrity: the server computes every stored field as before; no request field was added.
- Tests: `sign-off.release-guard.test.ts` covers each of the four functions through its RM endpoint (503 `RECOMMENDATION_NOT_RELEASED` before the release and stored rows unchanged; write works after the release; 403 before 503; GET view still 200). The other tests that sign or revoke now call `useApprovalRelease`.

### Abuse-case walk
| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| POST sign, revoke (RM, Discontinue, Prodev) | ok (no new field) | ok (row state decides; 503 before release) | ok (403 first) | n/a | n/a | n/a | n/a |
| POST approver sign, approver revoke | ok (no new field) | ok (row state decides; 503 before release) | ok (403 first) | n/a | n/a | n/a | n/a |

Re-review (integration, 2026-12-26, orchestrator ARC): branch head `4774048336`, after the merge phase fixes (combined CODE review r1–r3), the T85 fixes (CODE branch review r1–r7, APPROVED), fix4, fix5, and fix6. `bun run check:security -- --base 09618ab147 --head HEAD`: exit 0, `security-quality: PASS (611 changed files, 2 security scope(s))`. From the T73 merge `5df6da3e8d` to `4774048336` no route file, permission key, or migration changed; each CODE round rated security findings, and none stays open.
