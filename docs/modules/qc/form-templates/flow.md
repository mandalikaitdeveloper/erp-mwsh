# QC form templates — Flows

## When the three texts can change

```mermaid
stateDiagram-v2
    [*] --> Open: Hold saved, with or without texts
    Open --> Open: change the texts, new revision
    Open --> Signed: signed BA uploaded
    Signed --> Open: last signed BA deleted
    Open --> Ended: Release, Tolak seluruh lot, Cek lagi, or correction
    Signed --> Ended: Release, Tolak seluruh lot, Cek lagi, or correction
    Ended --> [*]
```

| Transition | Who | Guard | Side effects | Status |
|---|---|---|---|---|
| Hold saved | QC staff | the rules of the check | revision 1 in the transaction of the check, only with at least one text | planned |
| Change the texts | holder of the keys in `api.md` | the Hold is open, no active signed BA file, the lot version matches | new revision, lot version + 1, audit event, activity log | planned |
| Signed BA uploaded or deleted | as today | as today | as today. It takes the same lot lock and bumps the same version | implemented |

A Hold is open while it is the newest active check of its kind. This is the rule of the signed BA files (`isOpenHold`). It moves to
`qc/internal/`, so both services use one rule.

## Change the texts

```mermaid
sequenceDiagram
    actor U as QC
    participant W as apps/web
    participant A as apps/api
    U->>W: Ubah, type, Simpan
    W->>A: PATCH hold-action with key and lot version
    A->>A: replay check, permission, PO category
    A->>A: lock Incoming and lot, replay check again
    A->>A: Hold open, no signed BA, version matches
    A->>A: write revision, bump lot version, audit event with key
    A-->>W: 200 Incoming
    W->>W: refresh the detail, close the panel
```

- Lock order: Incoming, then lot, through `lockItemLotsWithIncomings`, as the signed BA upload. One order wins in a race (AB2).
- The keyed audit event stores the key, the hash, and the result (S11). A resend after a lost answer returns the first result (L455).
- The audit event has its own source type, so the timeline does not show it twice. "Riwayat" reads `hold_action_changes`.
- The lot version changes, so an open follow-up form with the old version answers `STALE_VERSION` and reloads, as after a BA upload.

## Marks of the inspection form

The print reads the last active checks of the lot. It computes no quantity.

```mermaid
flowchart TD
  start["Lot status"] -->|"HOLD or none"| none["No form"]
  start -->|"RELEASE"| pass["Every done test and Status: ✓"]
  start -->|"REJECT"| fail["Status: x, Jumlah: ✓"]
  fail --> reached{"A test at or above its Re?"}
  reached -->|"yes"| some["That test: x, other done tests: ✓"]
  reached -->|"no"| visual["Uji Fisik/Visual: x, special tests: ✓"]
```

Jumlah is "✓" in both cases: "Tolak seluruh lot" and Keputusan Akhir wait for a Release of the count (final-decision BR28).

## Jobs and cross-module calls

None.
