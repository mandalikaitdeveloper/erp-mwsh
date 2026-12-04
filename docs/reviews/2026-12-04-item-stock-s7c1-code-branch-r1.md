# CODE review whole branch r1 — item stock S7c1

Reviewed commit: b91d21b0c (feature/item-stock-s7c-v2; base f8bfb412f)
Started by: QA position (Mikael), orchestrator session
Reviewer: Codex CLI via Orca, model gpt-6-luna, effort high; 5 slices in parallel; detached worktree item-stock-s7c-v2-review-branch; git status clean after
Authors: contract and be claude-sonnet-5-5; fe codex gpt-6.1-terra; records claude haiku + opus
Verdict: APPROVED (all 5 slices, no findings)

Scope: W1 contract lock T4 (schema, S7c1 migration, @erp/shared transfer schemas); W2 item-stock schemas and the S7c1 migration test; W3 FE ↔ BE verify-after-merge items (method, path, validate, requirePerm, error codes per web call); W4 records T23 against the code; W5 delta after the track reviews (fe r2 low batch 09f1f235d..331363824, my-tasks suite b91d21b0c). The be and fe track code was reviewed in code-be-r1, code-fe-r1, code-fe-r2.

Author evidence given to the reviewer: check-parity --strict 0 error 0 warn; backend-verify test 10830 pass; check:security PASS (116 files, 2 scopes).

## Reply W1

Verdict: APPROVED
Summary: [Certain] Saya memeriksa perubahan kontrak T4 pada commit b91d21b0c dan membandingkannya dengan keputusan plan, data docs, dan ADR. Skema mempertahankan baris lama sebagai LEGACY, menjaga kontrak respons kompatibel, dan menerapkan aturan identitas serta reservasi melalui FK dan CHECK.

Findings:
- None.

Coverage: apps/api/prisma/schema.prisma; apps/api/prisma/migrations/20261204050731_item_stock_s7c1_transfer/migration.sql; packages/shared/src/enums.ts; packages/shared/src/warehouse/transfer/transfer.schema.ts; packages/shared/src/warehouse/transfer/transfer.schema.test.ts; docs/plans/2026-12-04-item-stock-s7c1.md decisions and N1; transfer/data.md S7c1; item-stock/data.md S7c1; ADR 0025; database and shared-contract rules relevant to the slice, including legacy backfill defaults, composite FKs, CHECKs, response optionality, strict request shapes, refinement base export, and enum parity.
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak menilai perilaku service/API di luar pemanggilan yang diperlukan untuk memahami kontrak.
## Reply W2

Verdict: APPROVED
Summary: [Certain] Kelima berkas yang ditugaskan selaras dengan kontrak S7c1 dan aturan data yang diperiksa. Tidak ada temuan high atau medium yang terbuka.

Findings:
- None.

Coverage: stock.schema.ts dan test, tab.schema.ts dan test, item-stock-s7c1.migration.test.ts; backend/frontend rule catalogs yang relevan, testing-policy, backend/frontend code-review dan security-review checklists; api.md dan data.md S7c1; migrasi serta schema yang diuji pada test. Skema Daftar, saldo per gudang, tab, nullable Ringkasan available_qty, constraint LEGACY defaults dan CHECK refusal paths diperiksa.
Limitations: Tidak menjalankan test atau gate sesuai instruksi; tidak meninjau implementasi layanan di luar klaim yang dibutuhkan untuk kontrak. Tidak menilai migrasi pada database runtime secara independen.
## Reply W3

Verdict: APPROVED
Summary: [Certain] Semua transfer calls yang ditetapkan cocok dengan method, path, schema, dan permission route backend; error code yang diminta ditemukan pada implementasi service atau ledger terkait.

Findings:
- None.

Coverage: apps/api/src/modules/application/warehouse/transfer/transfer.route.ts; transfer.controller.ts; transfer.service.ts; apps/api/src/lib/item-stock-ledger.ts; apps/api/src/modules/application/warehouse/transfer/internal/transfer-item.shared.ts; internal/transfer.shared.ts; apps/web/src/features/warehouse/transfer/transfer.service.ts; use.transfer.ts; docs/reviews/2026-12-04-item-stock-s7c1-fe-security.md. Checked route method/path/schema/permission mappings, UI calls and command error handling, named error-code producers, idempotency and version handling, and cited review/security evidence.
Limitations: No tests or gates run, as instructed. Review was limited to the requested integration slice and its dependency paths; unrelated transfer endpoints and scenarios were not re-reviewed.
## Reply W4

Verdict: APPROVED
Summary: [Likely] Reviewed the S7c1 record slice against the plan decisions, module documentation, UI message rows, and transfer error table. No contradicted claim was established in the inspected evidence.

Findings:
- None.

Coverage: docs/modules/warehouse/item-stock/README.md, flow.md, ui.md; docs/modules/warehouse/transfer/api.md, data.md; plan decisions and S7c1 ledger; item-stock ledger reservation rules; transfer service reduction handling. Applied the relevant backend and frontend rule references and review checklist topics for the documentation claims inspected.

Limitations: Did not run tests or gates per instruction. Could not check every UI string against its implementation because the scoped web source path lookup did not identify the component; no finding is inferred from that gap.
## Reply W5

Verdict: APPROVED
Summary: [Certain] The specified low findings R2-S1-F1..F3, R2-S2-F1, and R2-S3-F1..F2 are fixed in the reviewed delta. The converted my-tasks HTTP suite preserves the AC22 approval/send progression and AB3 count-to-tab equality and scope checks; I found no open high or medium issue.

Findings:
- None.

Coverage: Reviewed all five requested files at b91d21b0c and their diff from f8bfb412f, including transfer form save/error handling, reduction refresh/retry, Good/Reject/Hold column metadata and rendering, and my-tasks route scenario assertions. Applied relevant frontend/backend conventions and security considerations plus testing-policy expectations; followed existing workflow/query hooks and test route helpers.
Limitations: Did not run tests or gates, as instructed. Did not independently verify author-reported parity, backend-verify, or security results.