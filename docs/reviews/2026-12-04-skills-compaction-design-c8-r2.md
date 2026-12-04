# DESIGN review c8, round 2 (delta)

Reviewed commit: ae2a8a740eb151cce0ae3f8265bdab60a6f3e8f0 · Reviewer: codex-cli 0.172.0, gpt-6.2-sol, effort high, read-only · Author: claude-opus-5.5 with forks

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Ronde 2 memulihkan `PORT` di `.env.test` dan menyelaraskan nama file bukti keamanan. Tiga temuan medium masih terbuka pada pemilihan hasil probe O3, setup Codex, dan cakupan build API.

Findings:

- id: F1
  severity: medium
  rule: C4
  path: .agents/skills/orchestrator/references/transports.md:238
  evidence: Perbaikan F3 ronde 1 masih menyisakan syarat `passing row here`. Baris 265–267 menyebut tabel itu ringkasan dan mengarahkan O3 ke log. Hasil Codex reviewer 0.169.0 ada di log baris 21, tetapi ringkasan hanya memuat versi 0.172.0. O3 dan `roster.md:111–114` juga tidak mencantumkan `role`, padahal probe worker dan reviewer menguji perilaku berbeda.
  fix: Jadikan `transports.md` §4 pemilik syarat kelulusan. Tetapkan log sebagai sumber hasil terbaru untuk agent, transport, role, model, dan versi CLI yang sama. Arahkan O3 dan roster ke aturan itu.

- id: F2
  severity: medium
  rule: L092
  path: .agents/skills/orchestrator/references/worktree-env.md:13
  evidence: Perbaikan F6 ronde 1 mengizinkan langkah 2 melewati penyalinan `.env`, tetapi langkah 3 tetap memerintahkan pengaturan `DATABASE_URL` di `.env`. `transports.md:123` dan bagian Exported variables mensyaratkan file itu tidak ada saat worker Codex dengan sandbox bypass diluncurkan.
  fix: Nyatakan langkah setup `.env` mana yang berlaku untuk transport itu. Pastikan prosedur berakhir tanpa `apps/api/.env` sebelum worker diluncurkan.

- id: F3
  severity: medium
  rule: L024
  path: .agents/skills/orchestrator/references/worktree-env.md:37
  evidence: Perbaikan F5 ronde 1 memulihkan waktu build O4 dan O5, lalu menerapkannya ke semua worktree. `start-feature/SKILL.md:132` memanggil referensi ini untuk setiap worktree baru. Sebelum compaction, setup umum di `start-feature` langkah 4 mewajibkan build sebelum typecheck web pertama. O4 dan O5 yang mewajibkan build sebelum typecheck pertama.
  fix: Pertahankan waktu build O4 dan O5. Untuk setup umum, pertahankan syarat sebelum typecheck web pertama. Tulis instruksi build ulang setelah perubahan rute API dalam kalimat tersendiri.

- id: F4
  severity: low
  rule: L024
  path: .agents/skills/orchestrator/references/worktree-env.md:39
  evidence: Delta menghapus penjelasan bahwa `tsc` membaca sumber API saat `dist/rpc.d.ts` tidak ada. Langkah 7 menyebut error palsu, tetapi tidak menjelaskan bahwa aturan web `noUnusedLocals` dan `verbatimModuleSyntax` berlaku pada sumber API. `apps/api/package.json:5–7` dan `apps/web/tsconfig.json:17–23` mendukung penjelasan yang dihapus.
  fix: Pulihkan penjelasan fallback dan kedua opsi TypeScript di langkah 7. Pertahankan pointer dari `transports.md`.

- id: F5
  severity: low
  rule: C10
  path: .agents/skills/orchestrator/references/worktree-env.md:66
  evidence: Pointer baru menyebut `frontend-testing` → browser verification. Bagian yang memuat `VITE_API_URL`, port per worktree, dan perintah Vite bernama `Browser and E2E gate (FQ06)`, langkah 4, di `frontend-testing/SKILL.md:126–151`.
  fix: Gunakan nama bagian dan nomor langkah yang sebenarnya.

- id: F6
  severity: low
  rule: C4
  path: docs/testing/agent-transport-probes.md:53
  evidence: Perbaikan F7 ronde 1 memulihkan rekomendasi di `roster.md:96–102` dan menandai log sebagai riwayat. Namun, bagian Model fit masih memerintahkan pembaca untuk mengusulkan model, memilih effort, dan mencatatnya di `Execution Context`.
  fix: Tulis bagian Model fit sebagai hasil probe. Rujuk `roster.md` §2 untuk instruksi aktif.

- id: F7
  severity: low
  rule: C8
  path: .agents/skills/backend-code-review/references/gate-protocol.md:65
  evidence: Perbaikan lintas slice untuk F8 ronde 1 memulihkan `<track>`. Nama file kini cocok, tetapi masih ditetapkan di `gate-protocol.md:65–66`, `feature-execute/SKILL.md:124–126`, dan flow §7.
  fix: Jadikan flow §7 pemilik pola nama file. Rujuk bagian itu dari kedua skill.

Coverage: Seluruh delta c8 dan disposisi F1–F12 ronde 1. Saya memeriksa Brief, Design, Decisions, dan Ledger pada plan mini, audit §B C1–C30, Writing standard, serta flow §2, §5, §6.4, dan §7. Saya menelusuri pointer terkait posisi, worktree, browser, probe, indeks lesson, bukti keamanan, dan `checkSubject`. `worker-spec.md` tidak berubah dalam delta.

Limitations: `team:whoami` tidak dapat membaca `origin/main`. Bukti review tersedia di commit lokal `ae2a8a740eb151cce0ae3f8265bdab60a6f3e8f0`. Saya tidak menjalankan tes atau gate.

## Dispositions

F1: accepted — `transports.md` §4 now owns the pass rule: the latest run in `docs/testing/agent-transport-probes.md` must pass for the same agent, transport, role, model, and CLI version. `roster.md` Smoke test row and `orchestrator` O3 point to it and add the role.
F2: accepted — `worktree-env.md` step 3: skip it when the transport row forbids `.env`; then no `apps/api/.env` exists at the worker launch.
F3: accepted — `worktree-env.md` step 7: build before the first web type check of the worktree; O4 and O5 set the point per track; rebuild after an API route change, each in its own sentence.
F4: accepted — step 7 restores the fallback: without `dist/rpc.d.ts`, `@erp/api/client` resolves to `src/rpc.ts`, and the web options `noUnusedLocals` and `verbatimModuleSyntax` report false errors in `apps/api/src/` (`apps/api/package.json` exports, `apps/web/tsconfig.json`).
F5: accepted — pointer now reads `frontend-testing` → Browser and E2E gate (FQ06), step 4.
F6: accepted — `agent-transport-probes.md` Model fit is framed as history; the active guidance is `roster.md` §2.
F7: partly accepted — `feature-execute` §4 now says flow §7 owns the evidence name pattern. `gate-protocol.md` is outside fork E ownership (fork B); its table keeps the same pattern and should cite flow §7.
c8 F7 (parent): accepted — `gate-protocol.md` now names flow §7 as the owner of the evidence name pattern above the table.
