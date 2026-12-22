# QC form templates — Flows

No status, stock, or PO coverage changes. The texts belong to a Hold and never change its check.

## State of the texts of one Hold

```mermaid
stateDiagram-v2
    [*] --> open: Hold saved, no texts
    open --> open: change the texts
    open --> locked: signed BA file uploaded
    locked --> open: last signed BA file deleted while the Hold is open
    open --> closed: Hold or receipt corrected
    locked --> closed: Hold or receipt corrected
    closed --> [*]
```

| State | Condition | Change of the texts | Status |
|---|---|---|---|
| open | no active signed BA file. The Hold itself can be open or ended (BR7) | allowed | planned |
| locked | an active signed BA file (BR6). After the Hold ended, that file cannot be deleted, so the lock stays | 409 `QC_HOLD_ACTION_LOCKED` | planned |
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
    A->>A: lock the Incoming, then the lot, look up the replay key again
    A->>A: check the PO category, the correction, the signed file, the version, then a real change
    A->>A: insert the next revision, raise the lot version, write the audit event with the result
    A-->>W: 200 with the Incoming
    A->>A: write the activity log without the texts, not on a replay
```

| Step | Lock or guard before the side effect | Status |
|---|---|---|
| Lock order | Incoming, then the lot, as the signed BA upload does. Both writes wait for each other, so a text never changes after the file is active (AB2) | planned |
| Lot version | the change raises `qc_lots.version`, as the upload does. An upload from a page with the older texts gets `STALE_VERSION`, so nobody signs one text and stores another | planned |
| Shared rule | "corrected Hold or receipt" and "active signed file" move from `attachment.service.ts` to `qc/internal/`, because a second service needs them (A08) | planned |
| Audit and history | the audit event keeps the key and the result. The page timeline leaves it out, as the supplier batch event, because the lot history shows the change | planned |
| Failure | a refusal rolls back the revision, the version, and the event | planned |

An open check form of the same lot gets `STALE_VERSION` after a change of the texts. This is the behavior of the signed BA upload today.

## Results of the inspection form

One pure function in `@erp/shared` `qc/incoming` gives the result of a lot. The print only formats it. An active check is not corrected
and not replaced: `activeDecisions` for the quality check, and the newest count that is not corrected for the quantity check.

| Value | Source |
|---|---|
| The form exists (BR13) | the lot has an active quality check, or a newest count with the outcome Hold or Release. "Cek ulang" alone is not a result |
| Jumlah (BR15) | the newest count against `received_qty`. Outcome Hold adds "HOLD". No count, or a newest "Cek ulang": "Belum diperiksa" |
| A test (BR16, BR17) | the newest active decision that took its own sample. Jumlah cacat below Re: "Lolos", else "Melebihi batas". No plan: "Diperiksa" |
| Uji Khusus (BR16, BR18) | the special tests of that decision, in their order. None: "-". No such decision: "Belum diperiksa" |
| Good and Issue (BR20) | the sums of the active decisions with the result `DECIDED`. The stock balance is not used, because a warehouse receipt lowers it |

Status is the first row that applies (BR19):

| # | Condition | Status |
|---|---|---|
| 1 | `lotSteps` final is `DONE`, and an active `DECIDED` decision exists: Good is 0 | ISSUE |
| 2 | as 1, Good and Issue are above 0 | RELEASE SEBAGIAN |
| 3 | as 1, Issue is 0 | RELEASE |
| 4 | `lotSteps` count or quality is `HOLD` | HOLD |
| 5 | `lotSteps` final is `READY` | MENUNGGU KEPUTUSAN RILIS |
| 6 | every other lot | BELUM SELESAI |

## Jobs and cross-module calls

None.

## Merge into `staging`

Draft PR #1068 adds a table with the same name in migration `20261222100000_qc_hold_actions`. Only one of the two migrations can stay.
The back-merge of `main` into `staging` keeps the one of `main`, because `main` is deployed first (user 2026-12-22: this session's
version is the one that continues).
