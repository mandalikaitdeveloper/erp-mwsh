# PLAN review r1 — Estimasi Pembelian and the legacy Kandidat WO take-down

- Reviewed commit: ddc06d8e7d (plan e085907bce)
- Reviewer: Codex CLI 0.179.0, model gpt-6-luna, effort high, read-only (`codex exec -s read-only -c approval_policy=never`, `CODEX_HOME=~/.codex`), parallel slices
- Author: Claude Code (claude-opus-5-5), orchestrator session (plan draft by an Opus subagent, reviewed by the orchestrator)
- Target: `docs/plans/2026-12-29-ppic-purchase-estimate.md` and the design gap delta `ddc06d8e7d`
- Slices: p1-s0, p1-s1, p1-s2, p1-s3, p1-s4
- Result: REVISE: p1-s1-F1 medium and p1-s4-F1 medium, fixed in `949b5c7d1d`; p1-s0, p1-s2, p1-s3 APPROVED

## Slice p1-s0

Verdict: APPROVED
Summary: [Certain] Delta desain sesuai dengan kode dan klaim yang diperiksa. BR11/AC15 mencerminkan guard PU3 sebelum floor; AC16 tetap mencakup satu line 600 untuk WO A.

Findings:
- None.

Coverage: Baris plan T6 dan T13–T16 dibaca penuh; README BR11, AC15, dan Clarifications sesi 2026-12-29 (design); data.md R3; flow.md bagian “README Clarifications Q1” dan “Unit ini memakai alur lama”; ui.md baris 3; kode `rm-forecast.service.ts`, `rm-work-order.shared.ts`, PU3 BR13/BR23, migration `recommendation_unit_events`, serta pemetaan folder di `scripts/parity/module-parity.ts`. Tidak menjalankan tes atau gate sesuai instruksi.

Limitations: Review dibatasi pada delta ddc06d8e7d dan fokus slice p1-s0. Tidak memverifikasi perilaku runtime atau bagian plan di luar baris yang dicakup.

## Slice p1-s1

Verdict: REVISE
Summary: **[Certain]** T6 menambahkan key baru ke kontrak, tetapi tidak mencakup pemetaan permission scope frontend yang disebut sebagai bagian checklist key. Ini membuat contract lock belum lengkap untuk kedua track.

Findings:
- id: p1-s1-F1
  severity: medium
  rule: PLAN checks — contract lock complete; S01
  path: docs/plans/2026-12-29-ppic-purchase-estimate.md:98
  evidence: T6 mencantumkan `permissions.ts`, `permission-levels.ts`, `permission-dependencies.ts`, dan test terkait, tetapi tidak mencantumkan `apps/web/src/features/rbac/permission/permission-scopes.ts`. Codebase findings di README menyebut file itu dalam checklist key baru; file saat ini mengelompokkan key `forecast:rm:submit` dan `forecast:rm:approve` pada scope Forecast RM.
  fix: Tambahkan `permission-scopes.ts` ke T6 dan tetapkan perubahan serta verifikasinya agar key purchase-estimate masuk ke scope frontend yang sesuai.
  
Coverage: Membaca penuh baris T4, T5, T6, T7, T37; Execution Context bagian environment per track; plan bagian overview, tracks, dan tugas; `docs/modules/forecast/purchase-estimate/data.md`, `api.md`, dan README bagian Codebase findings; `.agents/prompt-review.md` bagian PLAN checks; `.agents/skills/feature-plan/SKILL.md`; `.agents/skills/orchestrator/SKILL.md` bagian O4; `.agents/skills/backend-database/SKILL.md`; `schema.prisma` terkait model dan enum; file permission scope; daftar migrasi staging dan referensi migrasi key add/remove. N1–N4 dan N14 tidak tersedia sebagai baris tersendiri pada plan; memeriksa penyebutannya di plan, tetapi tidak menemukan definisi terpisah untuk dibaca penuh.

Limitations: Tidak menjalankan test atau gate sesuai instruksi. Tidak memeriksa implementasi setelah plan karena review ini hanya mencakup tahap PLAN.

## Slice p1-s2

Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan medium atau high pada slice ini. Baris tugas yang diperiksa selaras dengan modul untuk jalur estimasi, pemindahan legacy, take-down, pengujian, dan dependensi integrasi.

Findings:
- Tidak ada.

Coverage: Membaca penuh baris plan T8–T20, T33–T34, T39–T41 satu per satu; `AGENTS.md` (skim), `.agents/prompt-review.md` (PLAN checks), `.agents/skills/feature-plan/SKILL.md`, `docs/ai-development-flow.md` §§5–7, `docs/conventions/testing-policy.md`, `docs/modules/forecast/purchase-estimate/api.md`, `flow.md`, serta katalog dan skill backend yang relevan. Mencocokkan ketentuan pemindahan, urutan lock dan release, take-down map, test-first, AC/AB yang dicantumkan, keamanan, dan dependensi task.
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak memeriksa implementasi semua berkas referensi sampai setiap detail baris; review ini terbatas pada klaim dan cakupan slice PLAN yang diminta.

## Slice p1-s3

Verdict: APPROVED  
Summary: [Certain] Baris slice sesuai dengan desain dan dependency order. Satu pemilik menangani file bersama secara berurutan, dan rencana mencakup tes logika, UI, serta bukti visual yang relevan.

Findings:
- None.

Coverage: Baris T21, T22, T24–T32, T35, T36, T42–T44 dibaca penuh satu per satu. Saya memeriksa `docs/plans/2026-12-29-ppic-purchase-estimate.md` termasuk catatan N9–N14 dan tabel ownership, `docs/modules/forecast/purchase-estimate/README.md`, `ui.md`, `.agents/prompt-review.md`, `.agents/skills/feature-plan/SKILL.md`, `.agents/skills/frontend-dev-flow/references/rules.md`, `.agents/skills/frontend-testing/SKILL.md`, `.agents/skills/print-report/SKILL.md`, `.agents/skills/export-csv/SKILL.md`, `docs/ai-development-flow.md`, `docs/conventions/testing-policy.md`, dan `docs/DESIGN.md`. Saya mencocokkan dependensi fork, kepemilikan `routeTree.gen.ts`, `sidebar.config.ts`, dan `candidatesKeys`, cakupan tes, serta verifikasi yang direncanakan.

Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi review. Saya tidak memeriksa hasil implementasi atau output verifikasi.

## Slice p1-s4

Verdict: REVISE  
Summary: **[Certain]** Cakupan AC, AB, BR, konfigurasi eksekusi, dan fallback rehearsal sudah tercatat. T49 belum meminta QA memetakan semua cabang fungsi yang berubah, seperti diwajibkan checklist white-box.

Findings:
- id: p1-s4-F1
  severity: medium
  rule: docs/qa/README.md → White box testing
  path: docs/plans/2026-12-29-ppic-purchase-estimate.md:141
  evidence: T49 meminta satu baris WB per BR1–BR17 dan R1–R7, lengkap dengan lokasi dan tes. Checklist QA juga meminta cakupan setiap fungsi layanan yang berubah dan kedua sisi setiap kondisi bisnis. Instruksi T49 tidak mencakup pemetaan tersebut.
  fix: Tambahkan verifikasi QA untuk setiap fungsi layanan yang berubah dan cabang kondisinya, dengan lokasi kode serta tes yang membuktikan tiap sisi.

Coverage: Saya membaca penuh bagian Change brief, Per position, Tracks, Coverage matrix, Ownership, Execution Context, GitHub, dan Ledger; baris T1–T3, T23, T38, T45–T51, N5–N13; serta `AGENTS.md` (skim), `.agents/prompt-review.md`, `.agents/skills/feature-plan/SKILL.md`, `.agents/skills/orchestrator/SKILL.md`, `.agents/skills/branch-finish/SKILL.md`, `docs/ai-development-flow.md` §5–§7, `docs/team.md` bagian Position boundary dan Hand-offs, `docs/qa/README.md`, `docs/qa/template.md`, dan `docs/modules/forecast/purchase-estimate/README.md` untuk AC, AB, dan BR.

Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi. Saya tidak memeriksa perubahan kode atau status commit karena review ini dibatasi pada PLAN dan larangan menjalankan Git.
