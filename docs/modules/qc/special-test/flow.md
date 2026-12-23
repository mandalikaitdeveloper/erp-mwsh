# QC special test (Uji Khusus) — Flows

The outcomes of a quality check do not change (`../final-decision/flow.md`): Cek ulang, Hold, Release, and "Tolak seluruh lot". The
module adds the special tests to a check. A check moves no stock, for every outcome (BR27).

## Check with special tests

```mermaid
sequenceDiagram
    actor U as QC staff
    participant W as apps/web
    participant A as apps/api
    U->>W: tick Ada uji khusus, fill 1 to 3 tests, Simpan
    W->>A: POST /qc/incoming/:slug/decisions (multipart with special_tests)
    A->>A: parse the payload (the old tick is refused), check the permissions and the PO category, hash the request
    A->>A: look up the replay key and answer a stored result at once
    A->>A: count the photo references per line, per test, and per request
    A->>A: within the limits upload, above a limit skip the upload and refuse after the second replay lookup
    A->>A: open the transaction, lock the PO and the Incoming, look up the replay key again, lock the lot
    A->>A: check the photo rules (the HOLD photo rule included) after the second replay lookup
    A->>A: lock qc_sampling_standards in share mode, compute every plan, compare every plan key
    A->>A: check BR21 for a check that takes a new sample
    A->>A: compute the recommendation, the deviation reason, the held quantity, and the BA number
    A->>A: insert the decision with its visual plan and its audit row (INCOMING_DECIDED), then the special tests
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
| Values before the insert | the recommendation over all tests, the deviation reason, `held_qty` (the whole undecided quantity), and the BA number of a HOLD are computed before the insert, because the `qc_decisions` CHECKs need them at insert (migration `20261217090100_qc_check_outcome:37-38`) | implemented |
| Defect lines | one position sequence per decision: visual lines first, then test 1, 2, 3; one batch write (`@@unique([decision_id, position])`) | implemented |
| Replay | the idempotency key returns the stored result; no second decision (AB14). The same key with another body answers `IDEMPOTENCY_CONFLICT` | implemented |
| Failure | any refusal rolls back the decision, the tests, the line and photo rows, the BA number, the audit row, and the lot quantities | implemented |

## Mark "Default Uji Khusus"

| Transition | Who | Guard | Side effects | Status |
|---|---|---|---|---|
| no mark → marked | `qc:sampling-standard:publish` (the page asks a confirmation) | version `PUBLISHED`; `expected_version` matches; the row locked (as `setDefault`) | sets the mark; event `SPECIAL_DEFAULT_SET`; activity log | implemented |
| marked version A → version B | same, without confirmation | both rows locked; B `PUBLISHED` | clears A first, then sets B; event `SPECIAL_DEFAULT_SET`; activity log | implemented |
| marked → `ARCHIVED` | – | refused: 409 `SAMPLING_STANDARD_IS_SPECIAL_DEFAULT` (service; `SAMPLING_STANDARD_IS_DEFAULT` first when the version also has the visual mark) and the published-frozen trigger (database) | – | implemented |

## Later decisions, corrections, and reversals

| Event | Effect on special tests | Status |
|---|---|---|
| Cek ulang, then the next check | the next check takes a new sample: the form starts without special tests; new tests take new units (BR16) | implemented |
| Hold, then "Mulai Cek N" with a new plan key | as above | implemented |
| Hold, then Release or sorting without a new sample | the decision reuses the first sample (`sample_decision_id`); it reads the stored tests, and the lines of the first check count once | implemented |
| Hold, then "Tolak seluruh lot" | REJECT is the whole accepted quantity, and the lot becomes REJECT | implemented |
| Keputusan Akhir | GOOD = undecided − REJECT − its own samples. REJECT holds the lines of every test (BR26). Units that a test destroyed are a sample here (BR28) | implemented |
| "Sortir 100%" from a check or a move | No Goods Issue and no extra reason. The rest to sort is the undecided quantity minus the issue lines of every test (BR31) | implemented |
| Correction of a check | the guard counts every Goods Issue of the decision that is not reversed, without an exception | implemented |
| Reversal of a Goods Issue | the guards of `qc/issue`, `QC_LOT_SORTED` included. A special test adds no guard | implemented |

## Jobs and cross-module calls

| Name | Queue | Trigger | Lock / idempotency key | Retry | Status |
|---|---|---|---|---|---|
| none | – | – | – | – | – |

The Purchasing REJECT follow-up (`purchase/internal/reject-followup.shared.ts`) reads the lines of a decision across modules. It shows the lines
of every special test that make up REJECT (BR26). It reads only; it calls no `qc` service.
