# CODE review: purchase draft flexibility, track fe-basis

- Plan: `docs/plans/2026-12-29-purchase-draft-flexibility.md` (tasks T15–T19)
- Track branch: `feature/purchase-draft-flexibility-fe-basis`, base `1a4119ea32` (Contract SHA)
- Builder: claude:sonnet (Orca workers). Reviewer: codex gpt-6-luna, effort high, `codex exec -s read-only`, a new session per slice
- Result: **APPROVED** at `23b9727465` (round 3)

## Rounds

| Round | Reviewed commit | Slices | Verdict | Findings |
|---|---|---|---|---|
| 1 | `58d2a4ad8d` | fc1-s1 (T15, T16), fc1-s2 (T17), fc1-s3 (T18, T19) | s1 APPROVED, s2 REVISE, s3 REVISE | fc1-s2-F1 medium, fc1-s3-F1 low |
| 2 | `23b9727465` | fc2-s1 (delta) | REVISE | fc2-s1-F1 low |
| 3 | `23b9727465` | fc3-s1 (answer, no code change) | APPROVED | – |

## Findings

| ID | Severity | Finding | Outcome |
|---|---|---|---|
| fc1-s2-F1 | medium | `po-detail-actions.tsx:110`: `hasMore` left out the merge, split, and Pisah Priority flags | fixed in `23b9727465` (latent: no reachable state separated the flags) |
| fc1-s3-F1 | low | `use.draft-action-preview.ts:35-43`: the old preview showed for one render after the input became null | fixed test-first in `d0b48608fb` |
| fc2-s1-F1 | low | the new menu test passes without the fix | rejected with evidence: each draft action flag implies `showMoreSupplier` (`po-detail-actions.tsx:104-107`); the reviewer accepted the rejection in round 3 |

## Reviewer output (verbatim)

### fc1-s1

```text
Verdict: APPROVED  
Summary: [Certain] Tidak ditemukan temuan terbuka pada T15 dan T16. Teks, pemanggilan API, penguncian percobaan, replay, dan invalidasi sesuai dengan kontrak serta cakupan tes yang ditinjau.

Findings:
- Tidak ada.

Coverage: Diff slice T15–T16; plan rows terkait; `api.md` Blockers; `ui.md` Recommendation unit panel; security evidence; sumber layanan, hook, teks, dan tes terkait.
Limitations: Tidak menjalankan tes atau gate, sesuai instruksi.
```

### fc1-s2

```text
Verdict: REVISE  
Summary: The detail menu hides the merge and split actions when no other “Lainnya” action is available. This leaves the documented entry points inaccessible for some draft states.

Findings:
- id: fc1-s2-F1
  severity: medium
  rule: DS-B / AC21
  path: apps/web/src/features/purchase/po/components/po-detail-actions.tsx:110
  evidence: `hasMore` omits `showMoreMerge`, `showMoreSplit`, and `showMorePriority`, but the dropdown is rendered only when `hasMore` is true at line 169. For a draft where `canEdit` is true and `showMorePrint` is false, if no other listed action makes `hasMore` true, the “Gabung Draft”, “Pisah Draft”, and “Pisah Priority” items defined below are unreachable.
  fix: Include the applicable merge and split flags in `hasMore`.

Coverage: Reviewed T17 plan row; module README, API, UI, flow, and data docs; the changed route, search, action menu, list action, blocker link, shell/frame, route tree, and route tests in the diff. Checked route guards, search defaults and bounds, static merge routing, menu conditions, permission behavior, and the referenced design and frontend rule catalogs. No tests or gates run, as instructed.

Limitations: Did not run the router generator or tests; confirmed route tree registration from source and test assertions only.
```

### fc1-s3

```text
Verdict: REVISE  
Summary: [Certain] The shared preview hook can briefly expose the previous preview after its input becomes `null`. The tests cover only an initially null input, so they miss this transition.

Findings:
- id: fc1-s3-F1
  severity: low
  rule: DS-M04
  path: apps/web/src/features/purchase/po/draft-action/use.draft-action-preview.ts:35-43
  evidence: When a settled non-null input changes to `null`, `waiting` becomes false while `settled.body` still holds the prior input. `isCurrent` therefore remains true and returns the old query data until the effect clears `settled`. The null-input test starts at `null` and does not cover this transition.
  fix: Treat the preview as non-current whenever `input === null`; add a test that changes a settled input to `null` and asserts the prior data disappears immediately.

Coverage: Read the T18/T19 plan rows, preview hook and tests, error mapper and tests, footer and tests, relevant ui.md messages and preview requirements, security evidence, encoded slug fixes, and the frontend rule catalog.  
Limitations: Did not inspect the full track diff or unrelated changed files; the requested scope is T18/T19. Did not run tests or gates, as instructed.
```

### fc2-s1

```text
Verdict: REVISE
Summary: [Certain] Kedua perbaikan kode menutup perilaku yang ditemukan dan tes hook dapat mendeteksi regresinya. Tes menu baru tetap lolos jika tiga aksi draft dihapus dari `hasMore`, karena `showMoreSupplier` masih menampilkan menu.

Findings:
- id: fc2-s1-F1
  severity: low
  rule: testing-policy
  path: apps/web/src/test/purchase/po/components/po-actions.test.tsx:604
  evidence: Kasus ini memakai DRAFT dengan `canEdit` aktif, sehingga `showMoreSupplier` benar dan menu tetap muncul bila `showMoreMerge`, `showMoreSplit`, serta `showMorePriority` dihapus dari `hasMore`. Ekspektasinya juga akan tetap lolos karena aksi tersebut dirender ketika menu terbuka.
  fix: Tambahkan kasus yang membuat `showMoreSupplier` salah sementara aksi draft yang diuji tetap benar, atau uji kondisi visibilitas menu lewat konfigurasi lain yang gagal tanpa kontribusi aksi draft.

Earlier findings: fc1-s2-F1: closed — `hasMore` kini mencakup ketiga aksi draft, tetapi tes regresi baru tidak membuktikan kondisi visibilitas itu; fc1-s3-F1: closed — `isCurrent` kini memeriksa `input !== null`, dan tes mencatat render pertama setelah input menjadi null.
Coverage: Membaca delta dan konteks komponen aksi PO, hook preview, serta tes terkait.
Limitations: Tidak menjalankan tes atau gate sesuai instruksi.
```

### fc3-s1

```text
Verdict: APPROVED
Summary: [Certain] Ketiga flag aksi draft mengimplikasikan `isDraft && canEdit`, yang membuat `showMoreSupplier` selalu true. Tidak ada state terjangkau yang memisahkan flag tersebut.

Findings:
- none

Earlier findings: [fc2-s1-F1: closed (rejection accepted)]
```

