# DESIGN review r3 — Estimasi Pembelian and the legacy Kandidat WO take-down

- Reviewed commit: a18d558690
- Reviewer: Codex CLI 0.179.0, model gpt-6-luna, effort high, read-only (`codex exec -s read-only -c approval_policy=never`, `CODEX_HOME=~/.codex`), parallel slices
- Author: Claude Code (claude-opus-5-5), orchestrator session (design draft by an Opus subagent, reviewed by the orchestrator)
- Target: `docs/modules/forecast/purchase-estimate/` (README, ui, api, data, flow) and the module index rows
- Slices: d3-s2a, d3-s2b
- Result: APPROVED: d2-s2-F1 closed; no finding. With r1 d1-s1, d1-s3, d1-s4 APPROVED, every slice is APPROVED

## Slice d3-s2a

Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan high atau medium pada schema delta, migrasi M1–M4, algoritme move, atau daftar reader yang diperiksa. Reader aktif `findLegacyUnitKeys` sudah ditandai untuk memfilter `moved_at IS NULL`; reader lain yang dipertahankan punya alasan yang dijelaskan.

Findings:
- Tidak ada.

Coverage: `AGENTS.md` (skim), `docs/product-context.md` (skim); `data.md` seluruhnya; `flow.md` seluruhnya, termasuk Move algorithm, Lock order, Idempotency, Known effects, dan Take-down impact map. Dibuka juga `schema.prisma` untuk `RecommendationLegacyUnit`, `RecommendationSignOff`, `RecommendationUnitEvent`, enum terkait, `RMWorkOrder`, dan pencarian model alokasi; `recommendation-legacy-guard.shared.ts`, `recommendation-gate.shared.ts`, `rm-work-order.shared.ts`; serta hasil `rg` semua kemunculan `recommendationLegacyUnit` dan `recommendation_legacy_units` di `apps/api/src`.

Limitations: [Certain] Dua path wajib yang diberikan untuk `recommendation-legacy-guard.shared.ts` dan `recommendation-gate.shared.ts` tidak ada. Saya membaca berkas ekuivalennya di `apps/api/src/modules/application/forecast/internal/sign-off/`. `schema.prisma` menamai model alokasi `POWorkOrderAllocation`, bukan `PoWorkOrderAllocation`. Saya tidak membaca prompt-review, rule catalogs, atau `docs/DESIGN.md`; tidak menjalankan tes atau gate sesuai instruksi.

## Slice d3-s2b

Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan high atau medium pada flow pindah unit, lock, idempotensi, dan penyesuaian Draft PO. Stage hasil pindah menjadi `DRAFT`; contoh AC14–AC16 sesuai aturan PU3.

Findings:
- None

Coverage: AGENTS.md; docs/product-context.md; seluruh docs/modules/forecast/purchase-estimate/README.md dan flow.md; bagian lock approve serta revise di `recommendation.service.ts` dan `recommendation-approval.service.ts`; `recommendation-stage.shared.ts`; `recommendation-approval.classify.shared.ts`; `recommendation-approval.draft-adjust.shared.ts`; docs/modules/purchase/transaction-control/README.md, BR16–BR17; `.agents/prompt-review.md`; backend dan frontend rule catalogs; rujukan DS pada docs/DESIGN.md; pemeriksaan BR11, BR16, AC14–AC16, Clarifications Q1, urutan lock D12–D14, AB5, dan kelas integritas.

Limitations: Tidak menjalankan git, tes, atau gate sesuai instruksi. Tidak memeriksa implementasi script pindah yang belum ada pada target desain.
