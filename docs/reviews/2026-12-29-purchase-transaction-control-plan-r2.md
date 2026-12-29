# PLAN review r2 — Purchase transaction control (PU3)

- Reviewed commit: d19b6f575c
- Reviewer: codex-cli 0.179.0, model gpt-6-luna, effort high, read-only (`codex exec -s read-only -c approval_policy=never`, `CODEX_HOME=~/.codex`), parallel slices
- Author: Claude Code (claude-opus-5-5), orchestrator session (plan draft by an Opus subagent, reviewed by the orchestrator)
- Target: `docs/plans/2026-12-29-purchase-transaction-control.md`; slice p1-s0 also the module docs delta after the PU2 merge (`52e3d1b9af`, D19 fix in `9c430a014a`)
- Slices: p2-s1, p2-s2a, p2-s2b, p2-s3
- Result: REVISE: p2-s2a-F1 (medium, po.route.ts owned by two parallel tracks) and p2-s2b-F1 (medium, WO return replay per actor) fixed at 525e97d3c9; p2-s1 and p2-s3 APPROVED

## Slice p2-s1

Verdict: APPROVED  
Summary: **[Certain]** Tidak ada temuan tinggi atau sedang pada slice plan ini. Struktur hand-off, contract lock, ownership, dan basis dua track cocok dengan aturan yang diperiksa.

Findings:
- Tidak ada.

Coverage: AGENTS.md (skim); `.agents/prompt-review.md`; `feature-plan/SKILL.md` dan `references/plan-checks.md`; plan `2026-12-29-purchase-transaction-control.md`, termasuk header, Change brief, Per position, Tracks, dan task rows T1–T16 yang dibaca penuh satu perintah per row; `flow.md` dan `api.md` pada bagian yang relevan. Memeriksa urutan contract lock dan fork, larangan `apps/api/src/` pada T6, fase migrasi, verifikasi typecheck, callers, kepemilikan basis, test-first, tes held-lock, dan syarat hand-off.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak memeriksa seluruh task di luar T1–T16 atau seluruh isi module docs; keduanya di luar fokus slice ini.

## Slice p2-s2a

Verdict: REVISE  
Summary: [Certain] Ada satu konflik kepemilikan file antara dua track backend yang berjalan paralel. Baris task lainnya yang diperiksa mencantumkan skenario tes, replay, held-lock, serta typecheck aplikasi.

Findings:
- id: p2-s2a-F1
  severity: medium
  rule: feature-plan Ownership rules
  path: docs/plans/2026-12-29-purchase-transaction-control.md:130
  evidence: T25 mencantumkan `apps/api/src/modules/application/purchase/po/po.route.ts` untuk track `be-approval-doc`; T36 di baris 141 mencantumkan file yang sama untuk track `be-revision`. Kedua track mulai dari T23 dan berjalan paralel menurut baris 77–78. Catatan N8 mengandalkan resolusi konflik di T67 atau T68, tetapi itu tidak menghilangkan kepemilikan ganda saat kedua track menulis file tersebut.
  fix: Berikan `po.route.ts` kepada satu track saja. Jadwalkan mount route track lain setelahnya sebagai task berurutan, atau gabungkan kedua perubahan route dalam satu track.

Coverage: Membaca penuh T23–T38 satu baris per perintah, serta N6, N7, N11, N12, dan konteks track/urutan yang relevan. Memeriksa README, ui.md, api.md, data.md, dan flow.md untuk aturan yang dirujuk; memeriksa skrip test dan typecheck API/web serta implementasi approval dan draft-action untuk replay dan pola lock.  
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak melakukan pemeriksaan menyeluruh pada seluruh kode sumber di luar fokus slice.

## Slice p2-s2b

Verdict: REVISE  
Summary: **[Certain]** T39–T47 and T73–T75 cover most of the named behaviors, lock cases, and PU2 helper reuse. T40’s stated idempotency scenario does not match the planned write’s key scope: the key is scoped by actor, while the plan asks for a replay result without specifying the same actor.

Findings:
- id: p2-s2b-F1
  severity: medium
  rule: S11, T08
  path: docs/plans/2026-12-29-purchase-transaction-control.md:145
  evidence: T40 says “the key row … (scope `po-wo-return:<actor id>`) returns the stored result … after a draft delete.” Without holding the actor constant, a replay by a different actor produces a different scoped key and may execute again instead of returning the stored result. The test description also does not name the same-key/same-actor replay case explicitly.
  fix: Specify that replay uses the same actor and idempotency key, and verify a different actor’s scoped key has the intended behavior.

Coverage: Read AGENTS.md, `.agents/prompt-review.md`, `feature-plan/SKILL.md`, and `feature-plan/references/plan-checks.md`; read task rows T39–T47 and T73–T75 individually; read notes N13–N17 and the Coverage matrix entries for the listed tasks; checked the PU3 PRD row; inspected transaction-control README D17–D19 and relevant API/flow references, PU2 helper definitions and callers, and API/web `typecheck:heap` scripts. No tests or gates were run.

Limitations: The prompt’s requested commit-bound target could not be verified without git, which was prohibited. I did not inspect every referenced backend source or every module-doc section; review stayed within the requested slice focus.

## Slice p2-s3

Verdict: APPROVED  
Summary: [Certain] Semua baris FE yang diperiksa menjalankan `test:logic` dan `test:ui` pada folder fitur yang relevan. Perbaikan p1-s3-F1 lengkap; tidak ada temuan terbuka.

Findings:
- None

Coverage: AGENTS.md (skim); `.agents/prompt-review.md`; `.agents/skills/feature-plan/SKILL.md` dan `references/plan-checks.md`; `.agents/skills/frontend-dev-flow/references/rules.md`; `apps/web/package.json`, `vitest.logic.config.ts`, dan `vitest.ui.config.ts`. Membaca penuh baris plan T17–T20, T48–T51, T54–T58, T61, dan T62. Memeriksa keberadaan folder tes forecast/recommendation dan forecast/rm. Baris-baris tersebut memuat kedua proyek Vitest pada folder terkait.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak meninjau bagian plan atau module docs di luar delta verifikasi yang diminta.
