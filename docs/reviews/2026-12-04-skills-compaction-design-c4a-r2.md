# DESIGN review c4a, round 2 (delta)

Reviewed commit: ae2a8a740eb151cce0ae3f8265bdab60a6f3e8f0 · Reviewer: codex-cli 0.172.0, gpt-6.2-sol, effort high, read-only · Author: claude-opus-5.5 with forks

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Delta putaran kedua memulihkan panduan limiter, print host, dan kasus tes print. Satu temuan medium tersisa karena contoh route dapat menerapkan izin CSV ke print.

Findings:
- id: F1
  severity: medium
  rule: S01
  path: .agents/skills/export-csv/references/table-report-core.md:86
  evidence: Contoh print memakai “same middleware” setelah contoh CSV menawarkan `*:export`. `docs/modules/table-reports.md:11`–`:23` memakai key baca untuk semua route print yang terdaftar. Pada FG issuance, `issuance.route.ts:22`–`:33` memakai key baca untuk print dan key ekspor untuk CSV.
  fix: Tulis `requirePerm` secara terpisah pada kedua contoh. Gunakan key baca untuk print dan tunjukkan opsi key ekspor pada CSV. Rujuk kontrak dataset jika izinnya berbeda.
- id: F2
  severity: low
  rule: S18
  path: .agents/skills/export-csv/references/table-report-core.md:118
  evidence: Delta menghapus argumen pada `assertSelectedMembership(selected, [])` saat hitungan identitas tidak cocok. Pemeriksaan itu berjalan sebelum pemuatan baris, sehingga `foundIds` belum tersedia. `supplier.service.ts:273`–`:285` masih menunjukkan kedua pemanggilan secara lengkap.
  fix: Pulihkan argumen `selected, []` untuk pemeriksaan awal. Tulis `assertReportSize(outputRowCount)` agar contoh menunjukkan nilai yang diterima helper.
- id: F3
  severity: low
  rule: D04
  path: .agents/skills/export-csv/references/table-report-core.md:134
  evidence: Kalimat baru menempatkan `Prisma.join` dan `ANY(...)` sebagai alternatif tagged template. D04 di `backend-dev-flow/references/rules/data.md:68`–`:73` menunjukkan bahwa keduanya digunakan di dalam SQL terparameterisasi.
  fix: Rujuk D04 untuk tagged template. Sebutkan `Prisma.join` dan `ANY` sebagai dua cara mengikat daftar ID di dalam template.
- id: F4
  severity: low
  rule: "-"
  path: .agents/skills/export-csv/references/table-report-core.md:29
  evidence: Pointer menyebut bagian “Errors and verification” sebagai sumber daftar status dan pesan. Bagian itu tidak memuat 200 atau teks untuk kolom yang tidak diizinkan. Entri 401 baru juga hanya menyebut token yang hilang atau kedaluwarsa, sedangkan `docs/modules/table-reports.md:139` mencakup autentikasi tidak valid.
  fix: Lengkapi daftar di bagian “Errors and verification”. Gunakan pointer dari referensi bersama dan pertahankan rujukan helper untuk pemeriksaan batas dan keanggotaan.
- id: F5
  severity: low
  rule: "-"
  path: .agents/skills/export-csv/references/table-report-core.md:25
  evidence: Pointer `print-report → Print permission key` menyebut nama baris tabel. Bagian yang memuat aturan itu berjudul “2. Shared contract, backend, and frontend” di `print-report/SKILL.md:42`.
  fix: Sebutkan bagian §2 dan nama baris “Print permission key”.
- id: F6
  severity: low
  rule: L247
  path: .agents/skills/export-csv/references/table-report-core.md:45
  evidence: “Verify and commit” menggabungkan dua instruksi berurutan dalam satu kalimat. Flow §6.2 memisahkan verifikasi dan commit pada langkah 4 dan 5.
  fix: Pisahkan instruksi verifikasi dan commit. Pertahankan perintah typecheck dan instruksi pencatatan SHA.
- id: F7
  severity: low
  rule: "-"
  path: .agents/skills/export-csv/references/tests.md:20
  evidence: Instruksi untuk memakai baris nyata dan larangan memakai spy pada Prisma ada dalam satu kalimat. Paragraf kasus route di baris 29–32 memuat 54 kata, dengan setiap potongan kode dihitung sebagai satu kata.
  fix: Pisahkan dua instruksi penyiapan tes. Susun kasus route sebagai daftar pendek per status.

Coverage: Delta `9826d902…ae2a8a740` untuk c4a mencakup empat file dalam `export-csv/references/`. Saya memeriksa disposisi F1–F13 putaran pertama, Writing standard di `AGENTS.md`, Brief, Design, Decisions, dan Ledger pada plan mini, serta audit §B C1–C30. Saya menelusuri bagian terkait di `print-report`, flow §6.2, kontrak table report, katalog aturan, indeks lesson, serta route, service, hook, dan tes rujukan.
Limitations: `origin/main` tidak terjangkau untuk verifikasi posisi tim. Bukti lokal untuk review tersedia. Tes dan gate tidak dijalankan sesuai instruksi.

## Dispositions

F1: accepted — `table-report-core.md` route example writes `requirePerm` on both routes: CSV takes the read key or the dataset `*:export` key; print takes the dataset read key (`docs/modules/table-reports.md`).
F2: accepted — service comment step 3 reads `assertReportSize(outputRowCount)` and `assertSelectedMembership(selected, [])`, as `supplier.service.ts` does.
F3: accepted — Raw SQL bullet: tagged template per D04; inside it, bind an id list with `Prisma.join` or `ANY(...)`.
F4: accepted — status list replaced by a pointer to `docs/modules/table-reports.md` → Errors and verification (owner, includes invalid auth for 401); only the 200 body and the no-permitted-column text stay.
F5: accepted — pointer reads `print-report` §2 → Print permission key row.
F6: accepted — contract-lock step 3 (verify, flow §6.2 step 4) and step 4 (commit, step 5) split.
F7: accepted — `tests.md` service case 3 split into two sentences; route cases are a short list per status.
