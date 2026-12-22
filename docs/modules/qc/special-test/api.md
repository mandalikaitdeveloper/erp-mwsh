# QC special test (Uji Khusus) — API

After the contract lock, the source of truth is `@erp/shared` (`packages/shared/src/qc/incoming/`,
`packages/shared/src/qc/sampling-standard/`) and the route files in `apps/api/src/modules/application/qc/`. This file lists the
endpoints, permissions, and error cases. It does not copy Zod fields. Errors and envelopes: as
[lot-inspection api](../lot-inspection/api.md). Every change is additive (H06): new request fields are optional, new response fields are
optional in the response schemas, and no existing response object gains a field where its schema is strict and old clients parse it.

| Method | Path | Purpose | Permission | Success | Errors | Status |
|---|---|---|---|---|---|---|
| POST | `/api/app/qc/sampling-standard/:slug/set-special-default` | Move the mark "Default Uji Khusus" to this `PUBLISHED` version. Body: `expected_version`, `idempotency_key`, as `set-default`. Consumer: the version page | `qc:sampling-standard:publish` | 200; replay 200 | 401, 403, 404, 409, 422 | implemented |
| GET | `/api/app/qc/sampling-standard`, `/:slug` (existing) | Each version adds `is_special_default`; the detail adds `special_default_slug` (the marked version or null), read in the same snapshot. Consumer: the list and the version page, the combobox of a special test | `qc:sampling-standard:read` | 200 | as today | implemented |
| POST | `/api/app/qc/sampling-standard/:slug/archive` (existing) | Also refused on the marked version | `qc:sampling-standard:publish` | 200 | adds 409 `SAMPLING_STANDARD_IS_SPECIAL_DEFAULT` | implemented |
| GET | `/api/app/qc/incoming/:slug` (existing) | Each decidable lot with a plan adds `special_plan` (the plan of the Default Uji Khusus with its `plan_key`, or null) and `special_test_blockers` (`NOT_COUNTED`, `DESTINATION`), and `special_sample_qty`. Each decision adds `special_tests[]`; each defect line adds `special_test_position` (null for the visual test). Consumer: Cek Kualitas, Riwayat, the BA, Laporan Kualitas | `qc:incoming:read` + PO category grant | 200 | as today | implemented |
| GET | `/api/app/qc/incoming/:slug/sampling-plans?standard&purpose` (existing) | New optional `purpose`: `VISUAL` (default, as today) or `SPECIAL`. `SPECIAL` builds the special plan key. Consumer: "Ubah Standar" of a special test card | `qc:incoming:sampling-choose` + `qc:incoming:read` + PO category grant. The screen also needs `qc:sampling-standard:read` for the version list of "Ubah Standar" | 200 | as today | implemented |
| POST | `/api/app/qc/incoming/:slug/decisions` (existing) | The item adds optional `special_tests[]` (Special test item). A destructive test posts its Goods Issue in the same transaction. The outcome rule opens with an issue in any test (BR24) | `qc:incoming:decide` (route) + PO category grant; a test with `sampling_standard_slug` also `qc:incoming:sampling-choose`; a Release that follows a HOLD without a new sample also `qc:incoming:release` (service) | 201; replay 200 | as today, plus the codes below | implemented |
| GET | `/api/app/qc/incoming/:slug/decisions/:decisionSlug/defect-photos` (existing) | Also returns the photos of the special tests. The link object keeps its shape; the client maps a photo slug to its line and test through the decision detail | `qc:incoming:read` + PO category grant | 200 | as today | implemented |
| POST | `/api/app/qc/incoming/:slug/decisions` with `REJECT_LOT` (existing) | Allowed when the only goods that left the lot are Goods Issues of special tests; rejects the whole undecided rest; the lot becomes REJECT (BR22). Not the same route as Keputusan Akhir (`final-decisions`) | `qc:incoming:decide` (route) + `qc:incoming:release` (service) + PO category grant | 201 | as today | implemented |
| POST | existing Goods Issue reversal of `qc/issue` | Refused for a Goods Issue of a special test once its lot has a final decision or "Tolak seluruh lot" (BR23); checked under the lot lock. Consumer: Goods Issue detail | `qc:issue:reverse` | as today | adds 409 `QC_SPECIAL_SAMPLE_LOT_DECIDED` | implemented |
| GET | existing Goods Issue list and detail of `qc/issue` | The list rows add `lot_code` and `special_test` (`name`, or null); the detail adds `special_test` and `reversal_blocked` (`LOT_DECIDED` or null). One batched query per page; no per-row read. Consumer: the Goods Issue list and detail | as today | 200 | as today | implemented |
| GET | existing Purchasing REJECT follow-up reads (`purchase`) | Return only the lines and photos that make up REJECT (BR13). Consumer: the follow-up screen | as today | 200 | as today | implemented |

No endpoint changes for Keputusan Akhir (`POST /qc/incoming/:slug/final-decisions`): it shows no line for the destroyed units
(BR17), and its GOOD already excludes them through the undecided quantity.

## Special test item

`special_tests` is absent or an array of 1–3 objects (BR2). Absent means no special test; an empty array is refused. The object is
strict.

The fields and their shapes are in `QCSpecialTestFieldsSchema` and `QCDecisionItemInputSchema`
(`packages/shared/src/qc/incoming/incoming-decision.schema.ts`). The rules behind them:

- The test name is unique in the check, case and outer spaces ignored (BR3). A duplicate answers 422 `VALIDATION_ERROR` at
  `decision_items.0.special_tests.<i>.name`.
- The plan key is the key of the special plan that the card showed. A different current key answers 409 `SAMPLING_PLAN_CHANGED` (BR5).
- Without a chosen version the test uses the Default Uji Khusus. A chosen version is a `PUBLISHED` version with a reason, and needs
  `qc:incoming:sampling-choose` (else 403 `FORBIDDEN`, AB3) (BR7).
- Total Issue is at most n unit of the plan; 0 says "no defect". The lines add up to it, with at least one line above 0 (BR4).

The item never carries a destroyed quantity: the strict object refuses an unknown field with 422 `VALIDATION_ERROR` (AB1). The server
takes the quantity from the stored plan of the test (`sample_size`).

When the item may carry `special_tests`:

- Only an item that takes a new sample: the first check, a check after Cek ulang, or a check after a Hold that names its new
  `sampling_plan_key` (BR16). A follow-up without a new sample, `REJECT_LOT`, and a lot without a plan answer 422
  `QC_SPECIAL_TEST_NOT_ALLOWED` at `decision_items.0.special_tests`.
- A test without `sampling_standard_slug` while no version holds the mark answers 422 `QC_SPECIAL_DEFAULT_MISSING` at
  `decision_items.0.special_tests.<i>` (BR7).

Order of the checks (S11, S19): parse, permission and PO category, request hash, then the replay lookup (`storedReplay`, as
`incoming.decision.service.ts:184-196`). A stored result answers at once, also for a request saved before this change. Then the photo
counts. Within the limits: the upload, then the locks of the PO and the Incoming with a second replay lookup, then the lot lock and the
business rules. Above a limit: no upload; the service takes the PO and Incoming locks, looks up the replay again, answers a stored
result when one exists (a first request that committed while the resend waited), and otherwise answers 422.

Photo rules (BR10, S19):

- After the first replay lookup and before any upload, the service counts the photo references (new files and earlier photo slugs) per
  line, per test, and of the whole request, from the parsed payload. More than 5 in one line stays a parse error. More than 5 in the visual test or in one special test
  answers 422 `QC_DEFECT_PHOTO_LIMIT` at `decision_items.0.defects` or `decision_items.0.special_tests.<i>.defects` after the second
  replay lookup under the locks, and nothing is uploaded.
- Every `file_position` names exactly one line in the visual test or in a special test. A file that no line names is refused, as today.
- A `HOLD` line without a photo, in any test: 422 `QC_HOLD_PHOTO_REQUIRED` at the path of that line, after the replay lookup (as today).
- The parse limit stays 30 files and the request size limit stays as today: 5 + 3 × 5 = 20 photos fit.

Sample and destructive rules, checked under the lot lock after the plans are computed (BR12, BR21):

- A destructive test on a lot with `stock_place = DESTINATION` answers 422 `QC_SPECIAL_TEST_DESTRUCTIVE_REFUSED` with the reason
  `DESTINATION`; on a lot without a count, the reason `NOT_COUNTED`; on a full-inspection plan, the reason `FULL_INSPECTION`. A `DIRECT`
  lot in Gudang QC is allowed. These checks run before the BR21 check. The path is
  `decision_items.0.special_tests.<i>.destructive`.
- The n unit of the visual plan and of every special plan must add up to at most `hold_qty`. Otherwise 422
  `QC_SPECIAL_SAMPLE_ABOVE_LOT` at `decision_items.0.special_tests`.

## Outcome rule (BR24)

The shared item rule (`incoming-decision.schema.ts:104-106` today) reads "any issue": the visual `total_reject_qty` above 0, or any
special test with `total_issue_qty` above 0. With any issue, `RECHECK`, `HOLD`, and `RELEASED` are allowed; without one, only
`RELEASED`. The form uses the same shared function.

## Recommendation

The decision keeps one `recommendation`: `HOLD` when the visual Jumlah cacat or the Jumlah cacat of any special test is above its Ac
(BR9). `defect_qty` stays the visual Jumlah cacat. Each special test stores its own `defect_qty` and `recommendation`. The deviation
reason rules read the decision `recommendation`.

## Special balance of a lot (BR22)

The lot read adds `special_sample_qty`. The shared rules that compare with the accepted quantity (`canRejectLot`, `lotQualityStatus`,
`statusOf`; `decision-calculation.ts:131-139,163-167`, `incoming-decision-posting.shared.ts:49-53`) use `accepted_qty −
special_sample_qty`. The value counts every posted special-test Goods Issue of the lot, also of a corrected or replaced check.
The count comparison (`rejectedByCount`, `final-decision-calculation.ts:62`) keeps the original `accepted_qty`: the destroyed units are
not a count difference, so Issue Kuantitas stays 0 when the count matches (AC31).

## REJECT and the sorting base (BR13, BR14)

The shared calculation (`decision-calculation.ts:89-95,111-117`) counts only the lines whose test is visual or non-destructive, once, on
the decision that took the sample. The read model therefore gives each line its `special_test_position`, and each special test its
`destructive` flag, so the client and the server compute the same numbers. Lines of a later decision that reuses the sample are
references and are not counted again.

## Plan key

A special plan key hashes the whole tuple of the visual key (`sampling-plan.calc.utils.ts:61-75`: lot quantity, provisional flag,
cell, n, Ac, Re, full-inspection reason, and the version part), with two changes: the literal `"SPECIAL"` comes first, and the version
part ends with `is_special_default` instead of `is_default`. A move of the mark changes the key of every lot on the old marked version (AC10). The visual
key does not change (H06).

## Destructive Goods Issue

- One `CONSUMPTION` Goods Issue per destructive test, purpose `SAMPLING`, source HOLD, from Gudang QC, quantity `sample_size`,
  `decision_id` of the check, `special_test_id` of the test.
- The server fills `recipient_name` with "QC", `reason` with "Uji khusus merusak" (required for `CONSUMPTION`, migration
  `20261019090000_qc_incoming:915-916`), and `purpose_detail` with "Uji khusus merusak: <nama uji>", as `postDecisionSamples` fills its
  issues (`incoming-decision-posting.shared.ts:137-140`). The request carries none of them.
- `postGoodsIssues` refuses every non-GOOD line of a `DIRECT` lot (`goods-issue.shared.ts:162-165`), a rule for manual Goods Issues
  (A4). The internal call of the check passes one option, `specialTestHold`, that allows source HOLD for a `DIRECT` lot with
  `stock_place = QC_WAREHOUSE`. The option exists only on the internal path; the Goods Issue routes never pass it. The count check, the
  receipt-correction check, the version check, and the stock balance stay. A manual Goods Issue on the same `DIRECT` lot still takes GOOD
  only.
- All Goods Issues of one check go through `postGoodsIssueBatch` with one `nextQcNumbers(tx, "QCG", n)` allocation. They share the
  idempotency key of the decision command: the decision stores the key once; the Goods Issues store no key of their own.

## Stored result and read model

- `special_tests[]` per decision: the source is `ResponseQCDecisionSpecialTestSchema` in `packages/shared/src/qc/incoming/incoming.schema.ts`.
  Each test holds its position, name, destructive flag, stored plan (`sampling_plan`, with `full_inspection` and `was_default`),
  defect quantity, recommendation, and, for a destructive test, its Goods Issue.
- The decision view no longer maps the Goods Issues of special tests to `samples` (`incoming-decision-view.shared.ts:146-149`); they
  show only under their test. `samples` keeps the samples of Keputusan Akhir.
- Every new response field is optional, so a stored result from before this change still parses at its replay
  (`incoming-lock.shared.ts:120`, `incoming-stored-result.shared.ts:49-59`).
- A later decision that reuses the first sample has an empty `special_tests` and a `sample_decision_slug` that names the sample owner.
  The client shows the special tests of the decision with that slug (BR16, BR20); it never copies them onto the later decision.

## Request hash and log

The request hash (S11) adds `special_tests` only when the item has it, so an old retry keeps its hash. The decision route keeps
`OMIT_BODY` (free-text names and reasons are not logged).

## Error cases

| Status | `code` | When | Status |
|---|---|---|---|
| 409 | `SAMPLING_STANDARD_IS_SPECIAL_DEFAULT` | Archive of the version with the mark "Default Uji Khusus" (BR6, AC13). A version with both marks answers `SAMPLING_STANDARD_IS_DEFAULT` first, as before this change | implemented |
| 409 | `SAMPLING_STANDARD_NOT_PUBLISHED` | Existing, plus: `set-special-default` on a version that is not `PUBLISHED` (AC14) | implemented |
| 409 | `SAMPLING_PLAN_CHANGED` | Existing, plus: the special plan key differs from the current special plan (BR5, AC10) | implemented |
| 409 | `QC_SPECIAL_SAMPLE_LOT_DECIDED` | Reversal of a Goods Issue of a special test after the final decision or "Tolak seluruh lot" of its lot (BR23, AC42) | implemented |
| 403 | `FORBIDDEN` | Existing, plus: a special test with `sampling_standard_slug` from a user without `qc:incoming:sampling-choose` (AC16). A missing PO category grant stays 403 (AB4) | implemented |
| 422 | `QC_SPECIAL_TEST_NOT_ALLOWED` | `special_tests` on an item without a new sample, on `REJECT_LOT`, or on a lot without a plan (BR8, BR16, AC18) | implemented |
| 422 | `QC_SPECIAL_DEFAULT_MISSING` | A special test without `sampling_standard_slug` while no version holds the mark (BR7) | implemented |
| 422 | `QC_SPECIAL_TEST_DESTRUCTIVE_REFUSED` | A destructive test on a lot whose stock is in the destination warehouse, before the count, or on a full-inspection plan (BR12, AC28, AC38, AC39) | implemented |
| 422 | `QC_SPECIAL_SAMPLE_ABOVE_LOT` | The n unit of all tests are above the undecided quantity (BR21, AC29) | implemented |
| 422 | `QC_DEFECT_PHOTO_LIMIT` | Changed: more than 5 photos in the visual test or in one special test, before any upload (BR10, AC23) | implemented |
| 422 | `QC_HOLD_PHOTO_REQUIRED` | Existing, plus: a `HOLD` line of a special test without a photo (AC24) | implemented |
| 422 | `VALIDATION_ERROR` | More than 3 tests, an empty array, an empty or duplicate name, a reason without a slug, a missing `total_issue_qty`, a value above n unit, a line that is not a whole number above 0, a line sum that differs, an unknown field (AC4, AC5, AC6, AC7, AC8, AC9, AB1) | implemented |

## Contract changes

| Date | Change | Breaking (H06) | Plan |
|---|---|---|---|
| 2026-12-21 | New `set-special-default`; `is_special_default` on versions; `special_plan`, `special_test_blockers`, and `special_sample_qty` on lots; `special_default_slug` on the version detail; `lot_code`, `special_test`, and `reversal_blocked` on Goods Issue reads; `special_tests` in the decision item and the stored result; `special_test_position` on defect lines of the read model; `purpose` on `sampling-plans`; the outcome rule reads any test; special-test Goods Issues leave `samples` | no | [plan](../../../plans/2026-12-21-qc-special-test.md) |


## Change 2026-12-22: no destructive test

Status: planned ([plan](../../../plans/2026-12-22-qc-no-destructive-test.md)). This section replaces every part above that names a destructive test, `special_sample_qty`, or
`special_test_blockers`. No endpoint and no permission key is added or removed.

| Endpoint | Change | AC |
|---|---|---|
| `POST /api/app/qc/incoming/:slug/decisions` | A special test has no `destructive`. The strict object refuses the field, also with the value `false`: 422 `VALIDATION_ERROR`, before any upload or write. The check posts no Goods Issue | AC48, AB13 |
| `GET /api/app/qc/incoming/:slug` | The lot loses `special_test_blockers` and `special_sample_qty`. A special test of a decision loses `destructive` and `issue` | AC49, AC51 |
| Goods Issue list and detail of `qc/issue` | Lose `special_test`. `reversal_blocked` loses the value `LOT_DECIDED` and keeps `LOT_SORTED`. `lot_code` stays | AC48, AC57 |
| `POST /api/app/qc/incoming/:slug/full-inspections` | The request loses `reason`, because no screen sends it. The stored reason of an older order stays in the response | AC56 |
| Goods Issue reversal of `qc/issue` | Loses 409 `QC_SPECIAL_SAMPLE_LOT_DECIDED`. Every other guard stays, `QC_LOT_SORTED` included | – |
| Purchasing REJECT follow-up reads | Return the lines and photos of every special test | AC52 |

- Error codes that go away: `QC_SPECIAL_TEST_DESTRUCTIVE_REFUSED`, `QC_SPECIAL_SAMPLE_LOT_DECIDED`. `QC_SPECIAL_SAMPLE_ABOVE_LOT` stays (BR21).
- REJECT rule (BR26): a visual line counts. A special-test line counts on the decision that took the sample. A later decision that
  reuses the sample only refers to the line, so each line counts once.
- "Cek ulang" takes the issue lines of every test out of the next check. No test takes its whole sample out (BR31).
- `canRejectLot`, `lotQualityStatus`, and `statusOf` compare with the accepted quantity again. `applyLotChanges` loses its `special` change, and
  its raw SQL compares `accepted_qty` with the new HOLD and REJECT quantities.
- The internal option `specialTestHold` and the skip of `assertNoFinalDecisionWaits` go away. A `DIRECT` lot issues GOOD only.
- Stored results: the response objects drop unknown fields, so an answer stored with the old fields still replays.
- Order of the checks: the refusal of the old tick is a parse error. It comes before the replay lookup (README → Clarifications).

| Date | Change | Breaking (H06) | Plan |
|---|---|---|---|
| 2026-12-22 | Removes the request and response fields and the two error codes above | yes; accepted, because the feature is not deployed and both apps change in one release | [plan](../../../plans/2026-12-22-qc-no-destructive-test.md) |
