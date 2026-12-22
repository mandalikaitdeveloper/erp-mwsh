# Security review: be track of the QC full inspection on `main` (T8–T12)

Date: 2026-12-23
Branch: feature/qc-full-inspection-be
Plan: docs/plans/2026-12-22-qc-full-inspection-main.md (T13, on the branch `feature/qc-full-inspection`)
Position: BE (Orca worker, task `task_4befabd9cf8c`; this run is the `self-review BE`)
Reviewer: claude:claude-opus-5-6, the model that also built the track. The CODE review by another model family is still to come.
Diff: `git diff 87439ca0d..35f8e1daa -- apps/api`, plus the contract commit `87439ca0d` (`packages/shared`, the migration `20261222090500_qc_full_inspection`)
Input, not evidence: the security file of the first build (`feature/qc-full-sorting-be`). Each finding that repeats here was checked again on this code.

Scope: apps/api (qc/incoming: "Sortir 100%", "Hitung 100%", both results, the move, the corrections, the detail, the plans; qc/internal: the waiting issues of a "Cek ulang", the Goods Issue posting; qc/issue: reversal and loan return; purchase/internal: the reject follow-up and its photo link), packages/shared/src/qc, the migration
Skill: backend-security-review
Findings: 5 found, each with a disposition. Severity count: High 0, Medium 0, Low 5. BE-SEC-01 (low, S10, S14) is new and accepted by the user. BE-SEC-02 (low, A10, H02), BE-SEC-03 (low, S11), BE-SEC-04 (low, S26), and BE-SEC-05 (low, S06) are older than this change and are follow-ups.
Remediation: no code change. BE-SEC-01 is accepted as it is (user decision of 2026-12-23). BE-SEC-02 is a follow-up for ARC. BE-SEC-03 stays the follow-up of
`docs/modules/qc/final-decision/README.md`. BE-SEC-04 and BE-SEC-05 are follow-ups for BE.
Re-review: 2026-12-23, dispositions only. The source is still the source of `35f8e1daa`, and no test ran again.
`bun run check:security -- --base 63743280d --head HEAD` on `cea681fc0`: exit 0, `security-quality: PASS (98 changed files, 1 security scope(s))`.
Status: PASS

Status rule: PASS means no high or medium finding is open, and every low finding has a disposition. The orchestrator gave the dispositions on 2026-12-23.

## Routes reviewed

26 routes: the 25 of the two QC modules and the follow-up photo link. Each QC route has `requirePerm` or `requireAnyPerm` as its first middleware (BSEC001).

- `qc/incoming`: 17 (12 in `incoming.route.ts`, 5 in `incoming.decision.route.ts`). New: `POST /:slug/full-inspections`, with
  `requirePerm(qc:incoming:release)`, `validate("param")`, the 2 MiB body limit, and a strict `validate("json")`.
  Changed in behavior: `POST /:slug/decisions`, `/counts`, `/corrections`, `/final-decisions`, `GET /:slug`, and `GET /:slug/sampling-plans`. Their keys did not change.
- `qc/issue`: 8. Changed in behavior: create, return, reversal, reversal of a return, and `reversal_blocked` of the detail. Their keys did not change.
- Purchase: the photo link of the reject follow-up. The service checks the PO category `read` key before the photo lookup.

No `me/` route and no global lookup list is in scope.

## 🔴 Must fix

None.

## 🟡 Should fix

None.

## 🟢 Low

1. **BE-SEC-01 — `packages/shared/src/qc/incoming/count-calculation.ts:249`, called from
   `apps/api/src/modules/application/qc/incoming/internal/incoming-count-posting.shared.ts:105` — a full count can name fewer boxes than the
   HOLD that it answers (S10, S14)** [Certain, run]
   Evidence: "all boxes" is the sum of the box lines of the same request. Nothing compares it with the box lines of the held count.
   Probe: staff saved "Hitung 100%" with 40 boxes and 8 opened. Then the same staff sent one box of 998, one opened, with `full_count: true`.
   The server saved it as the full count, without the release key.
   Risk: staff can close the order without opening the 40 boxes. The gain is small: the same staff can also type 40 opened boxes, and no server
   check can see the difference. Both counts and the account stay in the history, and the stock still needs the final decision of Kepala QC.
   Proposed fix: read the box total of the open HOLD under the lot lock. When the full count has another total, refuse it with 422 at
   `count_items.0.box_lines`, or ask for a reason. A first count can have a wrong total, so a plain refusal needs a way out.
   Disposition: accepted as it is, user decision of 2026-12-23. The server accepts another box total: the first count can be wrong, both counts stay
   in the history, and Kepala QC decides at the end. The module README records it (Clarifications, session 2026-12-23, on `feature/qc-full-inspection`).

2. **BE-SEC-02 — `packages/shared/src/qc/incoming/incoming-decision.schema.ts:97,106,117,257`, `incoming-count.schema.ts:48,136`,
   `incoming.schema.ts:303` — a NUL character in older slug fields gives a 500 (A10, H02)** [Certain for three routes, run]
   Evidence: a `lot_slug` with NUL answered 500 on `POST /counts` and `POST /final-decisions`. A `source_event_slug` with NUL answered 500 on
   `POST /corrections` (kind DECISION). The new move answered 422, because its schema refuses NUL. The other listed fields have the same schema and were not run.
   Risk: no write (0 audit events) and no internal text in the answer. An account with the key can fill the error log.
   Proposed fix: `refuseNulCharacter(StockSlugSchema)` in these fields, with one schema test for each.
   Disposition: older than this change, low. Follow-up for ARC, because the contract is locked.

3. **BE-SEC-03 — `apps/api/src/modules/application/qc/incoming/incoming.count.service.ts:38` (`countItemHash`) — the request hash has no
   `release_reason` (S11)** [Certain, read]
   Evidence: the same key with another release reason replays the first answer, not 409 `IDEMPOTENCY_CONFLICT`. The new fields
   `full_inspection` and `full_count` are in the hash (AB9).
   Risk: no second posting. The user can believe that the second reason was stored.
   Proposed fix: add the field only when the request has it. A stored request with a reason then no longer matches its old hash, so the fix needs a decision about old keys.
   Disposition: older than this change, low. It stays the follow-up of `docs/modules/qc/final-decision/README.md`.

4. **BE-SEC-04 — `apps/api/src/modules/application/qc/issue/issue.controller.ts:30,48,57,66,75` — typed text reaches the activity log with its
   control characters (S26)** [Certain, read]
   Evidence: `recipient_name` and `reason` go into the text as sent. This change does not touch the controller, so L139 does not apply.
   Risk: a holder of a Goods Issue key can forge a second line in the activity log.
   Proposed fix: `withoutControlChars`, as in `incoming.controller.ts:62,112`, with one test for each line.
   Disposition: older than this change, low. Follow-up for BE.

5. **BE-SEC-05 — `apps/api/src/modules/application/qc/issue/issue.route.ts` — the six POST routes have no `bodyLimit` (S06, S22)** [Certain, read]
   Evidence: the schemas cap the items, but the server reads the body before the parse. `src/app.ts:95` has only the 60 s timeout.
   Risk: an account with a Goods Issue key can make the server read a large body.
   Proposed fix: the 2 MiB limit of the Incoming routes, with a 413 test.
   Disposition: older than this change, low. Follow-up for BE. This change adds no field to these requests.

## Items checked in depth

- **A corrected count while "Hitung 100%" waits (BR18, AB11).** `correctCount` reads the newest active count and its order under the lot lock. It asks
  for `qc:incoming:release` before the first write, with and without a replacement. `at_check` has no part in it, so a choice and a move are equal. The
  direct path has the same key: while the order waits, only a full count or a Release of the held quantity passes, and that Release needs the key. A
  receive correction can still end the whole lot. It needs `qc:incoming:correct`, the category `reverse` key, and a reason.
- **Idempotency of the move.** The scope has its own operation and the account. The hash has the Incoming, the lot, both versions, `check`, and
  `reason`. The audit event with the key, the order, and both new versions commit together. The second lookup runs under the PO and Incoming locks. The route
  key and the category key are checked again on a replay.
- **Lock order of a Goods Issue against a "Cek ulang".** A check locks PO, Incoming, lot. A Goods Issue locks the Incomings, then the lots in id
  order, then its document, and never the PO. The document number locks come after the lots in both. No cycle was found. Each side reads the waiting issue in a new
  statement after the lot lock, in read committed. The held-lock tests cover both orders for the Goods Issue and for the reversal of a return. One more test sends a correction and a Goods Issue at once.
- **Writers that lower the undecided quantity (A10).** The Goods Issue from HOLD, the reversal of a return, the count, the full count, the count
  reversal, and the correction of a check all have the limit. A destructive test has it through the sample bound: the visual sample is at least 1, and a
  special test needs a visual plan. The final decision and "Tolak seluruh lot" end the lot. The receive correction refuses a lot with an active check.
- **N+1.** `readWaitingIssues` sends two statements for all lots, and one when no lot has a marked "Cek ulang". The detail derives the value from rows that it
  already read. The follow-up reads all checks of its lots in one relation. Statement-count tests cover the detail, a chosen version, the Goods Issue detail, the follow-up, and the photo check.
- **Photo link of a "Cek ulang" line.** The PO detail and the link use the same `defectsOf`, so a photo opens only when its line shows. The lookup
  stays inside the follow-ups of that PO. A corrected, replaced, unmarked, destructive, or other-PO line answers 404.
- **Units that nobody sorted (A5, AB8).** With an active sort result, a new count, a count correction, a Goods Issue reversal to HOLD, and a loan return
  to HOLD are refused under the lot lock.
- **Migration.** The guards use fixed SQL without dynamic statements. No API code updates or deletes a row of the three tables, so the freeze
  triggers refuse no present path. The marker of a "Cek ulang" (`result`, `deviation_reason`) is frozen (I7).
- **Approved limits, not findings.** Staff can drop the issues of a "Cek ulang" with a plain Hold and then "Cek lagi" (BR19, AC39). That needs a
  typed reason, and the history shows it. A10 and the refusal of AC43 are service rules under the lot lock, without a database guard.

## Notes for ARC (no security finding)

Both notes are done on `feature/qc-full-inspection` (`46a000a06`).

- `data.md` → "The service alone guarantees the rest" does not list A10 and AC43. Add them as the recorded exception to D13.
- `packages/shared/src/qc/incoming/incoming.schema.test.ts:1228` uses `matches_delivery_note`, a name of `staging` (M1). `main` has `matches_sj`. It is test data only.

## Coverage (owasp.md)

- Idempotency: found: BE-SEC-03 (low, pre-existing). Else checked: replay, conflict per field, another account, ten parallel sends, and requests
  stored before this change, for the decision, the count, the correction, and the move. Every mutating endpoint of the changed services has a key (L222).
- Race conditions: not found. Checked: the lock order above, the triggers I5, and held-lock tests in both orders.
- N+1: not found. Checked: hand review and the statement-count tests above. No `await` in a loop over rows.
- A01 Access control / API1 / API5 / API7: not found. Checked: the move needs the release key; the service checks the category key under the locks; a lot
  of another Incoming is 404. BE-SEC-01 is a rule gap, not a missing key. Tenant isolation: n/a (S09). API7: no outbound URL.
- A02 Misconfiguration / API8: found: BE-SEC-05 (low, pre-existing). The new route has the 2 MiB limit. No CORS, header, or env change.
- A03 Supply chain: n/a, no dependency changed.
- A04 Cryptography: n/a, no secret, token, or password code changed.
- A05 Injection: found: BE-SEC-04 (low, pre-existing). The diff adds no raw SQL to the services, no dynamic `orderBy`, and no text search. No CSV or sheet output.
- A06 Insecure design / API6: found: BE-SEC-01 (low). The abuse-case walk is below.
- A07 Authentication / API2: n/a, no change to tokens or sessions. The new route answers 401 without a valid token.
- A08 Data integrity: not found. Checked: a check, its BA, and its order are never updated or deleted; a correction is a new row; each command writes an activity log and an audit event. No job is added (J02).
- A09 Logging and alerting: found: BE-SEC-04 (low, pre-existing). The cancel and correction logs of the Incoming are now stripped. A replay writes no second log. Alerting: no rule in this repo.
- A10 Exceptional conditions: found: BE-SEC-02 (low, pre-existing). The new refusals are `AppError` subclasses with fixed Indonesian texts.
- API3 Object properties: not found. Checked: the new response fields hold no internal id. `created_by` is the account email that the checks already show.
- API4 Resource consumption: found: BE-SEC-05 (low, pre-existing). A count has at most 500 weights and 500 findings, and a reason at most 500 characters. No new list endpoint.
- API9 Inventory: not found. The new route is in the module `api.md`. The Postman collection is T23.
- API10 Third-party APIs: n/a. The photo storage in S3 did not change.

## Business rules and their tests

`Q`, `R`, `C`: `incoming.full-inspection-{quality,result,count}`. `M`, `X`: `incoming.full-inspection.{routes,race}`. `K`, `S`: `incoming.recheck-issues` and
`-stock`. `I`: `issue.service`. `P`: `po.reject-followup`. `D`: the migration test. No backend rule is without a test (L007).

| Rule | Test |
|---|---|
| BR1, BR2, BR3 | Q AC1, AC3, AC4, AC24; C AC2 |
| BR4 | Q "a KG lot without a plan …"; C AC5, A3; M AC29; K "the choice Sortir 100% is refused", "the move of its Hold is refused" (AC48) |
| BR5 | the order in the detail: Q AC1, C AC2. The page text is in the fe track |
| BR6, BR7 | R AC7, AC8, AC9, AC22, AC24, AC28, AC30; K AC38 |
| BR8, BR9 | C AC10, AC11, AC12, AC26; R AB6 |
| BR10, BR11 | Q "with an order …"; R AC13, AC14; C AC13, AC25 |
| BR12, BR13, BR14 | M the move cases; Q AC17. The print is in the fe track |
| BR15, BR16 | Q AC18, AC19, AC31, AB1 |
| BR17 | Q AC21; R AC27, AC33; D I2 and I7 |
| BR18 | C AC35 and the two T07, D14 cases |
| BR19 | K AC36–AC41, AC43, AB12; S (AC44, AC46); P AC42 |
| BR20 | fe track only |

| Abuse case | Test |
|---|---|
| AB1, AB2 | Q AB1; R "AC8, AB2" |
| AB3, AB4 | Q, R, C, X |
| AB5, AB6, AB7 | M; R and C; R AB7 |
| AB8 | I, both AB8 cases; X |
| AB9, AB10 | Q, C, M; Q, R, C |
| AB11, AB12 | C "AC35, AB11"; K AB12 |

The T12 report left the photo of a destructive line unproven. This review broke `rejectLinesOf` for one run: 3 of 38 cases failed, that case included. The source was restored.

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| POST `/qc/incoming/:slug/full-inspections` | ok: strict body | ok: 201 once, then 200 | ok: 403 (AB5) | ok: 403 category, 404 lot | n/a | ok: adds a row only | n/a |
| POST `/qc/incoming/:slug/decisions` | ok: rest and BA from the server | ok: AB3, AB9 | ok: 403 (AB6) | ok: AB4 | ok: AB2, AC43 | ok: a finished check refuses a new one | ok: photo rules unchanged |
| POST `/qc/incoming/:slug/counts` | BE-SEC-01: the box total is typed | ok: AB3, AB9 | ok: 403 on a plain Hold | ok: AB4 | ok: AC11, AC32, AC44 | ok: a counted lot is refused | n/a |
| POST `/qc/incoming/:slug/corrections` | ok | ok: AB9 | ok: AB7, AB11 | ok: AB4 | ok: AC26, AC34, AC44 | ok: reversal row with a reason | n/a |
| POST `/qc/incoming/:slug/final-decisions` | ok: totals from the server | ok: key unchanged | ok: key unchanged | ok: unchanged | ok: AB12 | ok: unchanged | n/a |
| POST `/qc/issue` | ok | ok: key unchanged | ok: key unchanged | ok: unchanged | ok: AC46 | n/a | n/a |
| POST `/qc/issue/:slug/returns` | ok | ok: key unchanged | ok: key unchanged | ok: unchanged | ok: at most the open loan | ok: 409 `QC_LOT_SORTED` | n/a |
| POST `/qc/issue/:slug/reverse` | ok | ok: a second reversal is refused | ok: key unchanged | ok: unchanged | n/a | ok: 409 `QC_LOT_SORTED` | n/a |
| POST `/qc/issue/:slug/returns/:event_slug/reverse` | ok | ok: a second reversal is refused | ok: key unchanged | ok: unchanged | ok: AC46 | ok: reversal row | n/a |

The two settlement routes move no HOLD stock, and this change does not touch them.

## Checks of this run (source of `35f8e1daa`)

- QC API suite in four shards: 1817 pass, 0 fail. Migration tests: 815 pass, 3 skip, 0 fail. `po.reject-followup.test.ts`: 38 pass.
- API conventions 0 errors and 0 warnings; arch 74 pass; API typecheck exit 0. Shared gate 2767 pass. Parity `--strict` exit 0.
- Not run: the full API suite and the web checks. This launch changes no code.
- `bun run check:security -- --base 63743280d --head HEAD`: exit 1 on the first run, 0 code findings and 1 evidence error, because the status was not PASS yet. The later result is in `Re-review:`.
