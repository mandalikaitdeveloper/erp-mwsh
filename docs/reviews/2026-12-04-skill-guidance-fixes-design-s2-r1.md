# DESIGN review s2, round 1

Reviewed commit: 0e02f00240898b20e802aa4ff46b4a62296976d4 · Reviewer: codex-cli 0.172.0, gpt-6.2-sol, effort high, read-only · Author: claude-opus-5.5
Slice files: see `/tmp/skill-guidance-fixes/files-s2.txt` (listed below)

- .agents/skills/backend-jobs/references/module-jobs.md
- .agents/skills/backend-jobs/references/schedules.md
- .agents/skills/backend-security-review/SKILL.md
- .agents/skills/backend-testing/SKILL.md
- .agents/skills/backend-verify/SKILL.md
- .agents/skills/frontend-code-review/SKILL.md
- .agents/skills/frontend-verify/SKILL.md
- .agents/skills/frontend-testing/SKILL.md
- .agents/skills/frontend-testing/references/patterns.md

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Panduan parity, bukti keamanan, dan test backend masih dapat mengarahkan agen ke langkah yang keliru. Beberapa rujukan yang dicatat sebagai sudah diperbaiki juga masih ambigu.

Findings:

- id: F1
  severity: medium
  rule: G2
  path: .agents/skills/frontend-verify/SKILL.md:34
  evidence: Blok menampilkan `--strict` sebagai perintah aktif, lalu menyisipkan pengecualian untuk worktree FE di bawahnya. Komentar `warnings only` juga terlalu luas. `scripts/check-parity.ts:33–43` tetap mengembalikan exit 1 untuk perbedaan enum tanpa `--strict`.
  fix: Letakkan pilihan perintah sebelum blok. Jalankan mode non-strict di worktree FE Full saat rute BE belum tersedia. Nyatakan bahwa hanya temuan module parity yang menjadi peringatan. Jalankan mode strict setelah merge.
- id: F2
  severity: medium
  rule: G3
  path: .agents/skills/frontend-code-review/SKILL.md:40
  evidence: Klaim `the scan accepts any *-security.md` mengaburkan syarat `Scope:`, nama skill, dan label wajib di `scripts/check-security-quality.ts:239–277`. Bukti gabungan yang lengkap lolos pemindai, sedangkan `docs/ai-development-flow.md:179,417–421` menetapkan satu rekaman per gate dan `frontend-verify/SKILL.md:108–112` masih menyebut nama `-fe-security.md` sebagai syarat.
  fix: Nyatakan syarat pemindai dan kewajiban rekaman per gate secara eksplisit. Selaraskan panduan pemindaian di `frontend-verify` dengan kriteria yang sama.
- id: F3
  severity: medium
  rule: G12
  path: .agents/skills/backend-testing/SKILL.md:104
  evidence: Panduan baru memilih `bun run test <files>`, tetapi contoh satu file di baris 96 dan instruksi yang sama di `backend-verify/SKILL.md:14` masih memakai `bun test --serial` langsung. Contoh itu melewati timeout paket 60 detik yang dipasang `apps/api/scripts/test-parallel.ts:42,83–85`.
  fix: Pakai perintah paket di kedua contoh test terarah. Jika contoh pemanggilan Bun langsung diperlukan, sertakan timeout paket dan jelaskan kapan contoh itu dipakai.
- id: F4
  severity: medium
  rule: G15
  path: docs/plans/2026-12-04-skill-guidance-fixes.md:73
  evidence: Ledger mempertahankan urutan FE dengan alasan `flow silent`. `docs/ai-development-flow.md:160–161,199` menempatkan `Verification` setiap task sebelum gate keamanan. `feature-execute/SKILL.md:129–135` menjalankan gate setelah task terakhir. `frontend-security-review/SKILL.md:16` masih menempatkan security review sebelum `tests completed` tanpa menjelaskan test mana.
  fix: Tempatkan gate formal setelah verifikasi task FE. Jika peninjauan awal tetap diperlukan, beri nama dan jelaskan kapan tahap itu berlangsung. Perbarui alasan di ledger.
- id: F5
  severity: low
  rule: B10
  path: .agents/skills/backend-jobs/references/module-jobs.md:39
  evidence: Pembuka menyebut implementasi supplier import sebagai contoh. Cuplikan baru mendefinisikan `getSupplierImportQueue()`, sedangkan `apps/api/src/modules/application/suppliers/import/queue/supplier-import.queue.ts:5` masih membuat `supplierImportQueue` saat modul dimuat. `import.service.ts:285–286` masih membaca konstanta itu secara langsung.
  fix: Tandai cuplikan sebagai template untuk queue baru. Rujuk implementasi lazy yang benar-benar ada, `getRefreshTokenCleanupQueue()`, sebagai contoh di repositori.
- id: F6
  severity: low
  rule: B12
  path: .agents/skills/backend-jobs/references/schedules.md:89
  evidence: Kedua rujukan yang diedit hanya menghapus nomor baris. Design plan baris 19 meminta rujukan ke simbol. `apps/api/src/worker.ts:65–66` memanggil `registerQueue` dan `bootstrapExchangeRate`. `apps/api/src/queues/activity-log.processor.ts:68–84` menulis aksi `CLEAN` di `runRetention`.
  fix: Sebutkan simbol yang relevan pada kedua rujukan.
- id: F7
  severity: low
  rule: G5
  path: .agents/skills/backend-testing/SKILL.md:84
  evidence: Instruksi baru memberi perintah migrasi worktree tanpa direktori kerja atau asal `<test url>`. Flow §6.4 baris 368–369 menetapkan `apps/api` dan URL database `_test` milik worktree.
  fix: Sebutkan `apps/api` sebagai direktori kerja. Ambil URL dari `apps/api/.env.test` milik worktree tersebut.
- id: F8
  severity: low
  rule: G10
  path: .agents/skills/frontend-testing/SKILL.md:194
  evidence: Audit G10 menyebut baris 194 secara eksplisit. Baris itu dan instruksi `E2E_SHOT_DIR` di baris 168 masih memakai `scripts/browser_session.py`. Ledger baris 73 mencatat G10 sebagai sudah diperbaiki.
  fix: Pakai path `.agents/skills/frontend-testing/scripts/browser_session.py` pada kedua rujukan yang tersisa.
- id: F9
  severity: low
  rule: G4
  path: .agents/skills/backend-security-review/SKILL.md:260
  evidence: Teks menyamakan syarat `PASS` dengan skill frontend, tetapi tidak menjelaskan kapan temuan rendah dianggap selesai. Flow §2.1 baris 134–135 mengizinkan kelanjutan setelah disposisi dicatat. Design plan baris 24–25 meminta pilihan aturan dicatat di ledger, sedangkan baris 73 hanya mencatat G4 sebagai sudah diperbaiki.
  fix: Definisikan temuan terbuka sebagai temuan yang belum memiliki disposisi. Catat dasar penyelarasan aturan di ledger.
- id: F10
  severity: low
  rule: S03
  path: .agents/skills/backend-security-review/SKILL.md:94
  evidence: Frasa `a new body field ... matches ... SENSITIVE_WORDS` tidak menjelaskan apa yang dicocokkan. `apps/api/src/lib/logger.ts:11–20` memecah nama field menjadi kata. `current_password` disamarkan karena kata `password` ada di daftar.
  fix: Nyatakan bahwa sedikitnya satu kata dalam nama field harus ada di `SENSITIVE_WORDS`.
- id: F11
  severity: low
  rule: ASD-STE100
  path: .agents/skills/backend-verify/SKILL.md:3
  evidence: Kalimat deskriptif yang dimulai dengan `Required quality gate` berisi sekitar 70 kata. Kalimat `Use EVERY time` juga melampaui batas. Instruksi `Run the affected files` yang dilanjutkan di `backend-testing/SKILL.md:104` melampaui batas prosedural 20 kata.
  fix: Pecah deskripsi gate menjadi kalimat pendek. Beri perintah test terarah dan penjelasan timeout masing-masing satu kalimat.

Coverage: Kesembilan file slice s2 dalam `backend-jobs`, `backend-security-review`, `backend-testing`, `backend-verify`, `frontend-code-review`, `frontend-verify`, dan `frontend-testing`. Saya memeriksa Brief, Design, Decisions, dan Ledger, audit §A, aturan penulisan serta aturan backend dan frontend di `AGENTS.md`, flow §2.1, §3–4, §6.4, dan §7, serta kode queue, logger, runner test, guard migrasi, parity, pemindai keamanan, dan helper browser.

Limitations: Pemeriksaan dilakukan secara statis pada commit `0e02f00240898b20e802aa4ff46b4a62296976d4`. Test dan gate tidak dijalankan sesuai instruksi. `origin/main` tidak tersedia untuk verifikasi posisi tim.
## Dispositions

# Dispositions — slice s2 (round 1)

F1: accepted — `frontend-verify/SKILL.md` step 0: the `--strict` command stays; the comment lines now say that a Full fe worktree before the be merge runs `bun run check:parity`, that enum mismatches still fail there and only module parity warns (`scripts/check-parity.ts`), and that `--strict` runs after the merge.
F2: accepted — `frontend-code-review/SKILL.md` now names the per-gate record `docs/reviews/YYYY-MM-DD-<topic>-fe-security.md` (flow §7: one record per gate) and states what `check:security` accepts (`Scope:` naming `apps/web`, the skill name), so the reviewer also checks the file name and the PASS line. The earlier "combined file counts" wording is removed.
F3: accepted — `backend-testing/SKILL.md` examples use `bun run test <path>` (one file, and `--test-name-pattern=` passed through); the run instruction is split into short sentences. `backend-verify/SKILL.md` bounded verification uses `bun run test <files>` (L029).
F4: accepted, not edited here — the fix belongs in `frontend-security-review/SKILL.md` (position line and description), outside fork A ownership. Flow §3 row 5–6 and `feature-execute` §4 run the gate after each task's Verification. Parent: align the FE position line to "tasks with their tests → security review → code review → verify" and update the G15 ledger reason.
F5: accepted — `backend-jobs/references/module-jobs.md` intro marks the queue snippet as the template for a new lazy queue and names the real lazy example `getRefreshTokenCleanupQueue()`; it states `supplier-import.queue.ts` is still eager.
F6: accepted — `backend-jobs/references/schedules.md` cites `registerQueue` and `bootstrapExchangeRate`, and `runRetention`.
F7: accepted — `backend-testing/SKILL.md` names `apps/api` as the working directory and the `DATABASE_URL` of the worktree's `apps/api/.env.test`.
F8: accepted — `frontend-testing/SKILL.md` line on `E2E_SHOT_DIR` uses the full path; the Files table row says the script is in this skill folder.
F9: accepted — `backend-security-review/SKILL.md` defines an open finding as one without a disposition (fixed, or accepted with a reason, flow §2.1). Parent: note the G4 basis in the ledger.
F10: accepted — `backend-security-review/SKILL.md` checklist says at least one word of the field name is in `SENSITIVE_WORDS`.
F11: partly accepted — the `backend-testing` run instruction is split (see F3). The `backend-verify` frontmatter `description` is pre-existing text; only one phrase changed. Rejected for this branch: rewriting skill descriptions changes skill triggering and belongs to the compaction step 2; recorded as a step-2 follow-up.
s6-F7: accepted — `backend-code-review/SKILL.md` cites `.agents/prompt-review.md` → reviewer prompt, item 6.
s2 F4 (parent): accepted — `frontend-security-review/SKILL.md` description and position line now place the gate after the task tests (flow §3, `feature-execute` §4).
