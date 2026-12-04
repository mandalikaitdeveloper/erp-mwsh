# DESIGN review — back-merge main #730 into staging, slice s3, round 9

Reviewer: codex:gpt-6.2-sol, effort high, `codex exec -s read-only` (user choice, 2026-12-04; cap lifted by the user)
Reviewed commit: f085ac01e (delta 9c2969348..f085ac01e) · Fix commit: a54dba91e
Prompt: /tmp/skills-compaction/r9-prompt-s3.txt · Files: /tmp/skills-compaction/r9-s3.txt

## Reviewer output

Verdict: REVISE
Summary: [Certain] Delta `f085ac01e` masih memungkinkan centang GitHub tertimpa, pesan validasi hilang, dan pemeriksaan ID memakai ref yang salah. Saya memeriksa delapan file slice s3 dan catatan ronde 8 tanpa menjalankan tes.

Findings:

- id: F1
  severity: medium
  rule: Flow §6.1, GitHub tracking → Task committed
  location: .agents/skills/feature-execute/SKILL.md:112
  problem: Langkah 9 masih menyuruh setiap pelaksana menjalankan `issue tick`. Pengecualiannya hanya menyebut worker pipeline, sedangkan plan mini dua track berjalan `inline`. `github-tracking/SKILL.md:48` memberi tugas itu kepada penulis plan. `branch-finish/SKILL.md:105` juga masih mencentang gate dari tiap track. Semua centang itu membaca dan mengganti isi issue yang sama melalui `gh.ts:335–346`.
  fix: Minta kedua track melaporkan ID tugas kepada penulis plan mini. Tetapkan penulis sebagai satu-satunya pelaksana centang tugas dan gate pada issue bersama. Centang gate setelah kedua track menutup gate terkait.

- id: F2
  severity: medium
  rule: FF06
  location: .agents/skills/frontend-forms/references/server-errors-and-dialogs.md:76
  problem: Contoh menjanjikan pengumpulan semua pesan formulir, tetapi `hiddenFieldMessage` berhenti pada kecocokan pertama. Jika dua detail valid memakai path `supplier_id`, hanya pesan pertama yang terlihat. `error.ts:88–98` meneruskan keduanya ke `setError` karena path itu valid, sehingga callback `onUnmappedIssue` tidak menangkap pesan kedua.
  fix: Kembalikan semua pesan dari field tersembunyi. Gabungkan pesan itu dengan pesan dari `onUnmappedIssue` sebelum memanggil `setServerError`.

- id: F3
  severity: medium
  rule: L434
  location: docs/plans/2026-12-04-backmerge-main-730.md:34
  problem: T1 memakai `origin/staging` dan `origin/main` dalam bentuk singkat. T2 memakai ulang kedua perintah itu. `ids.py:11–15` memvalidasi dan membaca nama yang sama, sehingga tag atau branch lokal bernama sama bisa lolos. Pemeriksaan bisa menghasilkan `before>0` dan `lost=0` untuk commit yang salah.
  fix: Jalankan pemeriksaan terhadap SHA kedua parent merge. Jika pemeriksaan memang membandingkan tip remote terkini, fetch dengan refspec eksplisit dan gunakan `refs/remotes/origin/staging` serta `refs/remotes/origin/main`.

- id: F4
  severity: low
  rule: Flow §7
  location: docs/plans/2026-12-04-backmerge-main-730.md:71
  problem: Ledger mencatat exit `0` untuk rangkaian T2 dan `git grep` dengan nol kecocokan. Perintah mentah pada baris 34 keluar dengan kode `1` saat tidak ada kecocokan. Rangkaian verifikasi belum menetapkan cara membedakan hasil itu dari kegagalan perintah.
  fix: Tetapkan kode `1` sebagai hasil lulus untuk pencarian tanpa kecocokan. Catat kode aktual `git grep` dan perlakukan kode lain yang menandakan kegagalan sebagai verifikasi gagal.

- id: F5
  severity: low
  rule: feature-plan → Task rules
  location: docs/plans/2026-12-04-backmerge-main-730.md:35
  problem: Kolom `Files` menggolongkan temuan r7 dan r8 sebagai *out of scope*. Catatan r8 q1–q4 menandai semua temuannya `fixed in b2db98a90`. Referensi itu tidak menetapkan path yang boleh diubah untuk perbaikan ronde tersebut.
  fix: Pisahkan temuan r1–r3 yang semula di luar lingkup dari perbaikan r7 dan r8. Cantumkan path atau folder yang dicakup T2.

- id: F6
  severity: low
  rule: D04
  location: .agents/skills/export-csv/references/table-report-core.md:142
  problem: Instruksi menyebut cast ke *id column type*, yaitu tipe skalar. Contoh `::text[]` memakai tipe array yang benar. `ANY(...)` memerlukan array.
  fix: Nyatakan bahwa nilai untuk `ANY(...)` harus di-cast ke tipe array dari tipe kolom ID. Pertahankan contoh `::text[]`.

- id: F7
  severity: low
  rule: Writing standard §§6, 8
  location: .agents/skills/github-tracking/SKILL.md:47
  problem: Kalimat yang diawali “First copy” berisi 25 kata saat setiap potongan kode dihitung sebagai satu kata. Kalimat itu memuat instruksi menyalin nomor untuk eksekusi pertama dan memakai ulang nomor saat melanjutkan pekerjaan.
  fix: Tulis satu kalimat untuk tiap kondisi. Batasi setiap kalimat prosedural hingga 20 kata.

- id: F8
  severity: low
  rule: Writing standard §8
  location: .agents/skills/frontend-forms/references/server-errors-and-dialogs.md:48
  problem: Komentar “Collect every form-level message, then show them together” memuat dua instruksi berurutan dalam satu kalimat.
  fix: Pisahkan instruksi pengumpulan pesan dari instruksi penampilannya.

## Dispositions

| Finding | Disposition |
|---|---|
| F1 | fixed in a54dba91e |
| F2 | fixed in a54dba91e |
| F3 | fixed in a54dba91e |
| F4 | fixed in a54dba91e |
| F5 | fixed in a54dba91e |
| F6 | fixed in a54dba91e |
| F7 | fixed in a54dba91e |
| F8 | fixed in a54dba91e |

Candidate lessons: s1 F1 extends L434 (exact ref through `show-ref --verify`); no new lesson.
