# DESIGN review — back-merge main #730 into staging, slice b, round 1

Reviewer: codex:gpt-6.2-sol, effort high, `codex exec -s read-only` (user choice, 2026-12-04)
Reviewed commit: 30dcc634b · Fix commit: 419e664da
Prompt: /tmp/skills-compaction/bm-prompt-b-r1.txt · Files: /tmp/skills-compaction/bm-files-b.txt

## Reviewer output

Verdict: REVISE
Summary: [Certain] Slice b pada `30dcc634b` masih memungkinkan verifikasi terhadap base yang salah. Cakupan `ANALYZE` menyempit, dan aturan L392 belum masuk ke panduan yang dipakai bersama oleh CSV dan cetak.

Findings:
- id: F1
  severity: medium
  rule: Flow §2.0.1 item 5
  location: .agents/skills/frontend-verify/SKILL.md:58
  problem: Langkah 6 menjalankan `verify-greps.ts` tanpa `--base` sebelum `git fetch origin main staging` di baris 64. `verify-greps.ts:171` dapat jatuh ke `origin/main`. Baris 102 juga mendokumentasikan fallback `main` untuk scan keamanan. Pada jalur backend, `backend-verify.ts:220` mengabaikan kegagalan fetch `staging` dan memakai fallback dari `scripts/base-branch.ts:22`.
  fix: Fetch dan validasi ref base PR sebelum kedua verifikasi. Berikan base secara eksplisit pada grep frontend. Hentikan verifikasi jika ref base yang diwajibkan atau merge base-nya tidak tersedia.
- id: F2
  severity: medium
  rule: L392
  location: .agents/skills/export-csv/SKILL.md:51
  problem: L392 tetap berada di skill CSV. `print-report/SKILL.md:44` mengarahkan pembaca ke `table-report-core.md`, yang mengizinkan batch tetapi belum memuat batas jumlah statement atau larangan `Promise.all` pada satu transaksi.
  fix: Pindahkan L392 ke bagian `Service: reportRows` di `table-report-core.md`. Pisahkan kedua instruksi menjadi dua kalimat. Perbarui rujukan `Guard` di lesson L392.
- id: F3
  severity: medium
  rule: L336
  location: .agents/skills/backend-testing/SKILL.md:118
  problem: Parent `main` mewajibkan `ANALYZE` setelah seed fixture besar sebelum pengukuran query plan atau timeout. HEAD mengganti kondisi itu dengan `before timed queries`, sehingga pemeriksaan query plan tanpa pengukuran waktu kehilangan aturan tersebut.
  fix: Sebutkan seed fixture besar dan bulk raw `INSERT` sebagai dua pemicu. Wajibkan `ANALYZE` sebelum memeriksa query plan atau mengukur waktu query.
- id: F4
  severity: medium
  rule: Flow §5 item 3
  location: .agents/skills/branch-finish/SKILL.md:237
  problem: Bagian merge mensyaratkan QA sign-off untuk PR final tim. Baris 157 dan flow §5 mensyaratkannya hanya jika laporan QA tersedia. `docs/qa/README.md:13` membolehkan Fast dan Bug berjalan tanpa laporan tersebut.
  fix: Nyatakan bahwa bagian merge berlaku untuk PR final. Tambahkan syarat QA sign-off hanya ketika laporan QA tersedia.
- id: F5
  severity: medium
  rule: Flow §2
  location: .agents/skills/export-csv/SKILL.md:24
  problem: `A new *:export key stays Standard` dan `Standard for new work` di baris 30 memberi tier tetap. Parent `staging` menyebut Standard sebagai minimum dan menetapkan Full untuk endpoint, tombol, serta skema laporan baru. Rujukan umum mempertahankan tier tertinggi, tetapi kedua pernyataan lokal bertentangan dengannya.
  fix: Tulis `at least Standard` untuk endpoint atau permission baru. Nyatakan bahwa pemicu Full tetap berlaku sesuai flow §2.
- id: F6
  severity: low
  rule: Writing standard §8
  location: .agents/skills/backend-testing/SKILL.md:71
  problem: L361 menyatukan dua tindakan yang dilakukan pada waktu berbeda dalam satu kalimat. Tes menyimpan singleton sebelum pengujian dan memulihkannya sesudah pengujian.
  fix: Tulis perintah simpan dan perintah pulihkan sebagai dua kalimat. Pertahankan sitasi L361.
- id: F7
  severity: low
  rule: Writing standard §8
  location: .agents/skills/backend-verify/SKILL.md:68
  problem: Kalimat L147 memberi dua instruksi berurutan dalam satu kalimat, yaitu fetch kedua ref dan jalankan scan dari merge base.
  fix: Pisahkan instruksi fetch dari instruksi scan. Pertahankan sitasi L147.
- id: F8
  severity: low
  rule: Writing standard §§6, 8
  location: .agents/skills/branch-finish/SKILL.md:80
  problem: Kalimat `Scan the merge base …` memuat 28 kata. Instruksi di baris 42, 123–125, dan 244 juga menggabungkan tindakan yang terpisah dalam satu kalimat. Baris 220–222 menumpuk kondisi sebelum instruksi cleanup.
  fix: Pisahkan pemicu scan dan pengecualian tes dari perintah scan. Pisahkan pemeriksaan hotfix, perbandingan dan penomoran ulang ID, pencarian pembaca dan penerapan filter, serta larangan push. Ringkas instruksi cleanup dengan mempertahankan urutannya.

## Dispositions

Scope rule: a finding is in scope when the merge changed the cited text or lost a rule of a parent.

| Finding | Disposition |
|---|---|
| F1 | fixed: fetch note before the greps (frontend-verify step 6) |
| F2 | fixed: L392 moved to table-report-core.md → Service; L392 Guard updated |
| F3 | fixed: both triggers and the query-plan case restored (backend-testing) |
| F4 | rejected: out of scope. The cited text is unchanged from a parent (staging or the approved #730 text on main); the merge did not cause it. Listed for a follow-up |
| F5 | fixed: staging tier rule restored (export-csv) |
| F6 | rejected: out of scope. The cited text is unchanged from a parent (staging or the approved #730 text on main); the merge did not cause it. Listed for a follow-up |
| F7 | rejected: out of scope. The cited text is unchanged from a parent (staging or the approved #730 text on main); the merge did not cause it. Listed for a follow-up |
| F8 | rejected: out of scope. The cited text is unchanged from a parent (staging or the approved #730 text on main); the merge did not cause it. Listed for a follow-up |

Candidate lessons: none. The accepted findings were one-step port slips that this review caught.
