# QC special test (Uji Khusus) — API

After the contract lock, the source of truth is `@erp/shared` (`packages/shared/src/qc/incoming/`,
`packages/shared/src/qc/sampling-standard/`) and the route files in `apps/api/src/modules/application/qc/`. This file lists the
endpoints, permissions, and error cases. It does not copy Zod fields. Errors and envelopes: as
[lot-inspection api](../lot-inspection/api.md). Every change is additive (H06).

| Method | Path | Purpose | Permission | Success | Errors | Status |
|---|---|---|---|---|---|---|
| POST | `/api/app/qc/sampling-standard/:slug/set-special-default` | Move the mark "Default Uji Khusus" to this `PUBLISHED` version. Body: `expected_version`, `idempotency_key`, as `set-default` | `qc:sampling-standard:publish` | 200; replay 200 | 401, 403, 404, 409, 422 | planned |
| GET | `/api/app/qc/sampling-standard`, `/:slug` (existing) | Each version adds `is_special_default` | `qc:sampling-standard:read` | 200 | as today | planned |
| POST | `/api/app/qc/sampling-standard/:slug/archive` (existing) | Also refused on the marked version | `qc:sampling-standard:publish` | 200 | adds 409 `SAMPLING_STANDARD_IS_SPECIAL_DEFAULT` | planned |
| GET | `/api/app/qc/incoming/:slug` (existing) | Each decidable lot with a plan adds `special_plan` (the plan of the Default Uji Khusus with its `plan_key`, or null). Each decision adds `special_tests[]` and each Goods Issue line of a destructive test (below) | `qc:incoming:read` + PO category grant | 200 | as today | planned |
| GET | `/api/app/qc/incoming/:slug/sampling-plans?standard&purpose` (existing) | New optional `purpose`: `VISUAL` (default, as today) or `SPECIAL`. `SPECIAL` builds the plan key with the special mark (Plan key) | `qc:incoming:sampling-choose` + `qc:incoming:read` + PO category grant | 200 | as today | planned |
| POST | `/api/app/qc/incoming/:slug/decisions` (existing) | The item adds optional `special_tests[]` (Special test item). A destructive test posts its Goods Issue in the same transaction | `qc:incoming:decide` + PO category grant; a test with `sampling_standard_slug` also `qc:incoming:sampling-choose` | 201; replay 200 | as today, plus the codes below | planned |
| GET | `/api/app/qc/incoming/:slug/decisions/:decisionSlug/defect-photos` (existing) | Also returns the photos of the special tests; each link names its test position (`special_test_position`, null for the visual test) | `qc:incoming:read` + PO category grant | 200 | as today | planned |
| POST | `/api/app/qc/incoming/:slug/final-decisions` (existing) | No request change. The read model of Keputusan Akhir counts the destroyed units apart (BR17) | as today | as today | as today | planned |

## Special test item

`special_tests` is absent or an array of 1–3 objects (BR2). Absent means no special test. The object is strict.

| Field | Rule |
|---|---|
| `name` | 1–100 characters after trim, no NUL character; unique in the array, case and outer spaces ignored (BR3). Duplicate → 422 `VALIDATION_ERROR` at `decision_items.0.special_tests.<i>.name` |
| `destructive` | boolean (BR11) |
| `sampling_plan_key` | Required. The key of the special plan that the dialog showed (`special_plan.plan_key`, or the key from `sampling-plans?purpose=SPECIAL`). A different current key → 409 `SAMPLING_PLAN_CHANGED` (BR5) |
| `sampling_standard_slug` | Absent: the Default Uji Khusus. Present: a `PUBLISHED` version; needs `qc:incoming:sampling-choose` (else 403 `FORBIDDEN`, AB3) |
| `sampling_reason` | Required with `sampling_standard_slug` (1–500 characters, not only spaces, no NUL), refused without it (422) |
| `total_issue_qty` | Whole number, 0 ≤ value ≤ n unit of the plan (BR4) |
| `defects` | 0–50 lines in the shape of the visual `defects` (quantity, reason, photos). Their sum equals `total_issue_qty`; with `total_issue_qty` above 0 at least one line |

The item never carries a destroyed quantity: the strict object refuses it with 422 `VALIDATION_ERROR` (AB1). The server takes the
quantity from the stored plan of the test (`sample_size`).

When the item may carry `special_tests`:

- Only an item that takes a new sample: the first check, a check after Cek ulang, or a check after a Hold that names its new
  `sampling_plan_key` (BR16). A follow-up without a new sample, `REJECT_LOT`, and a lot without a plan answer 422
  `QC_SPECIAL_TEST_NOT_ALLOWED` at `decision_items.0.special_tests`.
- A test without `sampling_standard_slug` while no version holds the mark answers 422 `QC_SPECIAL_DEFAULT_MISSING` at
  `decision_items.0.special_tests.<i>` (BR7).

Photo rules, run by the shared rule function after the replay lookup under the lot lock (as today):

- At most 5 photos in the visual lines, and at most 5 in the lines of each special test (BR10). Above it: 422
  `QC_DEFECT_PHOTO_LIMIT` at `decision_items.0.defects` or at `decision_items.0.special_tests.<i>.defects`.
- A `HOLD` line without a photo, in any test: 422 `QC_HOLD_PHOTO_REQUIRED` at the path of that line.
- `file_position` counts over all files of the request. The parse limit stays 30 files: 5 + 3 × 5 = 20 fits.

Destructive rules, checked under the lot lock after the plans are computed (BR12):

- A destructive test with a full-inspection plan (`full_inspection_reason` not null) answers 422 `QC_SPECIAL_TEST_DESTRUCTIVE_REFUSED`
  at `decision_items.0.special_tests.<i>.destructive`.
- The sum of `sample_size` of the destructive tests must stay below the undecided quantity of the lot. Otherwise: the same code at
  `decision_items.0.special_tests`.

## Recommendation

The decision keeps one `recommendation`: `HOLD` when the visual Jumlah cacat or the Jumlah cacat of any special test is above its Ac
(BR9). `defect_qty` stays the visual Jumlah cacat. Each special test stores its own `defect_qty` and `recommendation`. The deviation
reason rules read the decision `recommendation`.

## Plan key

A special plan key uses the tuple of the visual key with the version part `[slug, version_number, name, is_special_default]` and the
literal `"SPECIAL"` as its first element. A move of the mark changes the key of every lot on the old marked version (AC10). The visual
key does not change (H06).

## Stored result and read model

- `special_tests[]` per decision: `position`, `name`, `destructive`, the plan (version `slug`, `name`, `level`, `sample_size`, `ac`,
  `full_inspection_reason`, `was_default`, `chosen_reason`), `defect_qty`, `recommendation`, `defects[]` with photos, and, for a
  destructive test, `issue` (`slug`, `issue_number`, `qty`, `status`).
- Every new response field is optional in the response schema, so a stored result from before this change still parses at its replay
  (`incoming.service.ts` parses the stored result).
- A later decision that reuses the first sample (`sample_decision_id`) reads the special tests of that first decision.
- The final decision read adds `special_test_sample_qty` per lot: the sum of the destructive Goods Issues of the active checks of the
  lot that are not reversed.

## Request hash and log

The request hash (S11) adds `special_tests` only when the item has it, so an old retry keeps its hash. The decision route keeps
`OMIT_BODY` (free-text names and reasons are not logged).

## Error cases

| Status | `code` | When | Status |
|---|---|---|---|
| 409 | `SAMPLING_STANDARD_IS_SPECIAL_DEFAULT` | Archive of the version with the mark "Default Uji Khusus" (BR6, AC13) | planned |
| 409 | `SAMPLING_STANDARD_NOT_PUBLISHED` | Existing, plus: `set-special-default` on a version that is not `PUBLISHED` (AC14) | planned |
| 409 | `SAMPLING_PLAN_CHANGED` | Existing, plus: the special plan key differs from the current special plan (BR5, AC10) | planned |
| 403 | `FORBIDDEN` | Existing, plus: a special test with `sampling_standard_slug` from a user without `qc:incoming:sampling-choose` (AC16) | planned |
| 422 | `QC_SPECIAL_TEST_NOT_ALLOWED` | `special_tests` on an item without a new sample, on `REJECT_LOT`, or on a lot without a plan (BR8, BR16, AC18) | planned |
| 422 | `QC_SPECIAL_DEFAULT_MISSING` | A special test without `sampling_standard_slug` while no version holds the mark (BR7) | planned |
| 422 | `QC_SPECIAL_TEST_DESTRUCTIVE_REFUSED` | A destructive test on a full-inspection plan, or destructive units that leave no undecided unit (BR12, AC28, AC29) | planned |
| 422 | `QC_DEFECT_PHOTO_LIMIT` | Changed: more than 5 photos in the visual test or in one special test (BR10, AC23) | planned |
| 422 | `QC_HOLD_PHOTO_REQUIRED` | Existing, plus: a `HOLD` line of a special test without a photo (AC24) | planned |
| 422 | `VALIDATION_ERROR` | More than 3 tests, an empty array, an empty or duplicate name, a reason without a slug, `total_issue_qty` above n unit, a line sum that differs, an unknown field (AC4, AC5, AC6, AC7, AC9, AB1) | planned |

## Contract changes

| Date | Change | Breaking (H06) | Plan |
|---|---|---|---|
| 2026-12-21 | New `set-special-default`; `is_special_default` on versions; `special_plan` on lots; `special_tests` in the decision item and the stored result; `purpose` on `sampling-plans`; `special_test_position` on photo links; `special_test_sample_qty` on the final decision read | no | not written yet |
