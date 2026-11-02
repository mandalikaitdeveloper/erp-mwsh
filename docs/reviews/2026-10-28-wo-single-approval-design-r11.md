# Design review r11 — wo-single-approval

Reviewed commit: 137818d4 · Reviewer: codex-cli 0.163.0 · Model: gpt-6-luna · Effort: high · Mode: read-only

Verdict: REVISE  
Summary: [Certain] R1–r10 sebagian besar tertutup; kontrak API masih melanggar H01 dan belum merinci error endpoint. Perilaku log saat replay idempoten juga belum ditetapkan.

Findings:
- id: F1
  severity: medium
  rule: H01
  path: docs/modules/purchase/wo-single-approval/api.md:3,16,27
  evidence: Dokumen menyatakan schema berada di `packages/shared`, tetapi response settings ditulis inline sebagai `{ po_approval_enabled }`, dan schema financials dinyatakan lokal di `po/po.route.ts`. Keduanya wire schema yang perlu kontrak kanonis bersama.
  fix: Definisikan request/response schema dan DTO di `packages/shared`; sebutkan nama schema di API docs.

- id: F2
  severity: medium
  rule: H01
  path: docs/modules/purchase/wo-single-approval/api.md:10-16,18-43
  evidence: Endpoint submit, approve, amend, draft create/replace, dan financials merujuk ke “see the error table”. Tabel hanya mencantumkan sebagian error submit/approve, memakai wildcard `AMEND_*`, dan tidak merinci error lama atau 401/403 untuk beberapa endpoint draft.
  fix: Cantumkan status HTTP dan kode error per endpoint, termasuk error validasi draft dan auth; ganti wildcard `AMEND_*` dengan kode eksplisit.

- id: F3
  severity: low
  rule: S02, S11
  path: docs/modules/purchase/wo-single-approval/api.md:63-73; README.md:110
  evidence: Retry memakai `idempotency_key` yang sama; API docs juga menyatakan setiap handler POST/PATCH menulis activity log. AC16 mencegah change row kedua, tetapi tidak menetapkan apakah replay membuat activity log duplikat.
  fix: Tetapkan replay tidak membuat activity log kedua, lalu tambahkan pemeriksaan itu ke AC16.

Coverage: `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`; lima dokumen target pada commit `137818d4`; approval hierarchy purchase README; legacy `business-flow.md` §§2, 4, 5, 6; backend/frontend rule catalogs; review r1–r10 beserta disposisinya; seluruh klaim Codebase findings pada path Prisma, Work Order helper, candidate route/service, approval/PO/amend service, shared PO schema, dan permission registry. Bulk lock order, trigger race, idempotency replay, deployment gate, completeness gate, status, serta user decisions diperiksa.

Limitations: Tidak menjalankan tes atau gate, sesuai instruksi. Implementasi perubahan belum ditinjau; review ini terbatas pada desain dan bukti kode di commit target.

## Dispositions

- F1 accepted (H01): `ResponsePurchaseSettingsSchema` and `RequestPurchaseOrderFinancialsSchema` move to `@erp/shared` (the latter replaces the local `financialsSchema`, `po.route.ts:71-75`).
- F2 accepted: api.md lists errors per endpoint with HTTP status, code, and condition, including auth and the existing codes found in the services; `AMEND_*` replaced with explicit codes.
- F3 accepted: a replay writes no activity log; AC16 checks it.
