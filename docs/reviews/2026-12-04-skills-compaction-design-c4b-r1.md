# DESIGN review c4b, round 1

Reviewed commit: 9826d9023678392a87af502f8c237de577b16a38 · Reviewer: codex-cli 0.172.0, gpt-6.2-sol, effort high, read-only · Author: claude-opus-5.5 with forks

Slice files:

- .agents/skills/print-report/SKILL.md
- .agents/skills/print-report/references/backend.md
- .agents/skills/print-report/references/frontend.md
- .agents/skills/print-report/references/implementations.md

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Semua rujukan baru di slice c4b dapat dibuka. Pemadatan mengubah opsi izin cetak dan mengurangi cakupan uji yang diwajibkan. Contoh hook bersama juga bertentangan dengan L057 dan FA04.

Findings:

- id: F1
  severity: medium
  rule: S01, S18
  path: .agents/skills/export-csv/references/table-report-core.md:87
  evidence: `0387f9325:.agents/skills/print-report/SKILL.md:56` mengizinkan key baca dataset atau key `*:export` khusus. Owner baru membatasi `*:export` ke CSV dan menetapkan “Print keeps the read key.” `docs/modules/table-reports.md:5` mendokumentasikan endpoint yang sudah ada. Keputusan C3 mengizinkan konsolidasi tanpa perubahan aturan.
  fix: Pertahankan pilihan key pada aturan bersama. Catat key baca sebagai pola endpoint cetak yang sudah ada. Minta keputusan pengguna jika kebijakan izin cetak akan berubah.

- id: F2
  severity: medium
  rule: L057
  path: .agents/skills/export-csv/references/table-report-core.md:183
  evidence: Contoh bersama memanggil `useActionTableReport` tanpa opsi `print`. `apps/web/src/hooks/use-table-report-actions.ts:10` memakai `printTableReport` sebagai default. `.agents/skills/print-report/references/frontend.md:27` mewajibkan host untuk cetak baru dan yang diubah.
  fix: Tambahkan `print: printTableReportInHost` pada contoh bersama. Rujuk bagian Host flow untuk perilaku popup lama.

- id: F3
  severity: medium
  rule: FA04, L191
  path: .agents/skills/print-report/SKILL.md:68
  evidence: Panduan menetapkan `components/<x>-print.ts` sebagai lokasi renderer yang dipakai contoh hook bersama. Contoh supplier mengimpor renderer dari `components/` di `apps/web/src/features/suppliers/use.supplier.ts:5`. FA04 mewajibkan renderer yang diimpor hook berada di root fitur.
  fix: Rujuk FA04 untuk lokasi renderer. Gunakan root fitur pada contoh hook bersama dan tandai impor supplier sebagai penyimpangan lama.

- id: F4
  severity: medium
  rule: T01, T02, S06
  path: .agents/skills/export-csv/references/tests.md:15
  evidence: `0387f9325:.agents/skills/print-report/SKILL.md:76` dan `:102` meminta uji proyeksi kolom dan 413 sebelum validasi. Referensi backend lama di `:108` juga meminta urutan ALL, 409 untuk ID usang, dan envelope 200. Owner baru hanya menyatakan urutan untuk SELECTED dan 409 untuk ID di luar filter. Uji proyeksi hanya mencakup penolakan 400. Kasus 200 hanya menjelaskan respons CSV, dan kasus 413 tidak menguji prioritas terhadap validasi.
  fix: Pulihkan kasus urutan ALL, ID hilang dan di luar filter, serta proyeksi campuran kolom berizin dan terlarang. Tambahkan uji envelope 200 untuk cetak dan payload terlalu besar yang juga gagal validasi.

- id: F5
  severity: medium
  rule: T04
  path: .agents/skills/export-csv/references/tests.md:20
  evidence: Rujukan baru `print-report/references/backend.md:31` mewariskan saran memakai spy pada `count`. T04 di `.agents/skills/backend-dev-flow/references/rules/testing.md:43` membatasi `spyOn` ke I/O eksternal dan melarang spy pada Prisma. Uji yang dirujuk memakai 50.001 baris di database uji.
  fix: Arahkan kasus batas ke uji database nyata di `apps/api/src/test/reports/master-reports.service.test.ts:30`.

- id: F6
  severity: low
  rule: DS-P01
  path: .agents/skills/print-report/references/implementations.md:21
  evidence: Baris lama `0387f9325:.agents/skills/print-report/references/implementations.md:22` mewajibkan CSS builder cetak yang disebut tetap di `print-report.ts`. Baris gabungan hanya mewajibkan migrasi builder. Bagian Print layout rules menjelaskan lokasi warna literal dan batas palette gate, tanpa menyebut aturan lokasi CSS builder.
  fix: Simpan aturan lokasi CSS builder di Print layout rules. Rujuk bagian itu dari tabel penyimpangan.

- id: F7
  severity: low
  rule: "-"
  path: .agents/skills/print-report/SKILL.md:44
  evidence: Kalimat yang diawali “The request, the response” berisi 27 kata. `AGENTS.md:66` membatasi kalimat deskriptif hingga 25 kata.
  fix: Pecah kalimat atau ganti daftar dengan rujukan singkat ke bagian Contract, Backend, Frontend, dan Tests.

Coverage: Seluruh diff c4b round 1 dan empat file `print-report` pada commit `9826d9023678392a87af502f8c237de577b16a38`. Saya memeriksa Brief, Design, Decisions, dan Ledger pada plan mini, serta audit §B C1–C30. Pemeriksaan rujukan mencakup `table-report-core.md`, `tests.md`, `cross-track-common.md`, standar penulisan, flow §2, §6.2, dan §7, serta aturan dan contoh implementasi yang dikutip.

Limitations: `team:whoami` tidak dapat membaca `origin/main`. Commit, diff, dan file tujuan rujukan tersedia secara lokal. Tidak ada file yang diubah. Tes dan gate tidak dijalankan.

## Dispositions

F1: accepted — "Print keeps the read key" removed. The core keeps the base rule (report: read key or a dedicated `*:export` key) and notes that most existing print routes use the read key.
F2: accepted — same fix as c4a F2: `print: printTableReportInHost` in the shared hook example.
F3: accepted — `print-report` SKILL renderer row points to FA04; `references/frontend.md` → Renderer puts a renderer that a hook imports at the feature root (L191); the supplier import from `components/` is listed as legacy drift in `references/implementations.md`.
F4: accepted — `export-csv/references/tests.md` restores ALL order, gone or outside-filter ids → 409, mixed permitted/forbidden column projection, print 200 envelope, and 413 for a body that would also fail validation.
F5: accepted — the cap test uses real rows in the test database (`master-reports.service.test.ts`, "preflights final emitted rows"); the spy-on-`count` advice is removed (T04).
F6: accepted — `print-report/references/frontend.md` → Print layout rules: print CSS builders live in `src/lib/utils/print-report.ts`; the drift row points there.
F7: accepted — the 27-word sentence is replaced by a 14-word sentence plus the pointer.
