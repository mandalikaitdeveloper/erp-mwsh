# CODE review r2 (scope: fix-only), track be — Prodev New Launching

- Reviewed commit: 392f0e82 (diff ecfe1626..392f0e82)
- Reviewer: Codex CLI (codex-cli 0.163.0), model `gpt-6-luna`, effort high, `codex exec -s read-only`

## Reviewer reply

Verdict: APPROVED
Summary: [Certain] Semua temuan r1 sudah ditutup. Tidak ada temuan high atau medium baru; saya tidak menjalankan tes.
Fix check:
- b1 F1: closed — `prepareMembers` hanya menerima reference FG yang `forecast_group_id`-nya sama dengan `reference_group_id`. Tes create dan edit mencakup FG dari grup lain dan FG tanpa grup.
- b2 F1: closed — helper dihapus dari `src/lib` dan dipindah ke helper khusus Forecast dan Inventory. Kedua helper tidak mengimpor service dari fitur lain.
- b4 F1: closed — kedua tes kini memeriksa `waiterSeen` dan gagal bila lock waiter tidak terdeteksi.
Findings:
- F2, low, T07 — `apps/api/src/test/forecast/recipe/prodev-guard.test.ts:102` dan `apps/api/src/test/inventory/fg/prodev-guard.test.ts:216`. Polling berakhir setelah maksimal 200 atau 400 percobaan dengan jeda 5 ms. Pada CI yang lambat, tes dapat melepas lock sebelum operasi mulai menunggu, lalu gagal meski implementasinya benar. Gunakan batas waktu yang lebih longgar atau helper polling berbatas waktu yang sudah dipakai tes lock lain.
Coverage: `.agents/skills/backend-dev-flow/references/rules.md`; `.agents/skills/backend-dev-flow/references/rules/architecture.md`; `.agents/skills/backend-dev-flow/references/rules/data.md`; `apps/api/src/modules/application/forecast/internal/prodev-member.shared.ts`; `apps/api/src/modules/application/forecast/recipe/import/bulk/bulk.upsert.ts`; `apps/api/src/modules/application/forecast/recipe/import/import.service.ts`; `apps/api/src/modules/application/forecast/recipe/recipe.service.ts`; `apps/api/src/modules/application/inventory/fg/fg.service.ts`; `apps/api/src/modules/application/inventory/fg/import/bulk/bulk.upsert.ts`; `apps/api/src/modules/application/inventory/shared/prodev-member.shared.ts`; `apps/api/src/modules/application/prodev/projection/projection.service.ts`; `apps/api/src/test/forecast/recipe/prodev-guard.test.ts`; `apps/api/src/test/inventory/fg/prodev-guard.test.ts`; `apps/api/src/test/prodev/projection/projection.service.test.ts`.
## Disposition

- F2 (low, T07) — accepted and fixed in 4a016c64 (time-bounded waiter poll). The whole-branch CODE review in O7 covers that commit.

## Loop result

Track be CODE review gate closed: APPROVED at 392f0e82; the only later commit (4a016c64) is a test-only fix for the low finding.
