# QC form templates — Flows

No status, stock, or PO coverage changes. The texts belong to a Hold and never change its check.

## State of the texts of one Hold

```mermaid
stateDiagram-v2
    [*] --> open: Hold saved, no texts
    open --> open: change the texts
    open --> locked: signed BA file uploaded
    locked --> open: last active signed BA file deleted while the Hold is open
    open --> closed: Hold or receipt corrected
    locked --> closed: Hold or receipt corrected
    closed --> [*]
```

| State | Condition | Change of the texts | Status |
|---|---|---|---|
| open | no active signed BA file. The Hold itself can be open or ended (BR7) | allowed | planned |
| locked | an active signed BA file (BR6). While the Hold is ended, its files cannot be deleted, so the lock stays. A correction of the later check opens the Hold again, and then a file can be deleted | 409 `QC_HOLD_ACTION_LOCKED` | planned |
| closed | the Hold or the receipt of its lot was corrected (BR8) | 400 `QC_STATE_INVALID` | planned |

## Change the texts

```mermaid
sequenceDiagram
    actor U as QC staff or Kepala QC
    participant W as apps/web
    participant A as apps/api
    U->>W: Isi Berita Acara, Simpan
    W->>A: PATCH hold-action with the lot version and the key
    A->>A: check the permission, look up the replay key
    alt the key has a stored result
        A->>A: check the PO category again
        A-->>W: 200 with the first result, replayed
    else first request
        A->>A: lock the Incoming, then the lot, look up the replay key again (a match answers as above)
        A->>A: check the PO category, the correction, the signed file, the version, then a real change
        A->>A: insert the next revision, raise the lot version, write the audit event with the result, commit
        A->>A: write the activity log without the texts
        A-->>W: 200 with the Incoming
    end
```

| Step | Lock or guard before the side effect | Status |
|---|---|---|
| Lock order | Incoming, then the lot, as the signed BA upload does. Both writes wait for each other, so a text never changes after the file is active (AB2) | planned |
| Lot version | the change raises `qc_lots.version`, as the upload does. "Unggah BA" sends the version from the moment it opened, on both pages that have it, so an upload over changed texts gets `STALE_VERSION` (AB7) | planned |
| Correction | a correction takes the same locks. When it commits first, the change is refused. A saved revision stays after a later correction, and the BA prints "DIBATALKAN" | planned |
| Shared rule | "corrected Hold or receipt" and "active signed file" move from `attachment.service.ts` to `qc/internal/`, because a second service needs them (A08) | planned |
| Audit and history | the audit event keeps the key and the result. The page timeline leaves it out, as the supplier batch event, because the lot history shows the change | planned |
| Failure | a refusal rolls back the revision, the version, and the event | planned |

A request of a check that carries the older lot version gets `STALE_VERSION` after a change of the texts. This is the behavior of the
signed BA upload today.

## Results of the inspection form

The server computes `inspection_form` in the detail read with one pure function of `@erp/shared` `qc/incoming` (FA10, D07). The print only
formats it. The function uses `activeDecisions`, `lotSteps`, and `summarizeLotDecisions`. "The count" is the newest count that is not
corrected.

| Value | Source |
|---|---|
| The form exists (BR13) | the receipt of the lot is not corrected, and the lot has an active decision, or a count with the outcome Hold or Release. A "Cek ulang" alone is not a result |
| Jumlah (BR15) | `actual_qty` of the count against `received_qty`. The outcome Hold adds "HOLD". No count, or the outcome "Cek ulang": "Belum diperiksa" |
| The sample decision | the newest active decision with an own `sample_defect_qty`. 0 is a result, null is not |
| Uji Fisik/Visual (BR16–BR18) | with a sample decision: its Jumlah cacat against the Re of its stored plan, "Lolos" below Re, else "Melebihi batas". Without a plan: "Diperiksa" with the Jumlah cacat. With only an active decision without any sample (a lot from before the sample): "Diperiksa" without numbers. Without an active decision: "Belum diperiksa" |
| Uji Khusus (BR16, BR18) | the special tests of the sample decision, in their order, each against its own stored plan. An active decision without special tests: "-". Without an active decision: "Belum diperiksa" |
| Good and Issue (BR20) | the sums of the active decisions with the result `DECIDED`. The stock balance is not used, because a warehouse receipt lowers it |
| `inspected_on` | the newest `occurred_on` of the count and of the active decisions that are a check: Hold, Release, or a decision with an own sample. Without one: the newest active decision |
| `box_count` | the box lines of the count, else `packing_lines` of the lot, else null |
| `opened_box_count` | of the count; null without a count or for an old count |
| BA numbers (BR22) | the count when its outcome is Hold, then each active quality Hold. A Hold that a new check replaced is not active |
| Release reasons (BR22) | the typed release reason of the count when its outcome is Release (not the box reason and not the PO surplus reason), then `deviation_reason` of each active Release |
| Notes (BR22) | the note of the count, then `notes` of each active Hold and Release. The notes of Keputusan Akhir are not a check note |

Status is the first row that applies (BR19). "Decided" means that an active decision with the result `DECIDED` exists and no quantity is
undecided.

| # | Condition | Status |
|---|---|---|
| 1 | decided, and Good is 0 | ISSUE |
| 2 | decided, and Good and Issue are above 0 | RELEASE SEBAGIAN |
| 3 | decided, and Issue is 0 | RELEASE |
| 4 | the count is a Release of 0, so no goods are left to decide (A6) | ISSUE, without quantities |
| 5 | `lotSteps` count or quality is `HOLD` | HOLD |
| 6 | `lotSteps` final is `READY` | MENUNGGU KEPUTUSAN RILIS |
| 7 | every other lot, also an old lot with an undecided rest | BELUM SELESAI |

## Jobs and cross-module calls

None.

## Merge into `staging`

Draft PR #1068 adds a table with the same name in migration `20261222100000_qc_hold_actions`. Only one of the two migrations can stay.
The back-merge of `main` into `staging` keeps the one of `main`, because `main` is deployed first (user 2026-12-22: this session's
version is the one that continues).
