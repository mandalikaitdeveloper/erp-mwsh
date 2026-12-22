# QA: qc-receive-quantity-difference (iteration 3)

[PR #1027](https://github.com/mandalikaitdeveloper/erp-mwsh/pull/1027) · [Plan](../plans/2026-12-21-qc-receive-quantity-difference.md) · [Acceptance criteria](../modules/qc/receive-quantity-difference/README.md)

Date: 2026-12-22 · Team mode: team · QA holder: Kujangga
Branch: `feature/qc-incoming-item` · Head commit: `868c00600` · Merge base: `ed062d6ff`
Result: PASS · Sign-off: Kujangga, 2026-12-22

Revision 2. Revision 1 tested `7c1c566fa` (iterations 1–3) and ended FAIL at the migration gate (Q1). It stayed on a local branch
and never reached the PR. This revision covers the integrated head: iterations 1–4, the `Terima Fisik` layout change, and the fix of Q1.

## Findings

| ID | Severity | Finding | Owner | Status |
|---|---|---|---|---|
| Q1 | Medium | The [shipment arrival test](../../apps/api/src/test/migration/shipment-arrival.migration.test.ts#L263) required SQLSTATE `23001`. PostgreSQL 16 and 17 answer `23503`. The merge base has the same failure. | BE | Fixed in `b774150bb`: the test accepts both values, as the other migration tests do (L358). |
| Q2 | Low | In revision 1 the parallel suite had no Redis on port 6379 for its AC5 check. | QA | Closed. A temporary Redis on loopback port 6379 served this run. |
| Q3 | Low | No browser run exists for the dialog, the bell, or the layout change. jsdom has no layout. | QA | Open low. Issue #1043 tracks the browser check. |

Q1 before and after the fix, on a `postgres:16` container with the [CI database settings](../../.github/workflows/sop-gate.yml#L309):

| Commit | Command | Result |
|---|---|---|
| `3a141681d` | `bun run --cwd apps/api test:migration` | 692 passed, 1 failed (BR21), 3 skipped |
| `868c00600` (fix `b774150bb`) | same | 693 passed, 0 failed, 3 skipped |

The three skips are in [purchase-index-plans.test.ts](../../apps/api/src/test/migration/purchase-index-plans.test.ts#L300) and exist on `main`.

## Environment and checks

- API: no running server. Route tests use `app.request` with tokens per case. Database `flamboyan_thresher1027_test` on PostgreSQL 17.12,
  cloned per worker; Redis 7 on port 6380. Migration suite: a disposable PostgreSQL 16 container. Never a production database.
- Web: no running server. Vitest 4.1.12 with React Testing Library in jsdom. No browser, E2E, or manual run.
- The black box rows are automated requests and DOM interactions. Navigation rows observe router calls only.
- Accounts: fixtures for warehouse staff, tracking readers, category-restricted readers, suspended accounts, act-as sessions, and
  anonymous requests. No password, token, or cookie is in this report.
- Code read: each test body that a BB or WB row cites is identical at `7c1c566fa` and at the head, except the two `incoming-forms.test.ts` cases and
  the API cases of AC10, AC22, BR2, and AC18 (`868c00600`). Those were read again. AC10 only moved its input to the equal
  constant `SHORT`. The notification code has no change after `7c1c566fa`.
- Each row below names the commit that ran. `27fbc64bb..868c00600` changes two API test files and one comment in
  `incoming.receive.service.ts`. No file of `apps/web` or `packages/shared` changed in it, so the web runs hold for the head.
- No file of `packages/shared` and no Postman file changed after `3a141681d`, so those two results hold for the head.

| Check | Commit | Exit | Evidence |
|---|---|---:|---|
| API gate | `868c00600` | 0 | Conventions, 74 architecture tests, and type check passed |
| Shared gate | `3a141681d` | 0 | 2,686 passed |
| Full API suite, four workers | `868c00600` | 0 | 10,749 passed, 0 failed, 650 files |
| Migration suite on PostgreSQL 16 | `868c00600` | 0 | 693 passed, 0 failed |
| Web conventions, architecture, and type check | `27fbc64bb` | 0 | 11 architecture tests passed |
| Web logic suite | `27fbc64bb` | 0 | 5,306 passed, 524 files |
| Web component suite, three shards | `27fbc64bb` | 0 | 4,767 passed (1,557, 1,497, and 1,713), 392 files |
| Strict parity | `27fbc64bb` | 0 | 0 errors |
| Postman JSON | `f24795b17` | 0 | Valid; the collection has no later change |
| `check:security` against `ed062d6ff` | `27fbc64bb` | 0 | PASS, 220 changed files, two scopes |
| Shipment and form scenarios | `868c00600` | 0 | Six requests and two form cases passed |

GitHub Actions did not start a job for this PR. GitHub answers "recent account payments have failed or your spending limit needs to be
increased". The local runs above replace CI for this report; `ci-ok` is not green.

### Scenario checks

The harnesses and logs are local under `.design-board/qa/receive-difference-1027/`, outside Git.

- `shipment.test.ts` uses SH-01 with A at 100 and B at 50. A at 80 saves without a reason. A at 105 fails without a reason. With a
  reason, 110 saves and 110.01 needs the confirmation. A at 125 answers 422 first, and saves on HOLD with the confirmation.
- `merge.test.tsx` runs DIRECT and COUNT through the dialog, hook, and multipart service. The first response is lost after the
  confirmation. "Kirim Ulang" sends the same payload and key, with the reason and the confirmation, and without `notes`.

AC10 and AC13 use equivalent count fixtures in PCS. AC27 uses 111 and 56 in the DOM and 125 and 60 in the API.

## Black box

| ID | AC or scope | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB1 | AC1 | Route | Confirm 125 against 100 with a reason. | Save the actual quantity on hold. | 201. Received and HOLD both equal 125. | PASS | [incoming.routes.test.ts:312](../../apps/api/src/test/qc/incoming/incoming.routes.test.ts#L312) |
| BB2 | AC2 | Negative | Submit 105 without a reason. | Reject the request before posting. | 400 QC_QUANTITY_MISMATCH. The message requests a reason. Zero receipts. | PASS | [incoming.routes.test.ts:293](../../apps/api/src/test/qc/incoming/incoming.routes.test.ts#L293) |
| BB3 | AC3 | Shortage | Receive 80 against 100 without a reason. | Save 80. | 201. The receipt item holds 80. | PASS | [incoming.routes.test.ts:304](../../apps/api/src/test/qc/incoming/incoming.routes.test.ts#L304) |
| BB4 | AC4 | Negative | Submit 125 with a reason and no confirmation. | Return both quantities without posting. | 422 QC_RECEIVE_CONFIRMATION_REQUIRED with 100 and 125. Zero receipts. | PASS | [incoming.routes.test.ts:312](../../apps/api/src/test/qc/incoming/incoming.routes.test.ts#L312) |
| BB5 | AC5 | Boundary | Receive 110 against 100 with a reason. | Accept exactly 110% without confirmation. | 201. The form sent no confirmation flag and showed no question. | PASS | [incoming.routes.test.ts:293](../../apps/api/src/test/qc/incoming/incoming.routes.test.ts#L293), [incoming-receive-dialog.test.tsx:597](../../apps/web/src/test/qc/incoming/incoming-receive-dialog.test.tsx#L597) |
| BB6 | AC6 | Surplus | Receive A at 125 and B at 50 against 100 and 50. | Notify each eligible reader once about A. | One unread receipt row for R1. SH-01 lists only A with +25. | PASS | [incoming.receive-notification.test.ts:86](../../apps/api/src/test/qc/incoming/incoming.receive-notification.test.ts#L86), [notification.routes.test.ts:319](../../apps/api/src/test/me/notification/notification.routes.test.ts#L319), [notification-bell.test.tsx:311](../../apps/web/src/test/me/notification/notification-bell.test.tsx#L311) |
| BB7 | AC7 | Shortage | Receive A at 80 and B at 50. | Report only the shortage. | A shows 100 → 80. The response reports −20. | PASS | [incoming.receive-notification.test.ts:97](../../apps/api/src/test/qc/incoming/incoming.receive-notification.test.ts#L97), [notification.routes.test.ts:332](../../apps/api/src/test/me/notification/notification.routes.test.ts#L332), [notification-bell.test.tsx:320](../../apps/web/src/test/me/notification/notification-bell.test.tsx#L320) |
| BB8 | AC8 | Equal | Receive 100 and 50 as shipped. | Send no notification. | Zero notification rows for the PO. | PASS | [incoming.receive-notification.test.ts:107](../../apps/api/src/test/qc/incoming/incoming.receive-notification.test.ts#L107) |
| BB9 | AC9 | Permission | Save A at 125 with restricted and suspended accounts present. Save A at 80 in act-as mode. | Exclude ineligible accounts and both acting identities. | R2, W1, suspended and tracking-denied accounts got no row. Act-as left R1 alone. | PASS | [incoming.receive-notification.test.ts:86](../../apps/api/src/test/qc/incoming/incoming.receive-notification.test.ts#L86), [incoming.receive-notification.test.ts:126](../../apps/api/src/test/qc/incoming/incoming.receive-notification.test.ts#L126) |
| BB10 | AC10 | Count | Release a count of 1,792 against 1,800 received. | Notify a tracking reader without write access. | One QC_COUNT_DIFFERENCE row shows −8 PCS. | PASS | [incoming.count-notification.test.ts:147](../../apps/api/src/test/qc/incoming/incoming.count-notification.test.ts#L147) |
| BB11 | AC11 | Permission | P1, with pay and tracking write, pays an IMPORT PO. The reader without tracking write is a candidate recipient. | Retain payment restrictions. | P2 got one row and the reader got none. The fixture is IMPORT, not the LOCAL PO of AC11; the recipient rule is the same for each category. | PASS | [payment.notification.test.ts:70](../../apps/api/src/test/purchase/po/payment/payment.notification.test.ts#L70) |
| BB12 | AC12 | Replay | Repeat a confirmed receive with the same key. | Return the same receipt without duplicate effects. | 201 then 200. Same slug, replay flag changed, one posting and one notification. | PASS | [incoming.routes.test.ts:441](../../apps/api/src/test/qc/incoming/incoming.routes.test.ts#L441), [incoming.receive-notification.test.ts:142](../../apps/api/src/test/qc/incoming/incoming.receive-notification.test.ts#L142) |
| BB13 | AC13 | Count | Receive 2,250 against 1,800. Count 2,250. | Compare the count with the receipt. | One receive difference and zero count differences. | PASS | [incoming.count-notification.test.ts:161](../../apps/api/src/test/qc/incoming/incoming.count-notification.test.ts#L161) |
| BB14 | AC14 | DOM | Click an unread receive notification. | Mark it read and request PO Delivery. | One navigation call targets the PO slug and tab all. The read action receives the notification slug. | PASS | [notification-bell.test.tsx:349](../../apps/web/src/test/me/notification/notification-bell.test.tsx#L349) |
| BB15 | AC15 | Absent | Omit A and receive B as shipped. | Report the entire shortage for A. | The API returns zero received, −100 and is_absent. The bell says “tidak datang (dikirim 100 Pcs)”. | PASS | [notification.routes.test.ts:339](../../apps/api/src/test/me/notification/notification.routes.test.ts#L339), [notification-bell.test.tsx:320](../../apps/web/src/test/me/notification/notification-bell.test.tsx#L320) |
| BB16 | AC16 | DOM | Enter 125 against 100. Cancel, reopen and confirm. | Retain entries and wait for explicit confirmation. | Batal received focus. Cancel kept 125. Only Simpan sent the flag. | PASS | [incoming-receive-dialog.test.tsx:557](../../apps/web/src/test/qc/incoming/incoming-receive-dialog.test.tsx#L557) |
| BB17 | AC17 | Batches | Confirm one of two batches of 60 and 65. Then confirm both. | Require both flags for the combined 125. | 422 with zero receipts, then 201. | PASS | [incoming.routes.test.ts:355](../../apps/api/src/test/qc/incoming/incoming.routes.test.ts#L355) |
| BB18 | AC18 | Conflict | Remove the confirmation from a saved request under the same key. | Reject the changed request. | 409 `IDEMPOTENCY_CONFLICT`. Receipt, stock movement, and notification counts stayed at one. | PASS | [incoming.routes.test.ts:418](../../apps/api/src/test/qc/incoming/incoming.routes.test.ts#L418), [incoming.routes.test.ts:388](../../apps/api/src/test/qc/incoming/incoming.routes.test.ts#L388) |
| BB19 | AC19 | Retry | Lose the response. Resend and receive the confirmation error. | Release the uncertain attempt and ask again. | The question opened. Cancel restored the enabled form without Kirim Ulang. | PASS | [incoming-receive-dialog.test.tsx:720](../../apps/web/src/test/qc/incoming/incoming-receive-dialog.test.tsx#L720) |
| BB20 | AC20 | Allocation | Receive 80 without a shipment. Set the SJ quantity to 150 and allocate 100. | Keep 100 as the reference after posting. | Both allocations reached zero. The row retained 100, 80 and −20. | PASS | [notification.routes.test.ts:359](../../apps/api/src/test/me/notification/notification.routes.test.ts#L359) |
| BB21 | AC21 | Permission | Render the topbar with and without tracking read. Change the unread count. | Gate the bell on read access. Hide a zero badge. | Read alone showed the bell. Write alone hid it. The badge disappeared after reading. | PASS | [topbar.test.tsx:45](../../apps/web/src/test/layout/topbar.test.tsx#L45), [notification-bell.test.tsx:121](../../apps/web/src/test/me/notification/notification-bell.test.tsx#L121), [notification-bell.badge.test.tsx:63](../../apps/web/src/test/me/notification/notification-bell.badge.test.tsx#L63) |
| BB22 | AC22 | Count | Save 1,792 and 1,860 against 1,800 as RECHECK and as HOLD. | Send no count notification. | The four counts were stored. None produced a recipient row. | PASS | [incoming.count-notification.test.ts:135](../../apps/api/src/test/qc/incoming/incoming.count-notification.test.ts#L135) |
| BB23 | AC23 | Repeat read | Mark one notification read twice. | Keep the original receive details. | Both responses returned 200 and the listed receive_difference. | PASS | [notification.routes.test.ts:379](../../apps/api/src/test/me/notification/notification.routes.test.ts#L379) |
| BB24 | AC24 | Validation | Submit 12.5 Pcs for FG. Submit 1,000,000,001 units. | Reject fractions for FG and values above the maximum. | Both returned 422. The FG case posted no stock or receipt. | PASS | [incoming.routes.test.ts:478](../../apps/api/src/test/qc/incoming/incoming.routes.test.ts#L478), [incoming.routes.test.ts:488](../../apps/api/src/test/qc/incoming/incoming.routes.test.ts#L488) |
| BB25 | AC25 | Absent | Omit A without a shipment. Receive B at 50. | Keep A’s original allocation. | A kept reference 100, quantity zero and is_absent. The bell used “dialokasikan”. | PASS | [notification.routes.test.ts:372](../../apps/api/src/test/me/notification/notification.routes.test.ts#L372), [notification-bell.test.tsx:326](../../apps/web/src/test/me/notification/notification-bell.test.tsx#L326) |
| BB26 | AC26 | DOM | Open a four-item difference without a shipment. | Show all four lines without transport details. | The row showed four ordered lines, including the absent item. | PASS | [notification-bell.test.tsx:326](../../apps/web/src/test/me/notification/notification-bell.test.tsx#L326) |
| BB27 | AC27 | Multiple items | Exceed 110% on two items. Submit without flags. | List both in one question and one refusal. | The DOM listed both and sent both flags on confirmation. The API listed 125/100 and 60/50 in one 422. | PASS | [incoming-receive-dialog.test.tsx:583](../../apps/web/src/test/qc/incoming/incoming-receive-dialog.test.tsx#L583), [incoming.routes.test.ts:368](../../apps/api/src/test/qc/incoming/incoming.routes.test.ts#L368) |
| BB28 | AC28 | DOM | Enter five boxes of 25 kg against allocation 100 and SJ 150. | Base the total, warning and question on 100. | The form showed 125 kg, excess 25 kg and the allocation warning. The question showed 100 and 125 kg. | PASS | [incoming-receive-dialog.test.tsx:612](../../apps/web/src/test/qc/incoming/incoming-receive-dialog.test.tsx#L612) |
| BB29 | Access | Permission | Submit without a token, receive permission or category access. | Protect the receipt endpoint. | Anonymous returned 401. Missing receive or category grants returned 403. | PASS | [incoming.routes.test.ts:166](../../apps/api/src/test/qc/incoming/incoming.routes.test.ts#L166), [incoming.routes.test.ts:239](../../apps/api/src/test/qc/incoming/incoming.routes.test.ts#L239), [incoming.routes.test.ts:520](../../apps/api/src/test/qc/incoming/incoming.routes.test.ts#L520) |
| BB30 | Dialog | Busy and stale | Reload during confirmation. Deliver a late 422 for an older version. | Prevent outdated confirmations. | A pending save stayed busy. A stale answer showed a form message without a question. | PASS | [incoming-receive-dialog.test.tsx:646](../../apps/web/src/test/qc/incoming/incoming-receive-dialog.test.tsx#L646), [incoming-receive-dialog.test.tsx:689](../../apps/web/src/test/qc/incoming/incoming-receive-dialog.test.tsx#L689), [incoming-receive-dialog.test.tsx:750](../../apps/web/src/test/qc/incoming/incoming-receive-dialog.test.tsx#L750), [incoming-receive-dialog.test.tsx:797](../../apps/web/src/test/qc/incoming/incoming-receive-dialog.test.tsx#L797), [incoming-receive-dialog.test.tsx:814](../../apps/web/src/test/qc/incoming/incoming-receive-dialog.test.tsx#L814) |
| BB31 | Dialog | Failure | Reject a request with an unrelated error. | Keep the regular error path. | The form showed the error without a confirmation. | PASS | [incoming-receive-dialog.test.tsx:853](../../apps/web/src/test/qc/incoming/incoming-receive-dialog.test.tsx#L853) |
| BB32 | Bell | Bell states | Load an empty, pending or failed list. Retry. | Show the matching state. | Empty text, skeleton and retry action rendered. Retry invoked the query. | PASS | [notification-bell.test.tsx:152](../../apps/web/src/test/me/notification/notification-bell.test.tsx#L152), [notification-bell.test.tsx:158](../../apps/web/src/test/me/notification/notification-bell.test.tsx#L158), [notification-bell.test.tsx:165](../../apps/web/src/test/me/notification/notification-bell.test.tsx#L165) |
| BB33 | Bell | Formatting | Show a difference with no unit. | Omit missing units. | The item lines contained quantities without a unit suffix. | PASS | [notification-bell.test.tsx:343](../../apps/web/src/test/me/notification/notification-bell.test.tsx#L343) |
| BB34 | Merge | Merge regression | Open DIRECT and COUNT. Send a surplus with a reason. | Keep Catatan removed and preserve the reason. | The dialog omitted Catatan. The harness sent DIRECT and COUNT with the reason, without notes, and with the same payload on the retry. | PASS | [incoming-receive-dialog.test.tsx:470](../../apps/web/src/test/qc/incoming/incoming-receive-dialog.test.tsx#L470), [incoming-receive-dialog.test.tsx:502](../../apps/web/src/test/qc/incoming/incoming-receive-dialog.test.tsx#L502), harness `merge.test.tsx:123–153` with `merge-check.log` (Scenario checks) |

## White box

The migration references point to `apps/api/prisma/migrations/20261221120100_qc_receive_notification/migration.sql`.

| ID | Rule | Code location | Path | Test | Result | Observation |
|---|---|---|---|---|---|---|
| WB1 | BR1 | `incoming.receive.service.ts:290,381–388` and `incoming-forms.ts:90–91` | Pick shipment or allocation before clearing allocation. | AC20 and AC28 · [notification.routes.test.ts:359](../../apps/api/src/test/me/notification/notification.routes.test.ts#L359), [incoming-receive-dialog.test.tsx:612](../../apps/web/src/test/qc/incoming/incoming-receive-dialog.test.tsx#L612) | PASS | 100 remained the reference despite SJ 150. |
| WB2 | BR2 | `purchase.coverage.utils.ts:61–69` and `incoming.receive.service.ts:295–298` | Check each batch reason above the reference. | AC2, AC3, AB2, and a reason on one of two batches · [incoming.routes.test.ts:293](../../apps/api/src/test/qc/incoming/incoming.routes.test.ts#L293), [incoming.routes.test.ts:304](../../apps/api/src/test/qc/incoming/incoming.routes.test.ts#L304), [incoming.routes.test.ts:329](../../apps/api/src/test/qc/incoming/incoming.routes.test.ts#L329), [incoming.routes.test.ts:340](../../apps/api/src/test/qc/incoming/incoming.routes.test.ts#L340) | PASS | Confirmation did not bypass the reason. One missing reason answered 400 with no receipt and no stock movement. |
| WB3 | BR3 | `incoming.receive.service.ts:299–303` and `incoming-forms.ts:114–120,270` | Sum batches and require all flags above 110%. | AC17, AC27 and exactly 110% · [incoming.routes.test.ts:355](../../apps/api/src/test/qc/incoming/incoming.routes.test.ts#L355), [incoming.routes.test.ts:368](../../apps/api/src/test/qc/incoming/incoming.routes.test.ts#L368), [incoming-receive-dialog.test.tsx:597](../../apps/web/src/test/qc/incoming/incoming-receive-dialog.test.tsx#L597), [incoming-forms.test.ts:350](../../apps/web/src/test/qc/incoming/incoming-forms.test.ts#L350) | PASS | The server lists all unconfirmed items together. |
| WB4 | BR4 | `incoming.receive.service.ts:407–414` and `notification.service.ts:91–113` | Write within the transaction. Group different items in detail order. | AC6, AC8 and two differing items · [incoming.receive-notification.test.ts:86](../../apps/api/src/test/qc/incoming/incoming.receive-notification.test.ts#L86), [incoming.receive-notification.test.ts:107](../../apps/api/src/test/qc/incoming/incoming.receive-notification.test.ts#L107), [notification.routes.test.ts:346](../../apps/api/src/test/me/notification/notification.routes.test.ts#L346) | PASS | The read sums batches. Equal totals produced no notification. |
| WB5 | BR5 | `quantity-difference-notification.shared.ts:11–14` and `lib/notification.ts:29–53` | Require tracking and category read. Exclude inactive and acting accounts. | AC9, act-as and AC11 · [incoming.receive-notification.test.ts:86](../../apps/api/src/test/qc/incoming/incoming.receive-notification.test.ts#L86), [incoming.receive-notification.test.ts:126](../../apps/api/src/test/qc/incoming/incoming.receive-notification.test.ts#L126), [payment.notification.test.ts:70](../../apps/api/src/test/purchase/po/payment/payment.notification.test.ts#L70) | PASS | Payment recipients retained their existing rules. |
| WB6 | BR6 | `incoming.receive.service.ts:114,200–201,212–213,448` | Replay identical keys. Reject a changed confirmation. | AC12, AB1 and AC18 · [incoming.routes.test.ts:441](../../apps/api/src/test/qc/incoming/incoming.routes.test.ts#L441), [incoming.routes.test.ts:418](../../apps/api/src/test/qc/incoming/incoming.routes.test.ts#L418) | PASS | The retry kept one receipt and one stock movement. |
| WB7 | BR7 | `incoming-count-posting.shared.ts:179–193` | Compare the count with the receipt. Suppress zero and repeated differences. | AC10, AC13, AC22 and same Selisih · [incoming.count-notification.test.ts:147](../../apps/api/src/test/qc/incoming/incoming.count-notification.test.ts#L147), [incoming.count-notification.test.ts:161](../../apps/api/src/test/qc/incoming/incoming.count-notification.test.ts#L161), [incoming.count-notification.test.ts:135](../../apps/api/src/test/qc/incoming/incoming.count-notification.test.ts#L135), [incoming.count-notification.test.ts:173](../../apps/api/src/test/qc/incoming/incoming.count-notification.test.ts#L173) | PASS | A changed correction sent another row. Hold and recheck sent none, for a short and for a surplus count. |
| WB8 | BR8 | `notification.service.ts:93–106` and `notification-list.tsx:119–122` | Map missing receipt rows to absent items. | AC15 and AC25 · [notification.routes.test.ts:339](../../apps/api/src/test/me/notification/notification.routes.test.ts#L339), [notification.routes.test.ts:372](../../apps/api/src/test/me/notification/notification.routes.test.ts#L372), [notification-bell.test.tsx:320](../../apps/web/src/test/me/notification/notification-bell.test.tsx#L320), [notification-bell.test.tsx:326](../../apps/web/src/test/me/notification/notification-bell.test.tsx#L326) | PASS | The line names the shipment or allocation. |
| WB9 | BR9 | `notification-bell.tsx:21,35–40` and `notification.service.ts:34` | Gate the bell and filter by logged-in account and category. | AC21 and AB4 · [topbar.test.tsx:45](../../apps/web/src/test/layout/topbar.test.tsx#L45), [notification-bell.test.tsx:121](../../apps/web/src/test/me/notification/notification-bell.test.tsx#L121), [notification.routes.test.ts:393](../../apps/api/src/test/me/notification/notification.routes.test.ts#L393) | PASS | The API excluded unreadable rows from list and count. |
| WB10 | AB1 | `incoming.receive.service.ts:212,411` and `migration.sql:15` | Repeat one key concurrently. | Two parallel requests give one effect · [incoming.routes.test.ts:441](../../apps/api/src/test/qc/incoming/incoming.routes.test.ts#L441), [notifications.migration.test.ts:291](../../apps/api/src/test/migration/notifications.migration.test.ts#L291) | PASS | One 201 and one 200. One notification per recipient. |
| WB11 | AB2 | `purchase.coverage.utils.ts:66` | Set the flag without giving a reason. | The confirmation never replaces the reason · [incoming.routes.test.ts:329](../../apps/api/src/test/qc/incoming/incoming.routes.test.ts#L329) | PASS | 400, zero receipts. |
| WB12 | AB3 | `incoming-forms.ts:114–120` | Enter 1,000 against 100. | 1.000 against 100 is listed · [incoming-forms.test.ts:188](../../apps/web/src/test/qc/incoming/incoming-forms.test.ts#L188), [incoming.routes.test.ts:478](../../apps/api/src/test/qc/incoming/incoming.routes.test.ts#L478) | PASS | The logic included the typo in the question. The API enforced the maximum. |
| WB13 | AB4 | `notification.service.ts:34` | Remove category read access. | Without the category read key · [notification.routes.test.ts:393](../../apps/api/src/test/me/notification/notification.routes.test.ts#L393) | PASS | No row, zero count and 404 on mark read. The row stayed unread. |
| WB14 | AB5 | `migration.sql:18` | Link a receipt from another PO. | A receipt of another PO is refused · [notifications.migration.test.ts:282](../../apps/api/src/test/migration/notifications.migration.test.ts#L282) | PASS | The composite foreign key rejected the link. |
| WB15 | BR3 with final-decision BR54, BR56 | `incoming-forms.ts:250–275` | An item over 110% has two batches and a "Tidak ada batch" row. | Every lot row carries the confirmation, the marked row too · [incoming-forms.test.ts:350](../../apps/web/src/test/qc/incoming/incoming-forms.test.ts#L350) | PASS | Iterations 3 and 4 work together after the merge. |

## Security review

| Track | Evidence | Open high or medium security findings | Result |
|---|---|---:|---|
| API | [Backend review](../reviews/2026-12-21-qc-receive-quantity-difference-be-security.md) | 0 | PASS |
| Web | [Frontend review](../reviews/2026-12-21-qc-receive-quantity-difference-fe-security.md) | 0 | PASS |

The receiver checks the reason and the confirmation before it creates the receipt and posts stock. Earlier writes of the request (internal
number, ATA, Surat Jalan data) are in the same transaction and roll back; the service then tries to remove the uploaded
objects and logs a warning when a removal fails. The recipient query filters account status and permissions.
The notification list uses nested selects and keeps the account and category filters.

CODE reviews (`codex:gpt-6.3-astra`):

| Scope | Approved commit | Record |
|---|---|---|
| Iteration 3 | `a5d6df23c` | [branch r4](../reviews/2026-12-21-qc-receive-quantity-difference-code-branch-r4.md) |
| Merge of iterations 1–4 | `1f6cf46fd` | [merge1027 r2](../reviews/2026-12-22-qc-receipt-batch-per-row-code-merge1027-r2.md) |
| Layout change, Q1 fix, and docs | `27fbc64bb` | [layout r3](../reviews/2026-12-22-qc-receive-form-layout-code-branch-r3.md) |
| Test fixes of the QA final review r1 | `868c00600` | [QA fixes r1](../reviews/2026-12-22-qc-receive-quantity-difference-code-qa-fixes-r1.md) |
| Records after `868c00600` (docs only) | `68033ab99` | [QA fixes r2](../reviews/2026-12-22-qc-receive-quantity-difference-code-qa-fixes-r2.md) |

## Sign-off

- [x] Every BB and WB row is PASS.
- [x] No high or medium finding is open, and the CODE review of the last delta is APPROVED.
- [x] The QA final review is APPROVED: [r4](../reviews/2026-12-21-qc-receive-quantity-difference-qa-final-r4.md) at `68033ab99`.
- [x] No password, token, cookie, or reset link appears in the evidence.

QA sign-off: Kujangga, 2026-12-22. Claude Code recorded it on the instruction of the user of 2026-12-22: merge when the local gates,
the codex reviews, and QA pass. The user accepted that `ci-ok` is not green (GitHub billing) and that no browser check ran (Q3, #1043).
