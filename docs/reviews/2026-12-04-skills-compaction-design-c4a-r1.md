# DESIGN review c4a, round 1

Reviewed commit: 9826d9023678392a87af502f8c237de577b16a38 · Reviewer: codex-cli 0.172.0, gpt-6.2-sol, effort high, read-only · Author: claude-opus-5.5 with forks

Slice files:

- .agents/skills/export-csv/SKILL.md
- .agents/skills/export-csv/references/backend.md
- .agents/skills/export-csv/references/frontend.md
- .agents/skills/export-csv/references/plan-rows.md
- .agents/skills/export-csv/references/reference-implementations.md
- .agents/skills/export-csv/references/table-report-core.md
- .agents/skills/export-csv/references/tests.md

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Referensi bersama mempertahankan sebagian besar aturan CSV dan print, termasuk L189. Contoh baru masih bertentangan dengan aturan limiter, izin, dan print host, serta mengurangi cakupan tes print yang dipindahkan.

Findings:
- id: F1
  severity: medium
  rule: S15
  path: .agents/skills/export-csv/references/table-report-core.md:75
  evidence: Contoh route melewati limiter khusus modul. `references/backend.md:104` mewajibkannya untuk setiap route report baru. `sales-analytics.route.ts:19` dan `:20` memasang limiter pada kedua route.
  fix: Tampilkan limiter khusus modul di kedua contoh route.

- id: F2
  severity: medium
  rule: L057
  path: .agents/skills/export-csv/references/table-report-core.md:183
  evidence: Contoh action hook tidak mengisi opsi `print`. `use-table-report-actions.ts:10` memakai popup lama secara default. `print-report/SKILL.md:69` mewajibkan `printTableReportInHost` untuk print baru atau yang berubah.
  fix: Isi opsi `print` dengan `printTableReportInHost`. Rujuk bagian Host flow untuk aturan dan pengecualiannya.

- id: F3
  severity: medium
  rule: FS01
  path: .agents/skills/export-csv/references/table-report-core.md:214
  evidence: Tabel di baris 152 mewajibkan `<Can>` untuk tombol ALL dan SELECTED. Contoh hanya membungkus ALL. `report-actions.tsx:4` menerima callback untuk tombol dan tidak memeriksa izin.
  fix: Bungkus aksi SELECTED dengan `<Can>` yang memakai key route. Pertahankan pemisahan kontrol ketika key CSV dan print berbeda.

- id: F4
  severity: medium
  rule: S01
  path: .agents/skills/export-csv/references/table-report-core.md:41
  evidence: Langkah contract lock memasukkan `*:print` sebagai opsi izin dataset table report. Baris 88 menetapkan key baca untuk print. `print-report/SKILL.md:51` menempatkan `*:print` pada document print.
  fix: Batasi langkah table report pada key baca dan opsi `*:export` untuk CSV. Rujuk `print-report` untuk izin document print.

- id: F5
  severity: medium
  rule: S18, C05
  path: .agents/skills/export-csv/references/table-report-core.md:112
  evidence: Versi dasar `references/backend.md:50` membatasi batch ID pada SELECTED dan meminta penjumlahan hasil tiap batch. Contoh baru menghilangkan kedua rincian itu. Baris 113 juga memakai `total` untuk membership, sedangkan baris 122 memasukkan baris hasil ekspansi ke cap. Recipe menghitung jumlah identitas dan baris keluaran secara terpisah di `recipe.service.ts:270`–`:273`.
  fix: Tunjukkan satu hitungan filter untuk ALL dan penjumlahan hitungan batch untuk SELECTED. Gunakan jumlah identitas untuk membership dan jumlah baris keluaran untuk cap.

- id: F6
  severity: medium
  rule: T02, FQ07
  path: .agents/skills/export-csv/references/tests.md:28
  evidence: `print-report/references/backend.md:106`–`:113` pada versi dasar meminta tes 200 dengan success envelope dan 422 untuk mixed scope atau ID duplikat di tingkat route. Referensi baru menyebut respons sukses CSV dan 422 generik. Bagian frontend di baris 38 juga tidak membawa pemeriksaan path, metode, dan payload print dari `print-report/references/frontend.md:145` pada versi dasar.
  fix: Pulihkan kasus khusus route print. Cantumkan pemeriksaan panggilan transport print yang persis, beserta tes penolakan bentuk respons yang salah.

- id: F7
  severity: medium
  rule: L247
  path: .agents/skills/export-csv/references/table-report-core.md:42
  evidence: Urutan contract lock menyuruh commit setelah gate shared dan parity. `docs/ai-development-flow.md:333`–`:337` juga mewajibkan typecheck API dan web sebelum commit. Baris T1 di `references/plan-rows.md:9` masih memuat perintah itu.
  fix: Rujuk flow §6.2 langkah 4–5 untuk verifikasi dan commit, termasuk typecheck kedua aplikasi.

- id: F8
  severity: low
  rule: D04
  path: .agents/skills/export-csv/references/table-report-core.md:128
  evidence: Teks baru menyatakan raw SQL harus memakai `Prisma.sql` dan `Prisma.join`. Versi dasar `references/backend.md:61` juga mengizinkan `ANY(${ids}::text[])`. D04 di `backend-dev-flow/references/rules/data.md:62` memperlihatkan tagged template tanpa `Prisma.join`.
  fix: Rujuk D04 untuk parameterisasi. Sebutkan `Prisma.join` dan `ANY` sebagai opsi untuk daftar ID.

- id: F9
  severity: low
  rule: "-"
  path: .agents/skills/export-csv/references/tests.md:34
  evidence: Panduan menghapus perintah `NODE_ENV=test bun test --serial src/test/reports/` dari versi dasar. Penggantinya tetap serial, tetapi wrapper menambah timeout dan pola pengecualian migration melalui `apps/api/scripts/test-parallel.ts:42` dan `:84`–`:85`.
  fix: Pertahankan perintah asli, atau catat penggantian perintah sebagai keputusan yang disetujui.

- id: F10
  severity: low
  rule: "-"
  path: .agents/skills/export-csv/references/reference-implementations.md:21
  evidence: Pointer menamai bagian `Legacy`. Judul bagian di `references/backend.md:85` adalah `Legacy GET /export and GET /export/print`.
  fix: Gunakan judul bagian yang tepat.

- id: F11
  severity: low
  rule: "-"
  path: .agents/skills/export-csv/references/table-report-core.md:29
  evidence: Pointer menisbatkan semua status dan pesan ke `src/lib/table-report.ts`. File itu hanya mendefinisikan batas baris dan konflik pilihan. `docs/modules/table-reports.md:134` memiliki daftar status, termasuk 401.
  fix: Rujuk bagian Errors and verification untuk daftar status. Rujuk helper hanya untuk batas baris dan membership.

- id: F12
  severity: low
  rule: "-"
  path: .agents/skills/export-csv/references/backend.md:75
  evidence: Tabel Limits mengulang tiga batas bersama dari `table-report-core.md:19`–`:21`. Hanya catatan konstanta modul yang khusus CSV.
  fix: Rujuk bagian Contract untuk batas bersama. Pertahankan catatan konstanta modul di referensi CSV.

- id: F13
  severity: low
  rule: FD03
  path: .agents/skills/export-csv/references/table-report-core.md:166
  evidence: Satu kalimat meminta parsing request sebelum panggilan dan parsing response setelah panggilan. Kedua tindakan terjadi pada waktu berbeda. Instruksi kedua juga perlu menyebut print karena endpoint CSV mengembalikan `Blob`.
  fix: Gunakan dua kalimat perintah. Batasi parsing response pada layanan print.

Coverage: Seluruh diff c4a pada `9826d9023678392a87af502f8c237de577b16a38`, mencakup tujuh file `export-csv` pada daftar slice. Saya memeriksa Writing standard di `AGENTS.md`, bagian Brief, Design, Decisions, dan Ledger pada plan mini, serta audit §B C1–C30. Saya membandingkan panduan `print-report` sebelum dan sesudah, rujukan lintas track, flow §2 dan §6.2, indeks lesson, serta sumber route, service, hook, dan tes yang terkait.

Limitations: `origin/main` tidak terbaca untuk verifikasi posisi tim. Commit dan seluruh diff slice tersedia. Saya tidak menjalankan tes atau gate sesuai instruksi.

## Dispositions

F1: accepted — `table-report-core.md` route example adds `limitReports` (module report limiter, S15) on `/report/csv`; the print route comment says it uses the same limiter.
F2: accepted — the action hook example passes `print: printTableReportInHost` with a pointer to `print-report` → Host flow (L057). Option name checked in `use-table-report-actions.ts`.
F3: accepted — the SELECTED `GenericReportActions` example is wrapped in `<Can>` with the same key as ALL.
F4: accepted — contract-lock step 2 names only `*:export` for a report; a document print key is a `print-report` item. The Contract table permission row restores the base wording (report: read key or `*:export`; document print: `print-report`).
F5: accepted — the service sketch says ALL counts once, SELECTED counts per 1,000-id batch and sums; the cap uses output rows and membership uses matched identities (`recipe.service.ts` keeps both).
F6: accepted — `tests.md` restores: print 200 with the `sendSuccess` envelope, 422 for mixed scope or duplicate ids, 413 before validation, and the exact print transport call (path, method, parsed body) with a bad-shape test.
F7: accepted — contract-lock step 3 points to flow §6.2 steps 4–5 and lists the API and web typecheck (L247).
F8: accepted — Raw SQL bullet: tagged template per D04 with `Prisma.sql`, `Prisma.join`, or `ANY(${ids}::text[])`.
F9: rejected — step 1 review (G12, approved slice s3 round 7) made `bun run --cwd apps/api test <path>` the canonical scoped command; `scripts/test-parallel.ts` runs a path argument as one serial run with the package timeout (`backend-testing` → Run, L029). No rule is lost.
F10: accepted — pointer uses the exact heading `Legacy GET /export and GET /export/print`.
F11: accepted — status list points to `docs/modules/table-reports.md` → Errors and verification; `src/lib/table-report.ts` is named only for the cap and membership helpers; 401 added.
F12: accepted — `export-csv/references/backend.md` Limits table replaced by a pointer to the core Contract plus the legacy module-constant note.
F13: accepted — split into two instructions; response parsing is limited to the print service (the CSV service returns a `Blob`).
