# QC special test (Uji Khusus) — API

After the contract lock, the source of truth is `@erp/shared` (`packages/shared/src/qc/incoming/`,
`packages/shared/src/qc/sampling-standard/`) and the route files in `apps/api/src/modules/application/qc/`. This file lists the
endpoints, permissions, and error cases. It does not copy Zod fields. Errors and envelopes: as
[lot-inspection api](../lot-inspection/api.md). New response fields are optional in the response schemas (H06). The change of 2026-12-22 removes
fields; see Contract changes.

| Method | Path | Purpose | Permission | Success | Errors | Status |
|---|---|---|---|---|---|---|
| POST | `/api/app/qc/sampling-standard/:slug/set-special-default` | Move the mark "Default Uji Khusus" to this `PUBLISHED` version. Body: `expected_version`, `idempotency_key`, as `set-default`. Consumer: the version page | `qc:sampling-standard:publish` | 200; replay 200 | 401, 403, 404, 409, 422 | implemented |
| GET | `/api/app/qc/sampling-standard`, `/:slug` (existing) | Each version adds `is_special_default`; the detail adds `special_default_slug` (the marked version or null), read in the same snapshot. Consumer: the list and the version page, the combobox of a special test | `qc:sampling-standard:read` | 200 | as today | implemented |
| POST | `/api/app/qc/sampling-standard/:slug/archive` (existing) | Also refused on the marked version | `qc:sampling-standard:publish` | 200 | adds 409 `SAMPLING_STANDARD_IS_SPECIAL_DEFAULT` | implemented |
| GET | `/api/app/qc/incoming/:slug` (existing) | Each decidable lot with a plan adds `special_plan` (the plan of the Default Uji Khusus with its `plan_key`, or null). Each decision adds `special_tests[]`; each defect line adds `special_test_position` (null for the visual test). Consumer: Cek Kualitas, Riwayat, the BA, Laporan Kualitas | `qc:incoming:read` + PO category grant | 200 | as today | implemented |
| GET | `/api/app/qc/incoming/:slug/sampling-plans?standard&purpose` (existing) | New optional `purpose`: `VISUAL` (default, as today) or `SPECIAL`. `SPECIAL` builds the special plan key. Consumer: "Ubah Standar" of a special test card | `qc:incoming:sampling-choose` + `qc:incoming:read` + PO category grant. The screen also needs `qc:sampling-standard:read` for the version list of "Ubah Standar" | 200 | as today | implemented |
| POST | `/api/app/qc/incoming/:slug/decisions` (existing) | The item adds optional `special_tests[]` (Special test item). The check posts no Goods Issue (BR27). The outcome rule opens with an issue in any test (BR24) | `qc:incoming:decide` (route) + PO category grant; a test with `sampling_standard_slug` also `qc:incoming:sampling-choose`; a Release that follows a HOLD without a new sample also `qc:incoming:release` (service) | 201; replay 200 | as today, plus the codes below | implemented |
| GET | `/api/app/qc/incoming/:slug/decisions/:decisionSlug/defect-photos` (existing) | Also returns the photos of the special tests. The link object keeps its shape; the client maps a photo slug to its line and test through the decision detail | `qc:incoming:read` + PO category grant | 200 | as today | implemented |
| POST | `/api/app/qc/incoming/:slug/decisions` with `REJECT_LOT` (existing) | Rejects the whole accepted quantity; the lot becomes REJECT. A special test changes nothing here (BR27). Not the same route as Keputusan Akhir (`final-decisions`) | `qc:incoming:decide` (route) + `qc:incoming:release` (service) + PO category grant | 201 | as today | implemented |
| POST | existing Goods Issue reversal of `qc/issue` | A special test adds no guard. The guards of `qc/issue` stay, 409 `QC_LOT_SORTED` included ([full-inspection](../full-inspection/api.md)). Consumer: Goods Issue detail | `qc:issue:reverse` | as today | as today | implemented |
| GET | existing Goods Issue list and detail of `qc/issue` | The list rows have `lot_code`; the detail has `reversal_blocked` (`LOT_SORTED` or null). No per-row read. Consumer: the Goods Issue list and detail | as today | 200 | as today | implemented |
| GET | existing Purchasing REJECT follow-up reads (`purchase`) | Return the lines and photos that make up REJECT, the lines of every special test included (BR26). Consumer: the follow-up screen | as today | 200 | as today | implemented |
| POST | `/api/app/qc/incoming/:slug/full-inspections` (existing) | A move takes no `reason`: the strict request refuses it with 422 (BR31). The stored reason of an older order stays in the response | `qc:incoming:release` + PO category grant | as [full-inspection](../full-inspection/api.md) | as there | implemented |

Changed by qc/category-scope (2026-12-22): the QC check reads `qc:category:<category>:read`.

No endpoint changes for Keputusan Akhir (`POST /qc/incoming/:slug/final-decisions`): units that a test destroyed are a
normal sample line there (BR28).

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

The item never carries a sample quantity or the old tick `destructive`. The strict object refuses an unknown field, also `destructive: false`,
with 422 `VALIDATION_ERROR` at `decision_items.0.special_tests.<i>`, before any upload or write (AB1, AB13). The refusal is a parse error, so
it comes before the replay lookup (README → Clarifications).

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

Sample rule, checked under the lot lock after the plans are computed (BR21):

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

## REJECT, the lot status, and the sorting base (BR26, BR14)

- A visual line counts. A special-test line counts on the decision that took the sample. A later decision that reuses the sample only refers to
  the line, so each line counts once (`rejectDefects`, `decision-calculation.ts`). The read model gives each line its `special_test_position`,
  so the client and the server compute the same numbers.
- "Cek ulang" takes the issue lines of every test out of the next check. No test takes its whole sample out (BR31).
- `canRejectLot`, `lotQualityStatus`, and `statusOf` compare with the accepted quantity.

## Plan key

A special plan key hashes the whole tuple of the visual key (`sampling-plan.calc.utils.ts:61-75`: lot quantity, provisional flag,
cell, n, Ac, Re, full-inspection reason, and the version part), with two changes: the literal `"SPECIAL"` comes first, and the version
part ends with `is_special_default` instead of `is_default`. A move of the mark changes the key of every lot on the old marked version (AC10). The visual
key does not change (H06).

## Stored result and read model

- `special_tests[]` per decision: the source is `ResponseQCDecisionSpecialTestSchema` in `packages/shared/src/qc/incoming/incoming.schema.ts`.
  Each test holds its position, name, stored plan (`sampling_plan`, with `full_inspection` and `was_default`), defect quantity, and
  recommendation.
- `samples` keeps the samples of Keputusan Akhir.
- The response objects drop unknown fields. An answer stored with the old fields (`destructive`, `issue`, `special_sample_qty`,
  `special_test_blockers`) parses at its replay, and the fields do not show (AB14).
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
| 403 | `FORBIDDEN` | Existing, plus: a special test with `sampling_standard_slug` from a user without `qc:incoming:sampling-choose` (AC16). A missing PO category grant stays 403 (AB4) | implemented |
| 422 | `QC_SPECIAL_TEST_NOT_ALLOWED` | `special_tests` on an item without a new sample, on `REJECT_LOT`, or on a lot without a plan (BR8, BR16, AC18) | implemented |
| 422 | `QC_SPECIAL_DEFAULT_MISSING` | A special test without `sampling_standard_slug` while no version holds the mark (BR7) | implemented |
| 422 | `QC_SPECIAL_SAMPLE_ABOVE_LOT` | The n unit of all tests are above the undecided quantity (BR21, AC29) | implemented |
| 422 | `QC_DEFECT_PHOTO_LIMIT` | Changed: more than 5 photos in the visual test or in one special test, before any upload (BR10, AC23) | implemented |
| 422 | `QC_HOLD_PHOTO_REQUIRED` | Existing, plus: a `HOLD` line of a special test without a photo (AC24) | implemented |
| 422 | `VALIDATION_ERROR` | More than 3 tests, an empty array, an empty or duplicate name, a reason without a slug, a missing `total_issue_qty`, a value above n unit, a line that is not a whole number above 0, a line sum that differs, an unknown field, the old `destructive` included (AC4, AC5, AC6, AC7, AC8, AC9, AC58, AB1, AB13) | implemented |

Changed by qc/category-scope (2026-12-22): the QC check reads `qc:category:<category>:read`.

## Contract changes

| Date | Change | Breaking (H06) | Plan |
|---|---|---|---|
| 2026-12-21 | New `set-special-default`; `is_special_default` on versions; `special_plan`, `special_test_blockers`, and `special_sample_qty` on lots; `special_default_slug` on the version detail; `lot_code`, `special_test`, and `reversal_blocked` on Goods Issue reads; `special_tests` in the decision item and the stored result; `special_test_position` on defect lines of the read model; `purpose` on `sampling-plans`; the outcome rule reads any test; special-test Goods Issues leave `samples` | no | [plan](../../../plans/2026-12-21-qc-special-test.md) |
| 2026-12-22 | Removes `destructive` from the special test item and the stored result; `issue` of a stored test; `special_test_blockers` and `special_sample_qty` of a lot; `special_test` and the value `LOT_DECIDED` of `reversal_blocked` on Goods Issue reads; the request `reason` of a move to a full inspection; the error codes `QC_SPECIAL_TEST_DESTRUCTIVE_REFUSED` and `QC_SPECIAL_SAMPLE_LOT_DECIDED`. REJECT and the follow-up count the lines of every special test | yes; accepted, because the feature is not deployed and both apps change in one release | [plan](../../../plans/2026-12-22-qc-no-destructive-test.md) |
