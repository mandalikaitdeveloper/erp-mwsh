# DESIGN review — back-merge main #730 into staging, slice q1, round 8

Reviewer: codex:gpt-6.2-sol, effort high, `codex exec -s read-only` (user choice, 2026-12-04; cap lifted by the user)
Reviewed commit: 9c2969348 (delta 5b947d506..9c2969348) · Fix commit: b2db98a90
Prompt: /tmp/skills-compaction/r8-prompt-q1.txt · Files: /tmp/skills-compaction/r8-q1.txt

## Reviewer output

Verdict: REVISE
Summary: [Certain] Pada `9c2969348`, beberapa resep masih bisa memakai ref lama, dan aturan executor serta hand-off masih bertentangan. Refspec backend dan penempatan L147 sudah diperbaiki. `team:whoami` mencoba fetch dan gagal. Pemeriksaan dilakukan tanpa menjalankan tes.

Findings:
- id: F1
  severity: medium
  rule: Flow §2.0.1 butir 5, L147
  location: docs/ai-development-flow.md:137
  problem: Temuan r7 p1 F1–F3 dan bagian backend dari p2 F6 masih terbuka. `--require` memeriksa keberadaan ref. Jika fetch gagal, ref lama tetap bisa lolos. Jika fetch berhasil pada clone yang hanya melacak `main`, `git fetch origin main staging` juga bisa membiarkan `origin/staging` tetap lama. Pola yang sama ada di `frontend-security-review/SKILL.md:35`, `frontend-verify/SKILL.md:66`, dan `backend-security-review/SKILL.md:29`. Panduan pemulihan di `backend-verify/SKILL.md:68` juga belum mensyaratkan fetch berhasil.
  fix: Gunakan refspec dengan tujuan eksplisit seperti di `backend-verify.ts:30`. Jadikan fetch yang berhasil syarat untuk menghitung merge base atau menjalankan diff dan scan.

- id: F2
  severity: medium
  rule: Flow §2.0.1 butir 5
  location: scripts/base-branch.ts:30
  problem: Mode `--require` memvalidasi dan mencetak `origin/staging` dalam bentuk singkat. Git mencari `refs/tags/origin/staging` dan `refs/heads/origin/staging` sebelum `refs/remotes/origin/staging`. Ref lokal yang bernama sama dapat lolos validasi dan menjadi basis diff. `backend-verify.ts:39` juga meneruskan nama singkat meski fetch memperbarui ref remote yang eksplisit.
  fix: Validasi dan teruskan `refs/remotes/origin/<branch>` secara lengkap. Tambahkan tes saat hanya ref lokal bernama sama yang tersedia.

- id: F3
  severity: medium
  rule: Flow §5, docs/team.md → Roster per position
  location: docs/ai-development-flow.md:335
  problem: Temuan r7 p3 F1 baru tertutup sebagian. Gate sudah berlaku per track, tetapi field fase berikutnya dinyatakan `PENDING` hanya sampai holder bertanya. `docs/team.md:228` mewajibkan status itu bertahan sampai holder menjawab. Kalimat baru juga berlaku untuk semua tier team, padahal plan mini dua track meminta kedua executor pada Plan stop di baris 323–324.
  fix: Batasi aturan roster per fase pada Standard dan Full. Pertahankan `PENDING` sampai holder memberi jawaban eksplisit.

- id: F4
  severity: medium
  rule: Flow §2, docs/team.md → Hand-offs
  location: docs/ai-development-flow.md:381
  problem: Baris baru memasukkan Standard dalam kasus dua track, sedangkan tabel tier di baris 182–183 menetapkan Standard satu track dan Full dua track. Baris itu juga memberi tugas merge kepada orchestrator tanpa syarat. `docs/team.md:199` membatasi orchestrator lintas track, dan baris 382 menetapkan `ARC` sebagai pemilik merge track PR.
  fix: Batasi kasus dua track dengan contract lock pada Full. Nyatakan kapan orchestrator menggabungkan track dan pertahankan kewenangan `ARC` di team mode.

- id: F5
  severity: medium
  rule: Flow §6.1, docs/team.md → Rules that change from solo
  location: docs/ai-development-flow.md:382
  problem: Pemisahan baris sudah mempertahankan Plan stop, transport `inline`, dan worktree per track. Aturan lama tentang branch `<branch>-be` dan `<branch>-fe` hilang dari kasus plan mini. `docs/team.md:430` mewajibkan kedua branch dimulai dari SHA plan yang disetujui jika kontrak tidak dikunci.
  fix: Cantumkan nama branch per track dan SHA plan yang disetujui sebagai titik awal. Pertahankan transport `inline`.

- id: F6
  severity: medium
  rule: Flow §7, lessons-learned → Merge two branches
  location: docs/plans/2026-12-04-backmerge-main-730.md:35
  problem: T2 mewarisi seluruh pemeriksaan T1, termasuk `merge-check` tanpa argumen. T2 berjalan setelah merge. `lessons.ts:431–436` memakai `MERGE_HEAD` secara default dan keluar dengan kode 2 saat ref itu tidak tersedia. Ledger T2 di baris 69 tidak mencatat `merge-check`.
  fix: Tempatkan `merge-check` pada T1 sebelum merge commit. Sebutkan pemeriksaan pascamerge T2 secara eksplisit dan catat hasilnya di ledger.

- id: F7
  severity: low
  rule: Flow §2.0.1, Flow §7
  location: docs/plans/2026-12-04-backmerge-main-730.md:34
  problem: Kolom verifikasi T1 menghapus pemeriksaan `git grep -n 'merge-base origin/main' .agents` beserta syarat bahwa hasilnya hanya mencakup teks hotfix. Pemeriksaan ID dan `check:workflow` yang tercantum tidak memeriksa pemilihan basis di contoh perintah.
  fix: Cantumkan kembali pemeriksaan resep basis PR untuk T1. Nyatakan bahwa resep cabang berbasis `staging` harus memakai basis `staging`.

- id: F8
  severity: low
  rule: Writing standard §7
  location: docs/ai-development-flow.md:292
  problem: Kalimat `In one message, the user approves …` memuat 28 kata saat setiap potongan kode dihitung sebagai satu kata. Batas deskriptifnya 25.
  fix: Pisahkan persetujuan plan dari pilihan executor. Pertahankan keduanya dalam satu pesan Plan stop.

- id: F9
  severity: low
  rule: FS01, Writing standard §18
  location: .agents/skills/frontend-security-review/SKILL.md:53
  problem: Tiga lapisan FS01 masih dirender sebagai teks dalam satu butir. Render Markdown lokal menunjukkan tanda hubung literal untuk ketiga lapisan karena indentasinya.
  fix: Gunakan daftar bersarang dengan indentasi yang sesuai. Pisahkan kalimat pengecualian dari daftar.

- id: F10
  severity: low
  rule: "-"
  location: .agents/skills/backend-verify/scripts/backend-verify.test.ts:29
  problem: Tes membuat direktori `bv-refspec-*` berisi dua repositori Git. Direktori itu tertinggal setiap kali tes selesai, termasuk jika assertion gagal.
  fix: Bersihkan direktori sementara melalui `finally` atau teardown tes.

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
| F10 | fixed in b2db98a90 |

Candidate lessons: see the plan's Lessons line.
