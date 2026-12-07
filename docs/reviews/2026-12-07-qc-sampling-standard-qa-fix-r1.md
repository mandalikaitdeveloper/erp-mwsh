# CODE review — qc sampling standard — QA fix round — round 1

- Stage: CODE (`git diff 3e9188bea..757d9b2b8 -- apps/ packages/`, nine slices of at most two files, L444)
- Reviewed commit: 757d9b2b8 (branch feature/qc-aql-engine)
- Reviewer: codex:gpt-6-luna (effort medium), `codex exec -s read-only ... </dev/null` (L499), one new session per slice
- Builder: claude:opus (session of Mikael); T47 tests by a claude:opus subagent
- Result: slices 1 and 3–9 APPROVED; slice 2 REVISE with 1 low. Slices 7 and 9 APPROVED with 1 low each. All three lows fixed in 5b741b9c6 (round 2)

Not in a slice: `sampling-standard-list-page.tsx` (two lines: the same `useRequireSamplingStandardRead()` call as the page of slice 7) and `sampling-standard.schema.test.ts` (case T50.2 of the schema of slice 4). The full web and shared gates cover them.

The replies follow verbatim (the reviewer wrote in Indonesian or English).

## Slice 1

Files: `apps/api/prisma/migrations/20261206174748_qc_sampling_plan_published_standard/migration.sql`, `apps/api/src/test/qc/sampling-standard/sampling-standard.database.test.ts`

Verdict: APPROVED
Summary: [Certain] Guard memeriksa status standar sebelum menyimpan plan dan memakai `FOR KEY SHARE`, selaras dengan lock FK. T50.1 menguji penolakan standar draft; tidak ada temuan high atau medium yang terbuka.

Findings:
- none

Coverage: Membaca migrasi dan tes penuh di HEAD, membandingkan diff yang diberikan, serta meninjau guard publish/freeze dan alur penulisan keputusan. Tidak menjalankan tes atau gate.
Limitations: `bun run team:whoami` gagal karena `origin/staging` tidak terjangkau, sehingga posisi tim tidak dapat diverifikasi.
exit 0

## Slice 2

Files: `apps/api/src/modules/application/qc/incoming/incoming.route.ts`, `apps/api/src/test/qc/incoming/incoming.body-limit.test.ts`

Verdict: REVISE
Summary: [Certain] Batas 2 MiB berada setelah autentikasi dan sebelum parsing JSON pada semua tujuh operasi write Incoming. [Certain] Perkiraan “badan valid terbesar sekitar 1,8 MB” menghitung `notes` seolah-olah muncul pada setiap lot; `notes` hanya satu field tingkat permintaan.

Findings:
- id: F1
  severity: low
  rule: -
  path: apps/api/src/modules/application/qc/incoming/incoming.route.ts:77
  evidence: Komentar menyebut 100 lot masing-masing memiliki alasan 500 karakter dan catatan 2.000 karakter. `notes` hanya satu field pada permintaan, jadi perhitungan ini mengulang catatan per lot dan tidak mencerminkan payload valid terbesar.
  fix: Perbarui komentar dengan estimasi yang menghitung `notes` sekali, atau jelaskan batas 2 MiB sebagai margin operasional.

Coverage: [Certain] Membaca diff dan file lengkap pada HEAD untuk route Incoming dan uji body limit; memeriksa skema teks sampling standard, uji NUL, serta route test 422 dan 413 yang terkait. Mengonfirmasi body limit terpasang sebelum `validate("json", ...)` pada semua tujuh route write.
Limitations: [Certain] Tidak menjalankan tes atau gate sesuai instruksi. `bun run team:whoami` gagal karena `origin/staging` tidak terjangkau; tidak memakai perintah yang menulis ke repositori.
exit 0

## Slice 3

Files: `apps/api/src/test/qc/sampling-standard/sampling-standard.routes.test.ts`

Verdict: APPROVED
Summary: **[Certain]** Tes T47.1–T47.5 mencakup BB2, BB3, BB4, BB7, dan BB8 melalui `app.request`. Penolakan memeriksa status, kode, dan state; fixture dibersihkan sebelum dan sesudah suite.

Findings:
- None.

Coverage: Meninjau diff dan file test pada HEAD, helper state, fixture, serta rencana T47. Memeriksa alasan penolakan, isi yang disalin, dan cakupan cleanup.
Limitations: `bun run team:whoami` gagal karena `origin/staging` tidak terjangkau. Sesuai instruksi, saya tidak menjalankan test atau gate.
exit 0

## Slice 4

Files: `apps/api/src/test/qc/incoming/incoming.routes.test.ts`, `packages/shared/src/qc/sampling-standard/sampling-standard.schema.ts`

Verdict: APPROVED
Summary: **[Certain]** Tidak ada temuan terbuka berlevel medium atau high pada slice yang ditinjau. Validasi menolak karakter NUL pada field teks, dan kasus HTTP menguji pemilihan versi di batas tanggal Jakarta serta saat dua versi berlaku pada hari yang sama.

Findings:
- Tidak ada.

Coverage: Membaca diff dan file penuh di HEAD untuk `incoming.routes.test.ts` dan `sampling-standard.schema.ts`; memeriksa konteks QA Q5/Q13 dan baris plan T47.
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. `team:whoami` gagal karena `origin/staging` tidak terjangkau; review dibatasi pada slice yang diberikan.
exit 0

## Slice 5

Files: `apps/web/src/features/qc/sampling-standard/require-sampling-standard-read.ts`, `apps/web/src/features/qc/sampling-standard/sampling-standard-scope.ts`

Verdict: APPROVED
Summary: [Certain] Hook order is valid: the mounted-page guard runs before other hooks. The scope watcher removes all sampling-standard queries on session or grant changes, and its read check matches the API’s `requirePerm(P.incomingRead)` behavior.

Findings:
- None.

Coverage: Reviewed the full changed files, their diff, both sampling-standard pages, query keys, router watcher registration, route error handling, and API permission middleware. Checked grant removal, cache removal, hook order, super-admin bypass, and permission parity.

Limitations: Did not run tests or gates, as instructed. `bun run team:whoami` could not verify team mode because `origin/staging` was unreachable.
exit 0

## Slice 6

Files: `apps/web/src/test/qc/sampling-standard/sampling-standard-access.test.tsx`, `apps/web/src/router.tsx`

Verdict: APPROVED
Summary: [Certain] Guard yang dipakai halaman detail dan watcher scope terhubung. Tes memeriksa pencabutan izin baca, izin kelola, dan penghapusan cache sampling standard.

Findings:
- None

Coverage: Diff dan file penuh `router.tsx` serta tes akses; guard halaman, watcher scope, kedua route, dan aturan FS01.
Limitations: Tidak menjalankan tes atau gate, sesuai instruksi. Tidak meninjau slice PR lainnya.
exit 0

## Slice 7

Files: `apps/web/src/features/qc/sampling-standard/components/sampling-standard-list-table.tsx`, `apps/web/src/features/qc/sampling-standard/components/sampling-standard-page.tsx`

Verdict: APPROVED
Summary: [Certain] Tipe `HistoryState` memakai DTO query bersama, dan memo `columns` mengikuti objek `search`. [Certain] Link kembali serta navigasi setelah hapus memakai `listRoute` yang sama; tidak ada temuan high atau medium.

Findings:
- id: F1
  severity: low
  rule: FQ02
  path: apps/web/src/test/qc/sampling-standard/sampling-standard-page.test.tsx:505
  evidence: T49.1 memeriksa URL tautan kembali untuk state pencarian yang diberikan, tetapi tidak menjalankan penghapusan atau memeriksa navigasi setelah hapus.
  fix: Tambahkan pemeriksaan bahwa penghapusan draft menavigasi ke daftar dengan query yang sama.

Coverage: [Certain] Membaca diff slice 7, kedua file penuh di HEAD, deklarasi `HistoryState`, skema query bersama, T49.1, aturan frontend, dan pola desain terkait. Meninjau alur link di [sampling-standard-list-table.tsx:15](/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/qa-qc-sampling/apps/web/src/features/qc/sampling-standard/components/sampling-standard-list-table.tsx:15) dan alur kembali/hapus di [sampling-standard-page.tsx:46](/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/qa-qc-sampling/apps/web/src/features/qc/sampling-standard/components/sampling-standard-page.tsx:46).

Limitations: `bun run team:whoami` gagal karena `origin/staging` tidak terjangkau. Saya tidak menjalankan tes atau gate, sesuai instruksi.
exit 0

## Slice 8

Files: `apps/web/src/features/qc/incoming/components/incoming-decision-dialog.tsx`, `apps/web/src/features/qc/incoming/components/incoming-sampling-plan.tsx`

Verdict: APPROVED
Summary: [Certain] The changes address Q8–Q10. The sticky footer is inside the scrollable dialog and its spacing accounts for the dialog’s `p-6` padding.

Findings:
- None.

Coverage: Reviewed both full component files at commit `757d9b2b8`, the requested diff, the relevant `DS-G03` and `DS-B02` rules, the dialog primitive, and the updated module documentation for Q8–Q10.
Limitations: Could not verify browser geometry. `team:whoami` could not check team mode because `origin/staging` was unreachable. No tests or gates were run.
exit 0

## Slice 9

Files: `apps/web/src/test/qc/incoming/incoming-decision-dialog.test.tsx`, `apps/web/src/test/qc/sampling-standard/sampling-standard-page.test.tsx`

Verdict: APPROVED
Summary: [Certain] Perubahan fixture menguji AC39 dengan dua lot PCS terhitung dan rencana sampling yang berlaku. Pengujian navigasi memastikan tautan kembali mempertahankan pencarian daftar.

Findings:
- id: F1
  severity: low
  rule: -
  path: apps/web/src/test/qc/sampling-standard/sampling-standard-page.test.tsx:505
  evidence: Nama tes menyebut penghapusan kembali ke pencarian daftar, tetapi tes hanya memeriksa `href` tautan kembali pada baris 510–511. Tidak ada penghapusan dalam tes tersebut.
  fix: Ubah nama tes agar hanya menyebut tautan kembali, atau tambahkan skenario penghapusan yang memastikan navigasi mempertahankan pencarian daftar.

Coverage: Membaca diff slice 9, kedua berkas tes lengkap, implementasi halaman sampling standard, dan bukti QA terkait Q11 serta Q15.
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Review ini terbatas pada berkas dalam diff slice yang diberikan.
exit 0
