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
Re-review: `f5f0cde7d..7d0cf658c` (`39aabe483`, `6af2f08bd` with migration `20261223090000_qc_no_destructive_test`, `8a740f7df`, `6919fa684`; section below). Findings: none.
`bun run check:security -- --base 8037fb5a6 --head HEAD` on `7d0cf658c`: exit 0, `security-quality: PASS (122 changed files, 2 security scope(s))`.
Re-review: `7d0cf658c..27e978b90`, the merge `9fd2981bc` of PR #1078 (form templates) and the fix `27e978b90` (section below). Findings: none.
`bun run check:security -- --base c7995607e --head HEAD` on `27e978b90`: exit 0, `security-quality: PASS (129 changed files, 2 security scope(s))`.
Status: PASS

Status rule: PASS means no high or medium finding is open. This change removes paths. It adds no route, key, field, query, or job.
The first review covers `f5f0cde7d`. The section "Re-review of f5f0cde7d..7d0cf658c" covers the later commits, with the migration.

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
  special-test Goods Issue, so the removed guard has nothing new to protect. The feature is not deployed (BR29). Since `6af2f08bd` no
  special-test Goods Issue can exist: the migration guard refuses to run while one exists, and the column `qc_issues.special_test_id` is gone.
- **Replay and hash of the decision** [Certain, read]. `decisionHash` (`incoming.decision.service.ts:193`) hashes the item as JSON. A field that
  the request leaves out is not in it, so a check saved before this change replays with its first hash. Since `8a740f7df` the strict request
  refuses the old tick of "Uji merusak sampel" with 422 at `decision_items.0.special_tests.N` (BR30, AB13), and the server writes no tick.
- **Replay and hash of the move** [Certain, read]. The hash is `qcRequestHash({ slug, ...content })` (`incoming.full-inspection.service.ts:48`).
  Since `8a740f7df` the strict request refuses a `reason` with 422 before the service runs (BR31), so the hash holds no reason and the order
  stores `reason: null`. The scope, the audit event, and the version checks did not change.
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
  so a reuse of the sample does not count them twice (BR26). `takenByRecheck` takes the issues of every test. In `d268f70d5`, `destructive` and
  `issue` became optional in the response only (H06). `8a740f7df` removes them and the request fields (section below).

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
- A08 Data integrity: not found. Checked: no update or delete path on posted rows; `qc_lots_balance_check` and the status CHECK hold. The
  deferred special-balance triggers are dropped in `6af2f08bd` with the column they checked (section below).
- A09 Logging and alerting: not found. No controller changed; each command still writes its activity log and audit event.
- A10 Exceptional conditions: not found. The removed refusal `QC_SPECIAL_TEST_DESTRUCTIVE_REFUSED` leaves no unhandled path.
- API3 Object properties: not found. The responses lose fields and gain none.
- API4 Resource consumption: n/a, no new list or body field.
- API9 Inventory: not found. The module docs and the Postman collection change in T17.
- API10 Third-party APIs: n/a.

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| POST `/qc/incoming/:slug/decisions` | ok: the tick answers 422 (`8a740f7df`) | ok: hash above | ok: keys unchanged | ok: unchanged | ok: BR21 bound kept | ok: no Goods Issue to undo | ok: photo rules unchanged |
| POST `/qc/incoming/:slug/full-inspections` | ok: a reason answers 422 (`8a740f7df`) | ok: hash without a reason | ok: release key | ok: unchanged | n/a | ok: adds a row only | n/a |
| POST `/qc/incoming/:slug/corrections` | ok | ok: unchanged | ok: unchanged | ok: unchanged | ok | ok: every Goods Issue blocks | n/a |
| POST `/qc/issue/:slug/reverse` | ok | ok: a second reversal is refused | ok: key unchanged | ok: category check | ok: balance CHECK | ok: `QC_LOT_SORTED`; late HOLD goes to a new check | n/a |
| GET `/purchase/po/:slug/reject-followups/photos/:photoSlug` | n/a | n/a | ok: 403 | ok: 404 other PO | n/a | n/a | ok: presigned link |

## Checks of this run (source of `f5f0cde7d`)

- `src/test/qc`: 1792 pass, 0 fail, exit 0. `src/test/purchase/po`: 1214 pass, 0 fail, exit 0.
- API gate (conventions, arch, typecheck) exit 0. API build exit 0. Web typecheck exit 0.
- Probe of the late reversal: 1 pass (scratch file in `/tmp/qcnd-be/`, not committed).
- Not run on `f5f0cde7d`: the full API suite (not this slot), the migration tests (no migration existed yet; `6af2f08bd` adds one, see below),
  the shared gate (the contract commit is ARC's T4).

## Re-review of f5f0cde7d..7d0cf658c

Reviewer: claude:claude-opus-5-5 (ARC, Orca task `task_d7f49871f0c1`, QA finding Q2). This model built `6af2f08bd`, `8a740f7df`, and `6919fa684`.
Commits, for `apps/api`, `packages/shared`, and the migration:

- `39aabe483`: tests and one comment (`incoming-decision-rules.shared.ts`). No runtime change.
- `6af2f08bd`: `schema.prisma`, migration `20261223090000_qc_no_destructive_test`, its migration test, the historical migration test, and the
  service no longer writes `destructive`.
- `8a740f7df`: the contract removal in `packages/shared` and the API route tests.
- `6919fa684`: comments in `incoming-decision.schema.ts` and `incoming.full-inspection.service.ts`, test comments, and the migration scan.
- `7d0cf658c`: a web test only (see the fe record).

Checked:

- **Migration** [Certain, read and run]. One transaction. `LOCK TABLE "qc_lots", "qc_decision_special_tests", "qc_issues", "qc_issue_items"
  IN ACCESS EXCLUSIVE MODE` comes first, in the lot-first order of the services. The guard runs next, before every drop. It counts the
  destructive tests, the issues with `special_test_id` (a REVERSED one too), and the lots with `special_sample_qty <> 0`. A hit raises 23514
  `qc_no_destructive_test_guard`, and the migration changes nothing. Every DROP names its object; no CASCADE. No statement writes a row.
  `qc_lots_quality_status_check` gets its text of `20261216094251_qc_lot_quality` back: REJECT needs `reject_qty = accepted_qty`.
- **No lost integrity rule that a live path needs** [Certain, read]. The 9 dropped triggers and 8 functions checked only rows with
  `special_test_id` or `special_sample_qty`; both columns are gone, so nothing is left for them to check. The live writers of
  `quality_status` agree with the restored CHECK. `statusOf` (`incoming-decision-posting.shared.ts:49`) writes REJECT only when
  `reject_qty = accepted_qty`. `applyLotChanges` (`goods-issue.shared.ts:115`) keeps HOLD and REJECT and writes RELEASE only when
  `accepted_qty > hold + reject`. No live code wrote `special_sample_qty` after `f5f0cde7d`, so it was 0 on every row and the old REJECT
  branch was already this one. Kept: the frozen and published-standard guards, the name and plan CHECKs, `qc_lots_balance_check`, and
  `qc_decision_defects.special_test_id` with its foreign key. The migration test asserts each kept object.
- **Strict request (AB13)** [Certain, read and run]. `readMultipartPayload` (`incoming.decision.controller.ts:44`) parses the payload with
  `RequestQCIncomingDecisionSchema` before the service stores a file. The route test "AC58, AB13" sends `destructive` true and false. Each
  answers 422 `VALIDATION_ERROR` at `decision_items.0.special_tests.0`. No storage `put`, and no row changes. The move refuses `reason`
  with 422 (`incoming.full-inspection.routes.test.ts`, BR31).
- **Replay and hash (AB14)** [Certain, read and run]. Validation runs before the replay lookup, so the hash only sees requests without the
  removed fields. A stored answer with `destructive`, `issue`, `special_test_blockers`, or `special_sample_qty` still replays. The response
  schemas are not strict and strip those fields (`incoming.decision-view.test.ts`, `incoming.special-test-issue.test.ts:201`, and the
  literal old-JSON cases in `incoming.schema.test.ts` and `issue.schema.test.ts`).
- **No request value echoed unsafely** [Certain, read]. The 422 of an unknown key names the key in `message` (`Unrecognized key: "<key>"`).
  The error handler returns it as JSON and does not log it (`error.handler.ts:9`). `QC_DECISION_MAX_PAYLOAD_BYTES` and the body limit
  bound its length. The web shows it as React text.
- **`6919fa684` comments** [Certain, read]. The text now matches the code; the migration scan also names `qc_lots_quality_status_check`.

Findings: none. Severity count: High 0, Medium 0, Low 0.
Coverage changes against the first review: Idempotency, Race conditions, N+1, A01, A05, A07, API1–API10: unchanged, not found or n/a.
A08: not found (the integrity items above). A10: not found; a refused field is a 422 with a path, never a 500.

Checks of this re-review (head `7d0cf658c`):

- `NODE_ENV=test DATABASE_URL=<flamboyan_qcnd_mig_test, port 5432> bun test --serial src/test/migration/qc-no-destructive-test.migration.test.ts
  src/test/migration/qc-special-test.migration.test.ts`: 76 pass, 0 fail, exit 0.
- `bun run check:security -- --base 8037fb5a6 --head HEAD` on `7d0cf658c`: exit 0, `security-quality: PASS (122 changed files, 2 security scope(s))`.
- Earlier runs on `6919fa684` (task `task_fa9edac87390`): shared, API, and web gates exit 0.

## Re-review of 7d0cf658c..27e978b90

Reviewer: claude:claude-opus-5-5 (ARC, Orca task `task_5fd887b481ad`). This model made the merge and the fix.
Scope: the integration only. PR #1078 itself has its own evidence on main: `docs/reviews/2026-12-22-qc-hold-texts-be-security.md` and
`docs/reviews/2026-12-22-qc-hold-texts-fe-security.md`.

Commits:

- `9fd2981bc`: `git merge --no-ff origin/main` (`c7995607e`). Two of the four resolved source conflicts are on this side.
  - `incoming-decision-view.shared.ts`: against our parent `560160baf`, it adds main's `hold_action` of a decision, read only with
    `holdActions` of the detail. Against main, it drops the filter on `qc_issues.special_test_id`, so `samples` lists every Goods Issue
    of the decision; the column no longer exists, and no Goods Issue names a special test.
  - `incoming.schema.ts`: against our parent, it adds main's `hold_action_changes` and `inspection_form` of a lot. Against main, it drops
    `special_test_blockers` and `special_sample_qty`.
- `27e978b90`: `inspection-form-calculation.ts` types a special test without `destructive`. The form reads only the name, Jumlah cacat,
  and plan of each test, so its answer does not change. One API test of the form uses the sort of AC55 (Good 976, Issue 24).

Checked:

- **Form-templates routes and checks** [Certain, read]. No route file, `incoming.hold-action.service.ts`, `incoming-hold-action.shared.ts`,
  or `hold-lock.shared.ts` differs from main (`git diff c7995607e 27e978b90`). The BA text writes keep `requirePerm` first:
  `PATCH /:slug/decisions/:decisionSlug/hold-action` with `qc.incomingDecide`, and `PATCH /:slug/counts/:countSlug/hold-action` with
  `qc.incomingCount` (`incoming.route.ts:159-173`). Their scope, version, and idempotency checks are main's code, unchanged. The reads
  come only through the detail and its existing read key.
- **No removed field returns in an answer** [Certain, read and run]. `ResponseQCInspectionFormSchema.special_tests` holds the planned
  result and the name only. The new decision field `hold_action` and the lot fields `hold_action_changes` and `inspection_form` hold no
  removed name. The lot schema has no `special_test_blockers` or `special_sample_qty`. `incoming.decision-view.test.ts` and
  `incoming.sampling-plan.test.ts` still assert their absence (QC suite on `27e978b90`: 3172 pass, task `task_e020fa7adc8f`).
- **Migrations** [Certain, run]. `20261222160000_qc_hold_actions` sorts before `20261223090000_qc_no_destructive_test`; neither SQL file
  changed. The folder scan of the removal migration test accepts the folder between them; the 17 QC migration tests passed (306, exit 0).

Findings: none. Severity count: High 0, Medium 0, Low 0.
