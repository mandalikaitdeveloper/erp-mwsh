# CODE review — qc sampling standard main port — round 1

- Stage: CODE, port review (`git diff origin/main..33cd5ba6c`, six slices of two files: the conflict resolutions and the staging dependencies)
- Reviewed commit: d615d7e01 (branch hotfix/qc-sampling-standard)
- Reviewer: codex:gpt-6-luna (effort medium), `codex exec -s read-only </dev/null`, one new session per slice
- Builder: claude:opus (session of Mikael)
- Result: slices 1–5 APPROVED; slice 6 REVISE with 1 low, fixed in d0a0dc8aa

The replies follow verbatim.

## Slice 1

Verdict: APPROVED
Summary: **[Certain]** Slice 1 menambahkan enum QC sampling standard dan helper paginasi yang dipakai kontrak fitur. Saya tidak menemukan perubahan yang menghapus perilaku main atau membawa enum staging yang tidak terkait.

Findings:
- None.

Coverage: `packages/shared/src/enums.ts` dan `packages/shared/src/lib/paginated.ts`; membandingkan diff dengan `origin/main` dan `origin/staging`, serta memeriksa pemakaian enum dan `zPaginated` di `packages/shared/src`.
Limitations: Pemeriksaan ini hanya mencakup slice 1/6. `bun run team:whoami` gagal karena `origin/main` tidak terjangkau; saya tidak menjalankan tes atau gate sesuai instruksi.

## Slice 2

Verdict: APPROVED  
Summary: [Likely] Kedua berkas mengikuti intent staging pada slice ini. Perubahan signature kompatibel dengan pemanggil lama, dan hook panel tidak menunjukkan dependensi endpoint atau field API.

Findings:
- Tidak ada.

Coverage: [Likely] Membandingkan kedua berkas pada `HEAD`, `origin/main`, dan `origin/staging`; meninjau pemanggilan `useCommandOutcome` serta dependensi `usePanelGuard`.  
Limitations: `bun run team:whoami` gagal karena `origin/main` tidak terjangkau. Tidak menjalankan tes atau gate sesuai instruksi.

## Slice 3

Verdict: APPROVED
Summary: [Certain] Slice 3 mempertahankan perubahan yang relevan tanpa menambah dependensi endpoint atau field yang tidak tersedia di `origin/main`. Tidak ada temuan high atau medium.

Findings:
- Tidak ada.

Coverage: Membandingkan kedua file dalam `s3.diff` dengan `origin/main` dan `origin/staging`; memeriksa pemakaian `HandoverEditor`, tipe `ResponseQCIncomingDTO`, hook dan service Incoming, serta route Incoming di API `origin/main`. Perubahan `MutationOutcomeNotice` hanya menampilkan tombol jika label dan handler tersedia.
Limitations: Review dibatasi pada slice 3 dan dependensi yang diminta. Tidak menjalankan tes atau gate sesuai instruksi. `team:whoami` gagal karena `origin/main` tidak terjangkau; review menggunakan ref lokal yang tersedia.

## Slice 4

Verdict: APPROVED  
Summary: [Certain] Port pada kedua file konsisten dengan desain detail Incoming di `origin/staging`; perubahan sampling menggunakan field yang ditambahkan oleh port API pada `HEAD`. Tidak ditemukan dependensi endpoint atau field yang hilang dari API `main`.

Findings:
- Tidak ada.

Coverage: Membandingkan kedua file di `HEAD`, `origin/main`, dan `origin/staging`; memeriksa pemanggilan serta field Incoming, dan memastikan rute API handover serta attachment tersedia di `main`.
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. `bun run team:whoami` gagal karena `origin/main` tidak terjangkau; pemeriksaan dilakukan statis.

## Slice 5

Verdict: APPROVED  
Summary: [Certain] Slice 5 preserves the existing Incoming tests and adds coverage consistent with the staging-side redesign. I found no main API dependency or port issue in these two test files.

Findings:
- None.

Coverage: Compared both files in `HEAD`, `origin/main`, and `origin/staging`; checked the Incoming detail component’s navigation and handover behavior against the added assertions.  
Limitations: Did not run tests or gates, as requested. `team:whoami` could not verify team mode because `origin/main` was unreachable to that script; the existing Git refs were readable.

## Slice 6

Verdict: REVISE  
Summary: [Certain] Slice 6 adds the QC Postman examples, but also introduces an unrelated Postman variable. The Incoming sampling-plan example is compatible with the API additions documented in this commit; I found no failing endpoint reference in this slice.

Findings:
- id: F1
  severity: low
  rule: -
  path: apps/api/docs/postman/erp-flamboyan.postman_collection.json:271
  evidence: The `unit_conversion_id` collection variable is unrelated to QC sampling and is absent from the corresponding `origin/staging` version of this file.
  fix: Remove the `unit_conversion_id` variable from this port.

Coverage: Reviewed both files in slice 6 against `origin/main` and `origin/staging`; inspected the sidebar-test diff and QC sampling-plan Postman examples. Did not run tests or gates.
Limitations: `bun run team:whoami` could not verify the team roster because `origin/main` was unreachable. Git also reported it could not create temporary Xcode cache files.

## Dispositions

- Slice 6 F1 (low): accepted. The Postman variable `unit_conversion_id` is removed (d0a0dc8aa).
