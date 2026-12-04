# DESIGN review — back-merge main #730 into staging, slice q2, round 8

Reviewer: codex:gpt-6.2-sol, effort high, `codex exec -s read-only` (user choice, 2026-12-04; cap lifted by the user)
Reviewed commit: 9c2969348 (delta 5b947d506..9c2969348) · Fix commit: b2db98a90
Prompt: /tmp/skills-compaction/r8-prompt-q2.txt · Files: /tmp/skills-compaction/r8-q2.txt

## Reviewer output

Verdict: REVISE
Summary: [Certain] Plan kini memuat tiga tugas dan menempatkan review QA setelah T2. Pemeriksaan basis Git di `branch-finish` dan bukti verifikasi T2 masih perlu diperbaiki. Tes tidak dijalankan.

Findings:
- id: F1
  severity: medium
  rule: Flow §2.0.1 butir 5
  location: .agents/skills/branch-finish/SKILL.md:81
  problem: F6 putaran 7 slice p2 masih terbuka. `--require` hanya memeriksa keberadaan ref lokal, sehingga scan dapat memakai `origin/staging` lama setelah fetch gagal. Tes refspec di `backend-verify.test.ts:25–46` juga menunjukkan mengapa fetch perlu menargetkan remote-tracking ref secara eksplisit.
  fix: Fetch ref basis PR dengan refspec eksplisit. Rangkai fetch, validasi ref, `git merge-base`, dan scan dengan `&&`.
- id: F2
  severity: low
  rule: Flow §2.0.2 butir 4
  location: .agents/skills/branch-finish/SKILL.md:43
  problem: Instruksi baru hanya menyebut syarat exit `0` untuk pemeriksaan ref. Flow baris 159–162 mewajibkan fetch dan pemeriksaan ref berhasil sebelum dua pemeriksaan riwayat dijalankan. Ref lokal lama dapat lolos setelah fetch gagal.
  fix: Nyatakan syarat exit `0` untuk fetch dalam kalimat tersendiri. Pertahankan syarat exit `0` untuk pemeriksaan ref dan kedua pemeriksaan riwayat.
- id: F3
  severity: medium
  rule: Flow §7
  location: docs/plans/2026-12-04-backmerge-main-730.md:35
  problem: T2 mewarisi semua pemeriksaan T1, termasuk `lessons.ts merge-check` tanpa ref. Skrip memakai `MERGE_HEAD` secara default dan keluar dengan kode `2` jika merge base tidak tersedia (`lessons.ts:431–436`). Ledger T2 baris 69 mencatat `lessons.ts check` saja.
  fix: Batasi `merge-check` tanpa argumen pada tahap merge T1. Tulis daftar pemeriksaan pascamerge T2 secara eksplisit dan cocokkan ledger dengan daftar itu.
- id: F4
  severity: low
  rule: feature-plan → Task rules
  location: docs/plans/2026-12-04-backmerge-main-730.md:35
  problem: Kolom `Files` masih memakai `and their tests`. F8 putaran 7 slice p4 meminta path tes yang pasti. Contohnya, tes `scripts/base-branch.ts` berada di `scripts/__tests__/base-branch.test.ts`.
  fix: Cantumkan path setiap tes yang termasuk dalam T2.
- id: F5
  severity: low
  rule: Flow §7
  location: docs/plans/2026-12-04-backmerge-main-730.md:34
  problem: Pemeriksaan ID masih menyingkat pemanggilan kedua menjadi `… origin/main` dan tidak menetapkan validasi ref yang diminta pada F8 putaran 7 slice p3. `ids.py:5–12` mengabaikan status gagal Git. Syarat `before>0` menutup kasus basis kosong, tetapi pembacaan sebagian masih dapat menghasilkan angka positif.
  fix: Tulis kedua perintah secara lengkap. Validasi kedua ref dan buat probe berhenti jika `git ls-tree` atau `git show` gagal. Pertahankan syarat `before>0` dan `lost=0`.
- id: F6
  severity: low
  rule: Flow §2.0.1, L329
  location: docs/plans/2026-12-04-backmerge-main-730.md:34
  problem: Penulisan ulang T1 menghapus pemeriksaan `git grep -n 'merge-base origin/main' .agents` beserta hasil yang diharapkan. Design butir 4 masih mewajibkan pemeriksaan basis `origin/main` yang usang.
  fix: Pulihkan pemeriksaan tersebut atau cantumkan pemeriksaan pengganti yang menguji kondisi yang sama. Catat hasilnya di ledger.
- id: F7
  severity: low
  rule: D04
  location: .agents/skills/export-csv/references/table-report-core.md:142
  problem: Frasa `with the array type of the id column` dapat terbaca sebagai syarat untuk kedua opsi. Contoh D04 di `data.md:71–73` memakai `Prisma.join` sebagai daftar parameter skalar dalam `IN`.
  fix: Pisahkan opsi parameterisasi dari syarat tipe array. Terapkan syarat tipe array secara eksplisit pada `ANY(...)`.
- id: F8
  severity: low
  rule: Writing standard §8
  location: .agents/skills/export-csv/references/reference-implementations.md:11
  problem: Kalimat baru menggabungkan dua instruksi, `Do not copy its Promise.all id chunks` dan `use set-based statements`.
  fix: Gunakan satu instruksi untuk memakai statement set-based sesuai L392. Jelaskan batching supplier sebagai perilaku lama dalam kalimat terpisah.
- id: F9
  severity: low
  rule: Writing standard §7
  location: docs/plans/2026-12-04-backmerge-main-730.md:73
  problem: Kalimat hasil verifikasi memuat 30 kata walaupun setiap potongan kode dihitung sebagai satu kata. Batas deskriptifnya 25 kata.
  fix: Tulis hasil sebagai butir pendek atau rujuk baris `verify | T2` yang sudah memuat hasilnya.

## Dispositions

| Finding | Disposition |
|---|---|
| F1 | fixed in b2db98a90 |
| F2 | fixed in b2db98a90 |
| F3 | fixed in b2db98a90 |
| F4 | fixed in b2db98a90 |
| F5 | fixed in b2db98a90 |
| F6 | fixed in b2db98a90 |
| F7 | fixed in b2db98a90 |
| F8 | fixed in b2db98a90 |
| F9 | fixed in b2db98a90 |

Candidate lessons: see the plan's Lessons line.
