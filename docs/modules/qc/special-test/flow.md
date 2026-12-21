# QC special test (Uji Khusus) — Flows

The outcomes of a quality check do not change (`../final-decision/flow.md`): Cek ulang, Hold, Release, and "Tolak seluruh lot". This
change adds the special tests to a check and one stock posting to the save.

## Check with special tests

```mermaid
sequenceDiagram
    actor U as QC staff
    participant W as apps/web
    participant A as apps/api
    U->>W: tick "Ada uji khusus", fill 1–3 tests, Simpan
    W->>A: POST /qc/incoming/:slug/decisions (multipart, special_tests)
    A->>A: parse; permission per test with a chosen version
    A->>A: transaction: lock the Incoming and the lot (as today); replay lookup by idempotency key
    A->>A: LOCK qc_sampling_standards IN SHARE MODE; compute the visual plan and each special plan; compare the plan keys
    A->>A: photo rules per test; destructive rules (BR12) against hold_qty
    A->>A: store the decision, the visual plan, the special tests, all defect lines and photos
    A->>A: per destructive test: one Goods Issue CONSUMPTION / SAMPLING, number QCG, from HOLD, lot hold_qty − sample_size
    A->>A: recommendation over all tests; BA number on HOLD; logActivity; stored result
    A-->>W: 201 with the decision and its special tests
```

| Step | Lock or guard before the side effect | Status |
|---|---|---|
| Plan computation | `LOCK TABLE qc_sampling_standards IN SHARE MODE` (as today), so a move of either mark waits for the save | planned |
| Destructive Goods Issue | the lot row lock of the decision; the Goods Issue goes through the existing posting helper inside the same transaction. The plan verifies that `assertNoFinalDecisionWaits` cannot fire for a check that the service allows; if it can, the posting of the check's own Goods Issue passes the guard on purpose, with a test. `assertHoldRemains` holds by BR12 | planned |
| Replay | the idempotency key returns the stored result; no second Goods Issue (AB2) | planned |
| Failure | any refusal rolls back the decision, the tests, the photos rows, and the Goods Issue. Uploaded objects of a refused request follow the existing photo cleanup of the decision service | planned |

## Mark "Default Uji Khusus"

| Transition | Who | Guard | Side effects | Status |
|---|---|---|---|---|
| version → marked | `qc:sampling-standard:publish` | version `PUBLISHED`; `expected_version` matches; both rows locked (as `setDefault`) | clears the old mark first, sets the new one; event `SPECIAL_DEFAULT_SET`; activity log | planned |
| marked → `ARCHIVED` | – | refused: 409 `SAMPLING_STANDARD_IS_SPECIAL_DEFAULT` (service) and the published CHECK (database) | – | planned |

## Later decisions and corrections

| Event | Effect on special tests | Status |
|---|---|---|
| Cek ulang, then the next check | the next check takes a new sample: new tests, a new destructive Goods Issue (BR16) | planned |
| Hold, then "Mulai Cek N" with a new plan key | as above | planned |
| Hold, then Release or sorting without a new sample | the decision reuses the first sample (`sample_decision_id`); it reads the stored tests and posts nothing | planned |
| Hold, then "Tolak seluruh lot" | REJECT of the undecided quantity, which no longer holds the destroyed units; the BA of the Hold names them (BR18) | planned |
| Correction of a check | the correction guard skips the Goods Issues with `special_test_id`; they stay `POSTED`, and the lot keeps the lower `hold_qty` (BR19) | planned |
| Reversal of a destructive Goods Issue (existing Goods Issue screen) | `hold_qty` goes back up; the stored test keeps its data, and Riwayat shows the issue as reversed | planned |
| Keputusan Akhir | GOOD = undecided − REJECT, as today; `special_test_sample_qty` is display only (BR17) | planned |

## Jobs and cross-module calls

| Name | Queue | Trigger | Lock / idempotency key | Retry | Status |
|---|---|---|---|---|---|
| none | – | – | – | – | – |

The Goods Issue posting is a call inside `qc` (`qc/internal/goods-issue.shared.ts`), not a cross-module call. No `purchase` or
`inventory` table changes; the stock of Gudang QC moves through the existing Goods Issue path.
