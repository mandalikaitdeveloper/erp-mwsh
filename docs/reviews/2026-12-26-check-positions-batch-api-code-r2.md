# CODE review r2 — check-positions batch API

- Reviewed commit: 9ec3696a1f
- Reviewer: Codex CLI, model gpt-6.2-sol, effort high, `codex exec -s read-only` (`CODEX_HOME=~/.codex`)
- Verdict: REVISE (1 medium, 1 low); CP1-F1 to F5 fixed
- Round: 2
- Note: the reviewer ran `bun run team:whoami` (read-only git; its fetch failed); `git status --short` of the review checkout stayed empty

## Slice S

Verdict: REVISE
Summary: [Certain] Filter commit, urutan atribusi, dan batas delapan lookup sesuai desain. Respons GitHub yang bentuknya keliru masih dapat memicu fallback otorisasi, sehingga pemeriksaan belum sepenuhnya fail closed.

Findings:

- id: CP2-F1
  severity: medium
  rule: docs/team.md → Position guard
  path: scripts/check-positions.ts:405
  evidence: `githubGet` memakai `toListAnswer` untuk semua endpoint. Respons 2xx berbentuk `{commits: []}` dari `/commits/{sha}/pulls` kini terbaca sebagai daftar PR kosong. Kode lama menolaknya. Pada jalur compare, entri yang hanya berisi SHA juga dianggap tanpa tanda tangan karena pemeriksaan di baris 297 hanya memastikan entri ada. Kedua kondisi dapat memicu fallback ke penulis PR dan pusher di baris 172–175. Jika keduanya memiliki izin, gate dapat lulus tanpa atribusi yang lengkap. [Kontrak REST GitHub](https://docs.github.com/en/rest/commits/commits?apiVersion=2022-11-28#compare-two-commits)
  fix: Gunakan pembungkus `commits` hanya untuk compare. Tolak respons lookup yang bentuknya keliru. Wajibkan `verification.verified` bertipe boolean untuk setiap SHA yang memerlukan compare. Tambahkan tes regresi untuk kedua respons.
- id: CP2-F2
  severity: low
  rule: "-"
  path: docs/plans/2026-12-26-check-positions-batch-api.md:9
  evidence: Target masih menyebut jumlah panggilan tetap. Implementasi di `scripts/check-positions.ts:267` menambah satu lookup berpaginasi per commit terpilih. Baris 30 juga menunjuk review r1 sebagai bukti `APPROVED`, padahal verdict r1 adalah `REVISE`.
  fix: Nyatakan jumlah panggilan sesuai desain putaran kedua. Arahkan verifikasi T2 ke catatan review yang memberi persetujuan.

Round 1 status:  
CP1-F1 — fixed. `scripts/check-positions.ts:268` kembali memakai lookup per SHA, sehingga batas 250 commit dari daftar commit per PR tidak berlaku pada jalur ini.  
CP1-F2 — fixed. `scripts/check-positions.ts:219–221` dan `:267–268` membatasi lookup ke commit relevan dalam rentang PR. Pemindaian riwayat closed PR sudah dihapus.  
CP1-F3 — fixed. `scripts/check-positions.ts:268–279` mempertahankan endpoint, filter `base.ref`, urutan `merged_at`, dan normalisasi login. Fixture di `scripts/__tests__/check-positions.test.ts:541` mencakup dua kandidat dan commit pada default branch.  
CP1-F4 — fixed. `scripts/__tests__/check-positions.test.ts:692–716` dan L667 mencatat 580 panggilan lama dan 63 panggilan baru untuk fixture 300 commit.  
CP1-F5 — fixed. Plan baris 52–54 memuat bukti kedua putaran dan `self-review ARC` di Ledger.

Coverage: Saya memeriksa kedua diff, plan, catatan r1, fixture, dan pemanggil CI untuk `9ec3696a1f`. `checkIntegration` menerima daftar commit utuh, sehingga pencatatan `touched` tetap sama. Filter lookup memakai irisan path diff yang sama, mengecualikan `docs/team.md`, dan melewati path `all` yang selalu diterima `notOwned`. Kedua jalur memakai path resolusi yang sama untuk merge commit. Pool membatasi delapan lookup aktif dan menyimpan hasil berdasarkan indeks commit. Galat HTTP, batas halaman, dan SHA wajib yang hilang menghentikan gate dengan exit 1.

Limitations: Review ini statis dan saya tidak menjalankan tes. Angka PR #1108 berasal dari laporan worker dan belum saya verifikasi dari log CI. Saya sempat menjalankan `bun run team:whoami`, yang memanggil Git secara internal. Fetch ke `origin/staging` gagal.
## Dispositions (orchestrator, ARC)

Both accepted: validate the shape of each GitHub answer and fail closed (CP2-F1); fix the plan wording (CP2-F2).
