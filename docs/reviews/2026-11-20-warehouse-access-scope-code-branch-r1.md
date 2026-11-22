# CODE review r1 — warehouse access scope, whole branch

- Reviewed commit: `aeef654e5` (`feature/warehouse-access-scope`, base `ee56c6dbd`)
- Reviewer: Codex CLI 0.170.0, `gpt-6-luna`, effort `medium`, `codex exec -s read-only`, three slices in new sessions
- Builders: Claude Code (`claude:sonnet` for contract, be, fe; `claude:fable` for docs)
- Combined verdict: APPROVED (all three slices), 3 low findings

## Slice 1 reply

Verdict: APPROVED  
Summary: [Certain] Kontrak selaras dengan ADR 0008, BR14, dan plan T4. Parser menolak wildcard dan slug tidak valid; batas panjang cocok dengan prefix plus slug 255 karakter.

Findings:
- None

Coverage: AGENTS.md; docs/modules/warehouse/access-scope/{README.md,ui.md,api.md,flow.md}; docs/architecture/0008-scoped-permission-keys.md; docs/plans/2026-11-20-warehouse-access-scope.md; 12 file target di `packages/shared/src/rbac/`; bagian diff untuk kontrak tersebut; aturan backend/frontend dan checklist review; catatan CODE BE/FE r1–r2.

Limitations: Tes dan gate tidak dijalankan sesuai instruksi. `RTK.md` tidak tersedia di workspace.

## Slice 2 reply

Verdict: APPROVED  
Summary: [Certain] Kontrak stok, query backend, dan gate permission cocok. Satu temuan rendah: kode item duplikat dapat menghasilkan ID baris duplikat di tabel.

Findings:
- id: F1
  severity: low
  rule: FT08
  path: apps/web/src/features/warehouse/stock/components/stock-section.tsx:163
  evidence: Tabel memakai `row.code` sebagai ID. `apps/api/src/test/warehouse/stock/stock.service.test.ts:151-159` membuktikan dua Raw Material dapat memiliki kode sama: kode keluaran `COALESCE(barcode, slug)` dapat bertabrakan.
  fix: Sertakan ID item unik di DTO dan respons stok; gunakan ID itu sebagai `getRowId`.

Coverage: `AGENTS.md`; `docs/modules/warehouse/access-scope/{README.md,ui.md,api.md,flow.md}`; `docs/architecture/0008-scoped-permission-keys.md`; `docs/plans/2026-11-20-warehouse-access-scope.md`; backend dan frontend rule catalogs; checklist `backend-code-review`, `frontend-code-review`, `backend-security-review`; sepuluh file slice yang diminta; `apps/web/src/features/warehouse/stock/stock.queries.ts`; `apps/web/src/features/warehouse/components/detail.tsx`; `apps/api/src/modules/application/warehouse/stock/stock.controller.ts`; `apps/api/src/middleware/permission.ts`; `apps/web/src/features/auth/require-permission.ts`; `packages/shared/src/rbac/scoped-keys.ts`; `packages/shared/src/rbac/permission/permission.schema.ts`; `apps/web/src/test/warehouse/stock/stock.service.test.ts`; `apps/api/src/test/warehouse/stock/{stock.routes.test.ts,stock.service.test.ts}`; empat review CODE sebelumnya; hunk terkait pada diff branch utama.

Limitations: Tes dan gate tidak dijalankan, sesuai instruksi. Tanpa Git, kesesuaian workspace dengan `aeef654e5` tidak dapat diverifikasi. Diff Postman tidak dibuka karena di luar slice ini.

## Slice 3 reply

Verdict: APPROVED  
Summary: [Certain] Satu temuan rendah: AC1 menyebut enam gudang, tetapi tes hanya memeriksa dua fixture. Tabel API juga melewatkan respons 400 untuk beberapa operasi.

Findings:
- id: F1
  severity: low
  rule: T01
  path: docs/modules/warehouse/access-scope/README.md:146
  evidence: AC1 menjanjikan `warehouse:read` mengembalikan semua 6 gudang. Tes `warehouse.routes.test.ts` hanya mencari fixture `RT-WH-Sc` dan memeriksa dua gudang A dan B; tes tidak membuktikan jumlah enam.
  fix: Tambahkan tes yang memeriksa seluruh enam gudang, atau sesuaikan kriteria AC1 dengan data yang benar-benar diuji.

- id: F2
  severity: low
  rule: -
  path: docs/modules/warehouse/access-scope/api.md:16-18
  evidence: Daftar error PUT, DELETE, dan PATCH tidak mencantumkan 400. Kode menghasilkan 400 untuk perubahan tipe stok yang tidak valid (`warehouse.service.ts:55-56, 208`), penghapusan gudang yang sudah di trash (`:255`), dan pemulihan gudang aktif (`:292`). `BadRequestError` menetapkan status 400 (`apps/api/src/lib/errors.ts:19-21`).
  fix: Tambahkan 400 pada baris endpoint terkait, atau dokumentasikan kondisi tersebut di tabel Error cases.

Coverage: AGENTS.md; `docs/modules/warehouse/access-scope/{README.md,api.md,ui.md,flow.md}`; ADR 0008; entri `docs/product-context.md`; baris PRD; plan; kedua diff yang diberikan; `warehouse.route.ts`, `warehouse.service.ts`, `warehouse.shared.ts`, `stock/stock.route.ts`, `stock/stock.service.ts`; tes warehouse, stock, dan Role yang diperiksa; middleware permission; aturan backend/frontend; checklist backend-code-review, frontend-code-review, backend-security-review; review track sebelumnya.

Limitations: Tes, gate, dan browser tidak dijalankan sesuai instruksi.

## Dispositions (orchestrator)

- Slice 2 F1 (low, FT08): accepted risk, not fixed. Two RM rows share a table row id only when
  the barcode of one RM equals the slug of another (`COALESCE(barcode, slug)`). The backend
  paging is already stable by item id. A fix needs a new `id` field in the shared stock DTO,
  the backend response, and the frontend table: a contract change after the lock for a rare
  display case. Reported to the user under "Accepted risks".
- Slice 3 F1 (low, T01): accepted. README AC1 now says "every Warehouse, also the ones no scoped
  key names"; the route test proves that with its fixtures.
- Slice 3 F2 (low): accepted. `api.md` lists 400 on update, delete, and restore, with the
  existing conditions in Error cases (`apps/api/src/lib/errors.ts:20`).

Both doc fixes are in the commit after this record. They change no rule.
