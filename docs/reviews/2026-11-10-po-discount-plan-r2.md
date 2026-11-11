# Review: po-discount — PLAN r2

- Reviewed commit: `eeb340b634355970bfac2b8ce9297f8e7dd7319f`
- Reviewer: Codex CLI 0.167.0, `gpt-6-luna`, effort `high`, read-only (`codex exec -s read-only`)
- Author: Claude Code (orchestrator, doc author)
- Target: `docs/plans/2026-11-10-po-discount-deduction.md` + `docs/modules/purchase/po-discount/`

## Reviewer reply

Verdict: REVISE  
Summary: [Certain] Cakupan BR, AC, AB, kepemilikan file, dan alur utama sudah tercermin dalam task. Plan membagi contract lock menjadi beberapa commit, padahal aturan backend mensyaratkan satu commit sebelum frontend mulai.

Findings:
- id: F1
  severity: medium
  rule: feature-plan — Contract first
  path: docs/plans/2026-11-10-po-discount-deduction.md:28-30
  evidence: T1, T2, dan T3 adalah tiga task contract terpisah; aturan [backend-dev-flow/SKILL.md:71-75](.agents/skills/backend-dev-flow/SKILL.md) mensyaratkan migration, schema, dan enum `@erp/shared` masuk dalam satu contract-lock commit sebelum frontend mulai. T3 juga hanya bergantung pada T1, bukan T2.
  fix: Rencanakan satu commit contract lock yang memuat kedua migration dan perubahan shared contract. Pastikan task konsumen bergantung pada penyelesaian seluruh contract lock.

Coverage: AGENTS.md, CLAUDE.md, docs/product-context.md; empat dokumen modul; seluruh tabel task, ownership, execution context, dan catatan plan; review PLAN r1 dan disposisinya; catalog backend/frontend, DESIGN.md, testing policy, serta skill feature-plan dan orchestrator. Saya memeriksa alur kalkulasi dan lifecycle PO, trigger database, schema shared, master charge category, serta preview, form, detail, dan print frontend.

Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi. Pemeriksaan kode hanya-baca; perilaku runtime belum diverifikasi.

## Dispositions

- F1: accepted. `.agents/skills/backend-dev-flow/SKILL.md:71-75` and rule H07 ask for one
  contract-lock commit. T1, T2, and T3 are now one task T1 with one commit (plan N8). T4, T8, T9,
  and T10 depend on T1, so no consumer starts before the whole lock.
