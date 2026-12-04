# DESIGN review — back-merge main #730 into staging, slice p1, round 7

Reviewer: codex:gpt-6.2-sol, effort high, `codex exec -s read-only` (user choice, 2026-12-04; cap lifted by the user)
Reviewed commit: 5b947d506 (delta 474a4470e..5b947d506) · Fix commit: e633a725a
Prompt: /tmp/skills-compaction/t4-prompt-p1-r7.txt · Files: /tmp/skills-compaction/t4-p1.txt

## Reviewer output

Verdict: REVISE
Summary: [Certain] Pemilihan basis PR masih dapat menghasilkan cakupan yang keliru, dan rencana belum menempatkan T4 sebelum review akhir. Default PR back-merge, filter issue tanpa milestone, dan pengecualian FS01 sudah sesuai.

Findings:
- id: F1
  severity: medium
  rule: Flow §2.0.1, butir 5
  location: .agents/skills/frontend-security-review/SKILL.md:35
  problem: Perintah fetch tidak menjadi syarat untuk diff di baris 36. Jika `origin/staging` tidak tersedia, `scripts/base-branch.ts:24` masih memilih `origin/main`.
  fix: Hentikan penetapan cakupan jika fetch atau validasi ref PR gagal. Untuk review baca-saja, gunakan diff berbasis staging dari penulis.
- id: F2
  severity: medium
  rule: Flow §2.0.1, butir 5
  location: .agents/skills/frontend-verify/SKILL.md:65
  problem: Langkah 7 masih menghitung basis scan dari helper yang dapat memilih `origin/main`. `--base` meneruskan hasil fallback itu ke scan. Perbaikan `verify-greps.ts` hanya berlaku pada langkah 6.
  fix: Hitung merge base dari ref PR yang sudah divalidasi. Hentikan langkah jika fetch atau perhitungan merge base gagal. Teruskan SHA yang valid ke scan.
- id: F3
  severity: medium
  rule: L329, Flow §2.0.1
  location: docs/ai-development-flow.md:135
  problem: Butir 5 masih menyuruh memakai helper yang dapat memilih `origin/main` saat basis staging hilang. Baris 138 juga menyatakan kedua skrip keluar dengan kode 2. Backend keluar dengan kode 1 di `backend-verify.ts:295`.
  fix: Wajibkan fetch berhasil dan validasi ref basis PR sebelum menghitung merge base. Nyatakan kode keluar tiap skrip dan kondisi yang memicunya.
- id: F4
  severity: medium
  rule: Flow §2.0.1, butir 3
  location: .agents/skills/frontend-verify/scripts/verify-greps.ts:174
  problem: Kedua skrip verifikasi memakai `prBase`. `scripts/base-branch.ts:15` memetakan `main` ke `main`, sedangkan `gh.ts:214` membuka back-merge ke `staging`. Verifikasi dari `main` yang sama dengan `origin/main` dapat memindai diff kosong.
  fix: Gunakan satu pemetaan basis PR untuk ketiga skrip. Tetapkan `main` ke `staging` untuk back-merge. Pertahankan pemilihan ref kebijakan tim.
- id: F5
  severity: medium
  rule: Flow §2.0.1, butir 5
  location: .agents/skills/backend-verify/scripts/backend-verify.ts:232
  problem: `git fetch origin staging` dapat berhasil tanpa memperbarui `origin/staging` jika konfigurasi fetch hanya melacak `main`. Baris 237 kemudian dapat memakai ref staging lama.
  fix: Fetch ref basis ke `refs/remotes/origin/<branch>` dengan refspec eksplisit. Uji alur dengan konfigurasi fetch yang hanya melacak `main`.
- id: F6
  severity: medium
  rule: Flow §5, Executor rule
  location: docs/ai-development-flow.md:377
  problem: Baris baru memasukkan plan mini ke aturan merge oleh `orchestrator`. Flow §5 baris 329 mewajibkan transport `inline`. Baris itu juga memperluas peer CODE review, yang disyaratkan `docs/team.md:382` pada Full.
  fix: Pisahkan aturan plan mini dari aturan `orchestrator`. Pertahankan worktree per track dan Plan stop untuk plan mini. Batasi peer CODE review wajib pada Full.
- id: F7
  severity: medium
  rule: Flow §2 dan §7
  location: docs/plans/2026-12-04-backmerge-main-730.md:34
  problem: T4 menjadi tugas keempat pada plan mini Fast, melebihi batas Flow §2 baris 184. T3 masih bergantung pada T2 saja, sehingga tabel mengizinkan review akhir sebelum T4 selesai.
  fix: Catat review QA sebagai gate setelah T4. Pertahankan maksimal tiga tugas jika tier tetap Fast.
- id: F8
  severity: low
  rule: Flow §7, template plan mini
  location: docs/plans/2026-12-04-backmerge-main-730.md:34
  problem: Kolom `Verification` hanya menyebut `script tests of changed scripts`. Ledger dan `Record` masih menampilkan hasil dari `b1ce389eb`, sebelum skrip T4 berubah.
  fix: Cantumkan perintah uji untuk setiap skrip yang berubah. Catat SHA, hasil verifikasi, dan bukti T4 sebelum melanjutkan ke PR.
- id: F9
  severity: low
  rule: Writing standard §7
  location: .agents/skills/frontend-security-review/SKILL.md:52
  problem: Kalimat yang merinci tiga lapisan izin berisi 29 kata, dengan setiap potongan kode dihitung sebagai satu kata.
  fix: Nyatakan syarat izin dalam satu kalimat pendek. Tulis route guard, kontrol tulis, dan izin sidebar sebagai tiga butir.
- id: F10
  severity: low
  rule: Writing standard §7
  location: .agents/skills/frontend-verify/scripts/verify-greps.ts:7
  problem: Kalimat `Default scope` berisi 43 kata. Kalimat itu merangkum cakupan, pemilihan basis, dan kondisi keluar.
  fix: Tulis satu kalimat untuk cakupan diff. Tulis kalimat terpisah untuk pemilihan ref dan kode keluar.
- id: F11
  severity: low
  rule: Writing standard §§6, 8
  location: docs/plans/2026-12-04-backmerge-main-730.md:40
  problem: Satu kalimat menggabungkan tiga tindakan berurutan, yaitu memperbaiki temuan, mengulang review, dan membuka PR setelah push.
  fix: Pisahkan perbaikan dan review menjadi dua kalimat. Pertahankan push dan pembukaan PR pada entri `Finish`.

## Dispositions

| Finding | Disposition |
|---|---|
| F1 | fixed in e633a725a |
| F2 | fixed in e633a725a |
| F3 | fixed in e633a725a |
| F4 | rejected: verify scripts never run on branch `main`: `check-protected-branch.ts:12-19` refuses `main` and `staging` as work branches, and `branch-finish` §1 requires a job prefix. A back-merge runs on a `chore/` branch from staging. The `main → main` mapping serves the policy ref only |
| F5 | fixed in e633a725a |
| F6 | fixed in e633a725a |
| F7 | fixed in e633a725a |
| F8 | fixed in e633a725a |
| F9 | fixed in e633a725a |
| F10 | fixed in e633a725a |
| F11 | fixed in e633a725a |

Candidate lessons: none new; each finding was text or a script gap that this review caught.
