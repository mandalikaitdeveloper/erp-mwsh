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
    Ended --> Open: Hold is the newest check again, no signed BA
    Ended --> Signed: Hold is the newest check again, signed BA active
    Ended --> [*]
```

| Transition | Who | Guard | Side effects | Status |
|---|---|---|---|---|
| Hold saved | QC staff | the rules of the check | revision 1 in the transaction of the check, only with at least one text | planned |
| Change the texts | holder of the keys in `api.md` | the Hold is open, no active signed BA file, the lot version matches | new revision, lot version + 1, audit event, activity log | planned |
| Hold opened again | as today | the correction of the follow-up makes the Hold the newest active check again. A count correction that saves a new count does not | none on the texts | planned |
| Signed BA uploaded or deleted | as today | as today | as today. It takes the same lot lock and bumps the same version | implemented |

A Hold is open while it is the newest active check of its kind, and neither the Hold nor the receive of its lot was corrected. The
delete of a signed BA file uses the same two checks (`isOpenHold` and `isClosedUnderLock`), so both move to `qc/internal/`. The upload
uses only `isClosedUnderLock`, so QC can still add a signed file to an ended Hold. That does not change.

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
- Key: a UUID. Its scope is the operation and the account. The hash covers the Incoming slug, the kind of Hold, the slug of the Hold,
  the expected lot version, and the three texts after the trim.
- A replay is returned only after the permission key and the PO category keys pass, as the other Incoming commands do.
- The audit event has its own source type, so the timeline does not show it twice. "Riwayat" reads `hold_action_changes`.
- The lot version changes, so an open follow-up form with the old version answers `STALE_VERSION` and reloads, as after a BA upload.
- "Unggah BA" keeps the revision of the texts from its start. The upload takes a newer lot version from the page only while the
  page shows the same revision. Otherwise it sends its old version, and the server answers `STALE_VERSION` (AC26). The list of
  `Penyerahan` does not know the revision, so its uploads always start from the version at the opening. ERP cannot read
  the signed paper, so a BA that was printed before the change and uploaded in a new session stays the check of QC.

## Marks of the inspection form

The form is offered when the lot has no undecided quantity (`lotSteps(lot).final` is DONE) and its status is RELEASE or REJECT. The print
reads the active checks of the lot. It computes no quantity.

```mermaid
flowchart TD
  start["Final step and lot status"] -->|"open, HOLD, or none"| none["No form"]
  start -->|"RELEASE"| good["Status: ✓"]
  start -->|"REJECT"| bad["Status: x"]
  good --> how{"How did the quality check end?"}
  bad --> how
  how -->|"Release"| pass["Every done test: ✓"]
  how -->|"Tolak seluruh lot"| reached{"A test at or above its Re?"}
  reached -->|"yes"| some["That test: x, other done tests: ✓"]
  reached -->|"no"| visual["Uji Fisik/Visual: x, special tests: ✓"]
```

| Case | Mark | Level, Qty, Ac, Re |
|---|---|---|
| Jumlah | "✓": "Tolak seluruh lot" and Keputusan Akhir wait for a Release of the count (final-decision BR28) | not in the form |
| Visual test with a stored plan | as the chart. At or above Re means a Jumlah cacat above Ac, as in special-test BR9 | from the plan of the check that took the sample |
| Special test that was done | as the chart, per test, from its own Jumlah cacat | from the stored plan of that test |
| Visual check without a plan (a KG lot, an older lot) | as the chart. After a Release it is "✓"; only "Tolak seluruh lot" without a Re takes the branch "no" | "-" |
| Special test that was not done | "-" | "-" |
| Released lot with a part ISSUE (GOOD 80, ISSUE 20) | all "✓" | as above |
| Whole lot ISSUE through a Release and Keputusan Akhir | tests "✓", Status "x" (AC28) | as above |

The sample owner is the active check that took the sample. A later decision that reuses the sample names it in
`sample_decision_slug`. It has a copy of the visual plan, but no Jumlah cacat and no special test. The visual test and every special test are read from the owner, never from the later decision.

The check ended with a Release when the newest active check before the final decision is RELEASED. Otherwise the decision itself ended
it. An older lot can have only that decision. The newest active decision then counts as the visual check, also for the date and the
Catatan. Its result follows `quality_status`: RELEASE counts as a Release, and REJECT as "Tolak seluruh lot". The present GOOD balance
does not count, because a receipt by the warehouse lowers it. `quality_status` already leaves out the units that a special test
destroyed (special-test BR22), so the form does not subtract them.

## Jobs and cross-module calls

None.
