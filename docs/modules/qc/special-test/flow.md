# QC special test (Uji Khusus) — Flows

The outcomes of a quality check do not change (`../final-decision/flow.md`): Cek ulang, Hold, Release, and "Tolak seluruh lot". This
change adds the special tests to a check and one stock posting to the save.

## Check with special tests

```mermaid
sequenceDiagram
    actor U as QC staff
    participant W as apps/web
    participant A as apps/api
    U->>W: tick Ada uji khusus, fill 1 to 3 tests, Simpan
    W->>A: POST /qc/incoming/:slug/decisions (multipart with special_tests)
    A->>A: parse the payload, check the permissions and the PO category, hash the request
    A->>A: look up the replay key and answer a stored result at once
    A->>A: count the photo references per line, per test, and per request
    A->>A: within the limits upload, above a limit skip the upload and refuse after the second replay lookup
    A->>A: open the transaction, lock the PO and the Incoming, look up the replay key again, lock the lot
    A->>A: check the photo rules (the HOLD photo rule included) after the second replay lookup
    A->>A: lock qc_sampling_standards in share mode, compute every plan, compare every plan key
    A->>A: check BR12, then BR21 for a check that takes a new sample
    A->>A: compute the recommendation, the deviation reason, the held quantity, and the BA number
    A->>A: insert the decision with its visual plan and its audit row (INCOMING_DECIDED), then the special tests
    A->>A: post the destructive Goods Issues in one batch and add special_sample_qty to the lot
    A->>A: insert all lines and photos in one batch, refresh the Incoming status
    A->>A: store the result, add it to the audit row, then commit
    A->>A: after the commit write the activity log (skipped on a replay)
    A-->>W: 201 with the decision and its special tests (replay 200)
```

| Step | Lock or guard before the side effect | Status |
|---|---|---|
| Replay first | the replay lookup runs before the new photo limits, so a request saved before this change still replays (S11) | implemented |
| Photo count | runs on the parsed payload after the first replay lookup and before any upload (S19, AB5). Above a limit nothing is uploaded, and the refusal comes only after the second replay lookup under the PO and Incoming locks, so a first request that commits while its resend waits still replays. Failed later steps remove the uploaded objects through the existing cleanup of the decision service | implemented |
| Plan computation | `LOCK TABLE qc_sampling_standards IN SHARE MODE` (as today), so a move of either mark waits for the save | implemented |
| Values before the insert | the recommendation over all tests, the deviation reason, `held_qty` (the undecided quantity after the destroyed units of this check), and the BA number of a HOLD are computed before the insert, because the `qc_decisions` CHECKs need them at insert (migration `20261217090100_qc_check_outcome:37-38`) | implemented |
| Defect lines | one position sequence per decision: visual lines first, then test 1, 2, 3; one batch write (`@@unique([decision_id, position])`) | implemented |
| Destructive Goods Issue | the lot row lock of the decision. `postGoodsIssueBatch` inside the same transaction, one `nextQcNumbers` allocation, the parent idempotency key. The internal call passes a flag that skips `assertNoFinalDecisionWaits` for the Goods Issues of this check only, because the newest decision is the check itself, and the option `specialTestHold` that allows source HOLD for a `DIRECT` lot in Gudang QC. Manual Goods Issues keep every guard. `assertHoldRemains` holds by BR21 | implemented |
| Match check | the deferred constraint trigger checks each destructive test against its Goods Issue at commit | implemented |
| Replay | the idempotency key returns the stored result; no second Goods Issue (AB2). The same key with another body answers `IDEMPOTENCY_CONFLICT` | implemented |
| Failure | any refusal rolls back the decision, the tests, the line and photo rows, the Goods Issues, and the lot quantities | implemented |

## Mark "Default Uji Khusus"

| Transition | Who | Guard | Side effects | Status |
|---|---|---|---|---|
| no mark → marked | `qc:sampling-standard:publish` (the page asks a confirmation) | version `PUBLISHED`; `expected_version` matches; the row locked (as `setDefault`) | sets the mark; event `SPECIAL_DEFAULT_SET`; activity log | implemented |
| marked version A → version B | same, without confirmation | both rows locked; B `PUBLISHED` | clears A first, then sets B; event `SPECIAL_DEFAULT_SET`; activity log | implemented |
| marked → `ARCHIVED` | – | refused: 409 `SAMPLING_STANDARD_IS_SPECIAL_DEFAULT` (service; `SAMPLING_STANDARD_IS_DEFAULT` first when the version also has the visual mark) and the published-frozen trigger (database) | – | implemented |

## Later decisions, corrections, and reversals

| Event | Effect on special tests | Status |
|---|---|---|
| Cek ulang, then the next check | the next check takes a new sample: the form starts without special tests; new tests post new Goods Issues (BR16) | implemented |
| Hold, then "Mulai Cek N" with a new plan key | as above | implemented |
| Hold, then Release or sorting without a new sample | the decision reuses the first sample (`sample_decision_id`); it reads the stored tests and posts nothing | implemented |
| Hold, then "Tolak seluruh lot" | REJECT of the whole undecided rest; the shared rules compare with `accepted_qty − special_sample_qty`; the lot becomes REJECT, with `reject_qty + special_sample_qty = accepted_qty`; the BA of the Hold names the destroyed units (BR22) | implemented |
| Keputusan Akhir | GOOD = undecided − REJECT − its own samples, as today; no line for the destroyed units (BR17) | implemented |
| Correction of a check | the correction guard skips the Goods Issues with `special_test_id`; they stay `POSTED`, and the lot keeps the lower `hold_qty` (BR19) | implemented |
| Reversal of a destructive Goods Issue while the lot is undecided | `hold_qty` goes back up and `special_sample_qty` goes down in the same transaction, under the lot lock; the stored test keeps its data, and Riwayat shows the issue as reversed | implemented |
| Reversal after the final decision or "Tolak seluruh lot" | refused: 409 `QC_SPECIAL_SAMPLE_LOT_DECIDED` (BR23); the batch, `Penyerahan`, and the other downstream documents stay valid | implemented |

## Jobs and cross-module calls

| Name | Queue | Trigger | Lock / idempotency key | Retry | Status |
|---|---|---|---|---|---|
| none | – | – | – | – | – |

The Goods Issue posting is a call inside `qc` (`qc/internal/goods-issue.shared.ts`). The Purchasing REJECT follow-up
(`purchase/internal/reject-followup.shared.ts`) reads the lines of a decision across modules; it filters them by test (BR13). It reads
only; it calls no `qc` service.


## Change 2026-12-22: no destructive test

Status: planned ([plan](../../../plans/2026-12-22-qc-no-destructive-test.md)). This section replaces every part above that names a destructive test or its Goods Issue.

```mermaid
sequenceDiagram
    actor U as QC staff
    participant W as apps/web
    participant A as apps/api
    U->>W: fill Uji Visual and 1 to 3 special tests, Simpan
    W->>A: POST /qc/incoming/:slug/decisions
    A->>A: parse (the old tick is refused), permissions, hash, replay lookup, photo count, upload
    A->>A: lock the PO, the Incoming, and the lot, with the second replay lookup
    A->>A: compute every plan, check BR21, compute the recommendation
    A->>A: insert the decision, the special tests, the lines, and the photos
    A-->>W: 201, and no stock moved
```

| Event | Effect | Status |
|---|---|---|
| Save of a check, every outcome | No Goods Issue. The undecided quantity stays. A HOLD keeps the whole undecided quantity as `held_qty` | planned |
| Hold, then Release or sorting without a new sample | The decision reuses the sample. The lines of the first check count once | planned |
| Hold, then "Tolak seluruh lot" | REJECT is the whole accepted quantity | planned |
| Keputusan Akhir | GOOD = undecided − REJECT − samples. REJECT holds the lines of every test. Destroyed units are a sample here (BR28) | planned |
| "Sortir 100%" from a check or a move | No Goods Issue and no extra reason. The rest to sort is the undecided quantity minus the issue lines of every test (BR31) | planned |
| Correction of a check | Follows the existing guard for every Goods Issue of the decision, without an exception | planned |
| Reversal of a Goods Issue | Follows the existing guards, without the special-test guard | planned |

The locks, the replay lookups, and the cleanup of uploaded photos stay as in "Check with special tests". The steps for BR12, the Goods
Issue, and the match check go away.
