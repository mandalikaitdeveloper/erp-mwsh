# DESIGN review — back-merge main #730 into staging, slice p2, round 7

Reviewer: codex:gpt-6.2-sol, effort high, `codex exec -s read-only` (user choice, 2026-12-04; cap lifted by the user)
Reviewed commit: 5b947d506 (delta 474a4470e..5b947d506) · Fix commit: e633a725a
Prompt: /tmp/skills-compaction/t4-prompt-p2-r7.txt · Files: /tmp/skills-compaction/t4-p2.txt

## Reviewer output

Verdict: REVISE
Summary: [Certain] Panduan laporan masih memberi instruksi yang bertentangan tentang batching. Plan mini menambah tugas keempat, tetapi dependensi review QA masih menunjuk ke T2. Beberapa perbaikan tata tulis juga belum tuntas.

Findings:
- id: F1
  severity: medium
  rule: L392, C05
  location: .agents/skills/export-csv/references/table-report-core.md:137
  problem: L392 mewajibkan jumlah statement tetap. Katalog C05 di `typescript-code.md:185–187` masih memberi batch 1.000 ID supplier sebagai contoh. `reference-implementations.md:11` masih menunjuk implementasi itu sebagai contoh untuk disalin. `supplier.service.ts:281–296` menjalankan count dan pembacaan per batch.
  fix: Pertahankan C05 untuk kerja paralel umum. Tandai batching supplier sebagai perilaku lama pada kedua rujukan. Arahkan laporan baru ke L392.
- id: F2
  severity: medium
  rule: D04, D09, L392
  location: .agents/skills/export-csv/references/table-report-core.md:136
  problem: Baris 119 dan 136 mewajibkan `ANY(...)`. Baris 141–142 masih mengizinkan `Prisma.join` atau mencontohkan `text[]`. Kontrak di `packages/shared/src/report/report.schema.ts:9` juga menerima ID numerik.
  fix: Wajibkan satu statement set-based per tahap. Jadikan `ANY` contoh dengan tipe array yang sesuai kolom. Pertahankan opsi parameterisasi D04.
- id: F3
  severity: medium
  rule: Flow §2, docs/team.md → Plan mini author
  location: docs/plans/2026-12-04-backmerge-main-730.md:34
  problem: T4 membuat plan mini Fast berisi empat tugas. Flow baris 179 dan 184 membatasi plan mini hingga tiga tugas. Persetujuan perubahan scope di baris 40 tidak mencatat pengecualian atas batas tersebut.
  fix: Gabungkan pekerjaan ARC menjadi maksimal tiga tugas keseluruhan tanpa menghapus verifikasi T4. Pertahankan jejak perubahan scope di Execution Context.
- id: F4
  severity: medium
  rule: docs/team.md → Review rules
  location: docs/plans/2026-12-04-backmerge-main-730.md:35
  problem: Review akhir QA hanya bergantung pada T2. T4 juga bergantung pada T2, sehingga dependensi mengizinkan QA meninjau sebelum perbaikan dan verifikasi T4 selesai.
  fix: Jadikan perbaikan dan verifikasi T4 sebagai prasyarat review akhir QA.
- id: F5
  severity: medium
  rule: Flow §5
  location: docs/plans/2026-12-04-backmerge-main-730.md:40
  problem: Brief baris 12–13 mengecualikan perubahan di luar daftar path lama. T4 memasukkan `scripts/`, tetapi perubahan scope tidak memperbarui pengecualian itu atau membatasi perubahan skrip pada 46 temuan.
  fix: Perbarui batas scope di Brief. Kaitkan setiap perubahan skrip dengan temuan r1–r3 yang disetujui.
- id: F6
  severity: medium
  rule: Flow §2.0.1 item 5
  location: .agents/skills/branch-finish/SKILL.md:80
  problem: Langkah scan meminta fetch lalu menghitung merge base tanpa mensyaratkan fetch berhasil. `base-branch.test.ts:25–27` mengonfirmasi fallback ke `origin/main` saat `origin/staging` tidak tersedia. Perintah inline di `backend-security-review/SKILL.md:29–30` memiliki celah yang sama.
  fix: Pada kedua langkah, hentikan scan jika fetch atau pencarian merge base gagal. Gunakan ref PR yang diwajibkan, dengan pemeriksaan yang sama seperti skrip `backend-verify`.
- id: F7
  severity: low
  rule: Flow §2.0.1 item 5, L147
  location: .agents/skills/backend-verify/SKILL.md:68
  problem: Pecahan instruksi menempatkan L147 pada fetch. Aturan di `docs/lessons/README.md:177` mengatur argumen `--base` untuk scan. Flow baris 138 juga menyebut exit 2, sedangkan skrip backend keluar dengan 1 pada kegagalan penentuan base.
  fix: Pindahkan sitasi L147 ke instruksi scan. Sesuaikan flow dengan exit 1 yang dipakai skrip backend pada baris 290–295.
- id: F8
  severity: low
  rule: S11, Writing standard §8
  location: .agents/skills/backend-dev-flow/references/rules/security.md:156
  problem: `Then write the effect` tidak menyebut syarat penulisan. `reject.service.ts:249–254` mengembalikan hasil replay sebelum penulisan jika pemeriksaan ulang menemukan transaksi sebelumnya.
  fix: Pertahankan dua kalimat. Nyatakan bahwa penulisan berjalan hanya jika pemeriksaan ulang tidak menemukan replay.
- id: F9
  severity: low
  rule: Writing standard §§7, 18
  location: AGENTS.md:194
  problem: Temuan r3 F3 masih terbuka. Kalimat `Any of these triggers rules it out` beserta daftarnya memuat 46 kata. Ukuran file saat ini 32.765 byte.
  fix: Buat daftar ringkas `Fast exclusions` dalam bentuk butir. Pertahankan semua pemicu dan batas 32.768 byte.
- id: F10
  severity: low
  rule: Writing standard §7, FS01
  location: .agents/skills/frontend-security-review/SKILL.md:52
  problem: Kalimat tiga lapisan izin memuat 29 kata meski setiap ekspresi kode dihitung sebagai satu kata.
  fix: Tulis aturan cakupan dalam satu kalimat pendek. Daftarkan ketiga lapisan sebagai butir dan pertahankan rujukan pengecualian.
- id: F11
  severity: low
  rule: Writing standard §8
  location: .agents/skills/branch-finish/SKILL.md:43
  problem: Instruksi hotfix masih menyatukan fetch dan pemeriksaan ref. Flow §2.0.2 item 4 menetapkan keduanya sebagai langkah berurutan.
  fix: Tulis satu perintah untuk fetch dan satu perintah untuk memeriksa ref. Pertahankan syarat keluar sukses sebelum dua pemeriksaan berikutnya.
- id: F12
  severity: low
  rule: Writing standard §§6, 8
  location: .agents/skills/branch-finish/SKILL.md:225
  problem: Instruksi `When it applies, ask once ...` melebihi 20 kata. Kalimat itu memuat kondisi tracking, waktu laporan kesiapan, dan urutan sebelum push.
  fix: Pisahkan kondisi yang memicu pertanyaan dari instruksi kapan pertanyaan diajukan. Pertahankan urutan commit baris `cleanup` sebelum push.
- id: F13
  severity: low
  rule: Writing standard §8
  location: .agents/skills/branch-finish/SKILL.md:249
  problem: Bagian F8 tentang larangan push belum diperbaiki. Satu butir masih menggabungkan larangan push ke cabang utama dan larangan force-push ke cabang bersama.
  fix: Tulis kedua larangan sebagai butir terpisah.
- id: F14
  severity: low
  rule: github-tracking → PR opened
  location: .agents/skills/branch-finish/SKILL.md:186
  problem: Paragraf baru menyatakan isi PR berakhir dengan `Closes #<issue>`. Baris 212 mewajibkan baris atribusi di akhir. Frasa `every issue` juga menghilangkan batas *track issue* pada aturan sumber.
  fix: Letakkan `Closes #<issue>` untuk setiap *track issue* yang selesai di atas atribusi. Tambahkan milestone hanya jika tersedia.
- id: F15
  severity: low
  rule: Writing standard §§6, 8
  location: docs/plans/2026-12-04-backmerge-main-730.md:40
  problem: Catatan perubahan scope menggabungkan tiga tindakan berurutan dalam satu kalimat, yaitu memperbaiki temuan, melanjutkan review, dan membuka PR.
  fix: Pisahkan ketiga tindakan. Pertahankan persetujuan pengguna untuk review setelah batas ronde dan target PR `staging`.

## Dispositions

| Finding | Disposition |
|---|---|
| F1 | fixed in e633a725a |
| F2 | fixed in e633a725a |
| F3 | fixed in e633a725a |
| F4 | fixed in e633a725a |
| F5 | fixed in e633a725a |
| F6 | fixed in e633a725a |
| F7 | fixed in e633a725a |
| F8 | fixed in e633a725a |
| F9 | fixed in e633a725a |
| F10 | fixed in e633a725a |
| F11 | fixed in e633a725a |
| F12 | fixed in e633a725a |
| F13 | fixed in e633a725a |
| F14 | fixed in e633a725a |
| F15 | fixed in e633a725a |

Candidate lessons: none new; each finding was text or a script gap that this review caught.
