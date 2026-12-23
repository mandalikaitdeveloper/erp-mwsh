# Security review: be track of the removal of "Uji merusak sampel" (T7–T9)

Date: 2026-12-23
Branch: hotfix/qc-no-destructive-test-be
Plan: docs/plans/2026-12-22-qc-no-destructive-test.md (T10)
Position: BE (Orca worker, task `task_239131d42c9c`; this run is the `self-review BE`)
Reviewer: claude:claude-opus-5-5, the model that also built the track. The CODE review by another model family reads the same commit.
Diff: `git diff c1f2f05ea..f5f0cde7d -- apps/api` (T7 `bc37d66f9`, T8 `8e4968902`, T9 `f5f0cde7d`), plus the contract commit `d268f70d5` (`packages/shared`)

Scope: apps/api (qc/incoming: the check with special tests, the move to "Sortir 100%", the correction of a check, the detail; qc/internal: `applyLotChanges` and the Goods Issue posting, the waiting issues of a "Cek ulang"; qc/issue: the reversal and `reversal_blocked`; purchase/internal and purchase/po: the REJECT follow-up and its photo link), packages/shared/src/qc/incoming
Skill: backend-security-review
Findings: none. Severity count: High 0, Medium 0, Low 0. The low findings BE-SEC-02 to BE-SEC-05 of `2026-12-22-qc-full-inspection-main-be-security.md` are outside this diff and stay follow-ups.
Remediation: none needed.
Re-review: the source is the source of `f5f0cde7d`; this record adds no code.
`bun run check:security -- --base 8037fb5a6 --head HEAD` on `9eaad92f1`: exit 0, `security-quality: PASS (55 changed files, 1 security scope(s))`.
Status: PASS

Status rule: PASS means no high or medium finding is open. This change removes paths. It adds no route, key, field, query, or job.

## Routes reviewed

27 routes: the 17 of `qc/incoming`, the 8 of `qc/issue`, and the 2 of the REJECT follow-up. No route, method, middleware, or permission key changed.
Each QC route still has `requirePerm` or `requireAnyPerm` first (BSEC001).

- `qc/incoming`: changed in behavior: `POST /:slug/decisions` (a special test posts no Goods Issue), `POST /:slug/full-inspections` (no reason is
  read or stored), `POST /:slug/corrections` (every Goods Issue of the check blocks it), and `GET /:slug` (no `special_sample_qty`,
  `special_test_blockers`, `destructive`, or `issue` of a test).
- `qc/issue`: changed in behavior: `POST /:slug/reverse` (no `LOT_DECIDED` refusal, no `special` change), `GET /:slug` and the list (no `special_test`).
- Purchase: `GET /:slug/reject-followups/photos/:photoSlug` shows the lines of every special test that took the sample.

No `me/` route and no global lookup list is in scope.

## 🔴 Must fix

None.

## 🟡 Should fix

None.

## Items checked in depth

- **Lock order and arithmetic of `applyLotChanges`** (`apps/api/src/modules/application/qc/internal/goods-issue.shared.ts:96`) [Certain, read and run].
  Every caller locks the Incomings and the lots (`lockLotsWithIncomings`) before the issue row, the number lock, the warehouse share lock, and
  the ledger (`issue.service.ts:62`). The change removes a column. It adds no statement and no lock. The function sums the changes per lot in
  `Prisma.Decimal` and sends them as `numeric` with two decimals in one tagged-template `UPDATE … FROM (VALUES …)` (no `$queryRawUnsafe`).
  The status `CASE` now reads `accepted_qty > hold + reject`. That is the RELEASE branch of `qc_lots_quality_status_check`, so a status that the
  `CASE` writes always passes the CHECK. `qc_lots_balance_check` still makes the custody columns add up to `accepted_qty`. The T8 mutations
  (`>` to `>=`, `issued_qty - 1`) failed their tests and were restored.
- **A reversal that brings HOLD back after a final decision** [Certain, run]. The removed `LOT_DECIDED` guard (`decidedLotOf`) ran only for a
  Goods Issue with `special_test_id`. An ordinary Goods Issue from HOLD never had it, before or after this change. Probe
  (`/tmp/qcnd-be/probe-late-reversal.test.ts`, scratch): Goods Issue 5 from HOLD, Release, final decision, then the reversal. Result: the reversal
  posts; the lot holds good 990, hold 5, reject 3, issued 0, status RELEASE. The balance CHECK and the RELEASE CHECK hold. The 5 units are
  undecided again, and `assertCheckAllowed` (`incoming-decision-rules.shared.ts:109`) accepts a new check of them, because the newest decision is
  `DECIDED`. So no unit reaches GOOD without a decision. A lot with an active sort result still refuses the reversal (`QC_LOT_SORTED`, AC57, AB8).
  A Goods Issue from HOLD of a released lot is refused before the final decision (`assertNoFinalDecisionWaits`). No code now posts a
  special-test Goods Issue, so the removed guard has nothing new to protect. The feature is not deployed (BR29). A special-test Goods Issue on a
  local database stays under the deferred trigger `qc_lots_special_sample_balance` until T16, so its reversal fails closed at the commit.
- **Replay and hash of the decision** [Certain, read]. `decisionHash` (`incoming.decision.service.ts:193`) hashes the item as JSON. A field that
  the request leaves out is not in it, so a check saved before this change replays with its first hash. The old tick of "Uji merusak sampel" is
  still in the strict request until T16 (plan N1). It changes the hash, so the same key with and without the tick answers 409
  `IDEMPOTENCY_CONFLICT`. The server writes `destructive: false` and posts no Goods Issue (AC48 test with the old tick). The refusal of the tick
  (BR30, AB13) is T16.
- **Replay and hash of the move** [Certain, read]. The hash is `qcRequestHash({ slug, ...content })` (`incoming.full-inspection.service.ts:48`), so
  `reason` stays in it although the order stores `reason: null`. The same key with another reason answers 409, not a replay with a lost reason.
  A request saved before this change keeps its hash. The scope, the audit event, and the version checks did not change.
- **Category scope of the REJECT follow-up photo** [Certain, read and run]. `rejectFollowupPhotoLink` checks the PO category `read` key before the
  photo lookup, and `isFollowupPhoto` looks only in the follow-ups of that PO. The new `special_tests` select reads one relation in the same
  query; no statement per row. The AB12 route test: 401 without a token, 403 without the category read key and for an import-only key, 404 for a
  photo of another PO and an unknown one. A replaced "Cek ulang" line, a corrected line, and an unmarked line still answer 404.
  The mutation `special_tests: []` failed 3 cases and was restored.
- **Correction of a check** [Certain, read]. The guard now counts every Goods Issue of the check that is not reversed
  (`incoming-decision-correction.shared.ts:20`). That is stricter than before. It cannot let a correction pass that was refused before.
- **Full inspection** [Certain, read]. `sortableHold` no longer reads the tests, and the plan check uses the whole `hold_qty`. The release key,
  the category check under the locks, and the lot-of-another-Incoming 404 did not change.
- **Contract `d268f70d5`** [Certain, read]. `rejectDefects` counts the lines of every special test only on the decision that took the sample,
  so a reuse of the sample does not count them twice (BR26). `takenByRecheck` takes the issues of every test. `destructive` and `issue` became
  optional in the response only (H06). No request field changed.

## Coverage (owasp.md)

- Idempotency: not found. Checked: the decision and move hashes above, the replay of a check saved before this change (AB14), and every mutating
  endpoint of the changed services still has a key (L222).
- Race conditions: not found. Checked: the lock order above; the race tests of `incoming.special-test.race.test.ts` and
  `incoming.full-inspection.race.test.ts` pass on `f5f0cde7d`.
- N+1: not found. Checked: no `await` in a loop over rows; the detail lost one relation read; the follow-up reads the tests in its one relation.
- A01 Access control / API1 / API5 / API7: not found. Checked: no key changed; the photo link checks the category first. Tenant isolation: n/a (S09). API7: no outbound URL.
- A02 Misconfiguration / API8: n/a, no route, limit, CORS, header, or env change.
- A03 Supply chain: n/a, no dependency changed.
- A04 Cryptography: n/a, no secret, token, or password code changed.
- A05 Injection: not found. The one raw statement keeps its tagged template and loses a column.
- A06 Insecure design / API6: not found. The late reversal above is a checked item, not a finding.
- A07 Authentication / API2: n/a, no change to tokens or sessions.
- A08 Data integrity: not found. Checked: no update or delete path on posted rows; `qc_lots_balance_check` and the status CHECK hold; the deferred
  special-balance triggers stay until T16.
- A09 Logging and alerting: not found. No controller changed; each command still writes its activity log and audit event.
- A10 Exceptional conditions: not found. The removed refusal `QC_SPECIAL_TEST_DESTRUCTIVE_REFUSED` leaves no unhandled path.
- API3 Object properties: not found. The responses lose fields and gain none.
- API4 Resource consumption: n/a, no new list or body field.
- API9 Inventory: not found. The module docs and the Postman collection change in T17.
- API10 Third-party APIs: n/a.

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| POST `/qc/incoming/:slug/decisions` | ok: the tick moves no unit (T16 refuses it) | ok: hash above | ok: keys unchanged | ok: unchanged | ok: BR21 bound kept | ok: no Goods Issue to undo | ok: photo rules unchanged |
| POST `/qc/incoming/:slug/full-inspections` | ok: reason ignored | ok: 409 for another reason | ok: release key | ok: unchanged | n/a | ok: adds a row only | n/a |
| POST `/qc/incoming/:slug/corrections` | ok | ok: unchanged | ok: unchanged | ok: unchanged | ok | ok: every Goods Issue blocks | n/a |
| POST `/qc/issue/:slug/reverse` | ok | ok: a second reversal is refused | ok: key unchanged | ok: category check | ok: balance CHECK | ok: `QC_LOT_SORTED`; late HOLD goes to a new check | n/a |
| GET `/purchase/po/:slug/reject-followups/photos/:photoSlug` | n/a | n/a | ok: 403 | ok: 404 other PO | n/a | n/a | ok: presigned link |

## Checks of this run (source of `f5f0cde7d`)

- `src/test/qc`: 1792 pass, 0 fail, exit 0. `src/test/purchase/po`: 1214 pass, 0 fail, exit 0.
- API gate (conventions, arch, typecheck) exit 0. API build exit 0. Web typecheck exit 0.
- Probe of the late reversal: 1 pass (scratch file in `/tmp/qcnd-be/`, not committed).
- Not run: the full API suite (not this slot), the migration tests (no migration changed), the shared gate (the contract commit is ARC's T4).
