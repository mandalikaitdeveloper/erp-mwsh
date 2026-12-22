# QC full inspection — Flows

## Status lifecycle

The names are derived states, not stored values. The diagram shows the quality check. The quantity check differs in three points: its
"Cek ulang" has no reason and no Re (A2), its result is the full count, and a correction can carry its replacement.

```mermaid
stateDiagram-v2
    [*] --> Checking
    Checking --> Checking: Cek ulang with a reason, below Re
    Checking --> Waiting: Sortir 100% or Hitung 100% (BA)
    Checking --> Held: Hold (BA)
    Checking --> Done: Release
    Held --> Waiting: move by Kepala QC
    Held --> Checking: Cek lagi
    Held --> Done: Release by Kepala QC
    Waiting --> Done: result by QC staff
    Waiting --> Done: Release with a reason by Kepala QC
    Done --> Waiting: correction of the result
    Done --> [*]: Keputusan Akhir
```

After a correction, the state comes from the newest check that is not corrected, read after every write of the transaction:

| Newest check that is left | State |
|---|---|
| none, or a Cek ulang | Checking |
| a HOLD without an order | Held |
| a HOLD with an order | Waiting |
| a Release or a result, a replacement included | Done |

The order of a corrected HOLD stays as history. A correction that would lead to Held or Waiting of the quality check with nothing undecided is
refused, and nothing changes (A6). The count is corrected first.

| Transition | Who | Guard | Side effects | Status |
|---|---|---|---|---|
| Checking → Waiting | key of the check | an issue; BR3, BR4, BR14 | HOLD row, BA number, order row, audit event, activity log. A destructive test posts its Goods Issue once, as today | planned |
| Held → Waiting | `qc:incoming:release` | open HOLD without an order; BR4, BR14 | order row, audit event, activity log, lot version + 1, Incoming version + 1. No BA and no Goods Issue | planned |
| Waiting → Done, sort result | `qc:incoming:decide` | count finished; `checked_qty` is the rest | RELEASED row with the sort lines. No stock movement | planned |
| Waiting → Done, full count | `qc:incoming:count` + receive | all boxes opened; not 0 while a quality HOLD is open (A6) | the RELEASED count of today: quantity, stock, coverage, and the Purchasing notice | planned |
| Waiting → Done, no result | `qc:incoming:release`; count: + receive | typed reason | as today | planned |
| Waiting → Checking, new sample | nobody | refused with 400 (BR10) | – | planned |
| Correction of a HOLD | quality: `qc:incoming:correct`; count: `qc:incoming:count` + receive, and + `qc:incoming:release` while its full count waits (BR18) | the newest check goes first | the state of the table above; a count can carry its replacement | planned |
| Correction of a result, reversal alone | as above | no final decision; for a count also no active sort result (A1) | the order counts again; no write to it | planned |
| Correction of a full count with a replacement | `qc:incoming:count` + receive | the replacement is a full count for every role; A1 | reversal and new full count in one transaction. A refused replacement rolls both back | planned |

The carried issue of BR19 follows the same table: it is read again from the checks that are left after a correction
([data.md](data.md#issues-of-a-cek-ulang-br19)).

A quality HOLD also ends with "Tolak seluruh lot" by Kepala QC, as today.

## Main flow

The quantity check of the lot is finished with 1.000 before the first step.

```mermaid
sequenceDiagram
    actor S as QC staff
    actor K as Kepala QC
    participant A as apps/api
    S->>A: POST decisions, HOLD and full_inspection
    A->>A: lock PO, Incoming, lot, then store HOLD, BA number, order
    A-->>S: 1.000 held, BA
    S->>A: POST decisions, RELEASED and checked_qty 991, issue 91
    A->>A: same locks, rest is 1.000 minus 9, store the result
    A-->>S: Menunggu keputusan rilis
    K->>A: POST final-decisions
    A-->>K: GOOD 900, REJECT 100
```

## Locks

Checks, results, moves, and corrections lock PO, Incoming, lot. A Goods Issue reversal or return locks Incoming, lots, issue, without the PO. Both
meet at the Incoming row. The rules read the locked rows (D14). An identical retry returns the first result before any version check.

| Race | Result |
|---|---|
| Two results at once | the second gets 409 `STALE_VERSION` |
| A move and a "Cek lagi" at once | the second gets 409 `STALE_VERSION`, because both raise the lot and Incoming versions |
| A sort result and a count correction at once | the second gets 409 `STALE_VERSION` |
| A sort result and a Goods Issue reversal | sort first: the reversal gets 409 `QC_LOT_SORTED`, because it sends only the issue version. Reversal first: the sort gets 409 `STALE_VERSION` |
| A sort result and a loan return | the second gets 409 `STALE_VERSION`. A new return with the present lot version gets 409 `QC_LOT_SORTED` |

## Jobs and cross-module calls

No job. The full count uses the present Purchasing notice of a count difference.
