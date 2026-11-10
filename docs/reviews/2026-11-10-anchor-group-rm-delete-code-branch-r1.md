# Anchor group item removal on RM soft delete — CODE review r1 (branch)

Date: 2026-11-10
Stage: CODE, whole branch (Standard tier, job `hotfix`, review cap 2)
Reviewed commit: c8cb4682 (branch `hotfix/anchor-group-rm-delete`, diff `f958e27a..c8cb4682`)
Builder: Claude Code (claude-fable-5)
Reviewer: AGY CLI 1.5.3, `gemini-3.8-flash-high`, `agy --mode plan --sandbox`, new session (user choice 2026-11-10)

The reviewer read the saved diff file and the changed files. It ran no command.

## Reply (verbatim)

```text
Verdict: APPROVED
Summary: **[Certain]** Implementasi hotfix pada commit `c8cb4682` secara tepat menyelesaikan gejala hilangnya baris tester di produksi sesuai spesifikasi BR18 dan rencana kerja tanpa menimbulkan regresi atau pelanggaran arsitektur modular monolith. Penghapusan item grup anchor dilakukan secara atomik di dalam transaksi [`softDelete`](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/api/src/modules/application/inventory/rm/rm.service.ts#L287-L316) dengan row lock `FOR UPDATE`, serialisasi terhadap mutasi grup anchor bebas deadlock, uji integritas mencakup pengujian 401/403 dan race condition deterministik, serta kontrak wire API tetap terjaga (`{ deleted: true }`).

Findings:
none

Coverage:
- Dokumen tata kelola & modul: [AGENTS.md](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/AGENTS.md), [product-context.md](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/docs/product-context.md), [2026-11-10-anchor-group-rm-delete.md](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/docs/plans/2026-11-10-anchor-group-rm-delete.md), [2026-11-10-anchor-group-rm-delete-be-security.md](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/docs/reviews/2026-11-10-anchor-group-rm-delete-be-security.md), [2026-11-10-anchor-group-rm-delete-plan-r1.md](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/docs/reviews/2026-11-10-anchor-group-rm-delete-plan-r1.md), serta dokumentasi modul [README.md](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/docs/modules/forecast/anchor-group/README.md), [data.md](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/docs/modules/forecast/anchor-group/data.md), [flow.md](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/docs/modules/forecast/anchor-group/flow.md), [api.md](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/docs/modules/forecast/anchor-group/api.md), dan [ui.md](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/docs/modules/forecast/anchor-group/ui.md).
- Kode sumber backend dan frontend:
  - [`apps/api/src/modules/application/inventory/rm/rm.service.ts`](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/api/src/modules/application/inventory/rm/rm.service.ts#L284-L316) ([`softDelete`](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/api/src/modules/application/inventory/rm/rm.service.ts#L287), type [`RemovedAnchorGroupItem`](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/api/src/modules/application/inventory/rm/rm.service.ts#L285))
  - [`apps/api/src/modules/application/inventory/rm/rm.controller.ts`](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/api/src/modules/application/inventory/rm/rm.controller.ts#L62-L72) ([`softDeleteHandler`](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/api/src/modules/application/inventory/rm/rm.controller.ts#L62))
  - [`apps/api/src/modules/application/inventory/rm/rm.route.ts`](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/api/src/modules/application/inventory/rm/rm.route.ts#L105-L109) (`DELETE /:slug`, otorisasi `inventory:rm:delete`)
  - [`apps/api/src/modules/application/forecast/rm/anchor-group/anchor-group.read.shared.ts`](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/api/src/modules/application/forecast/rm/anchor-group/anchor-group.read.shared.ts#L91-L108) ([`missingRoleReasons`](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/api/src/modules/application/forecast/rm/anchor-group/anchor-group.read.shared.ts#L95), [`evaluateStoredGroups`](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/api/src/modules/application/forecast/rm/anchor-group/anchor-group.read.shared.ts#L101), [`loadValidAnchorGroups`](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/api/src/modules/application/forecast/rm/anchor-group/anchor-group.read.shared.ts#L248-L277))
  - [`apps/api/src/modules/application/forecast/rm/anchor-group/anchor-group.service.ts`](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/api/src/modules/application/forecast/rm/anchor-group/anchor-group.service.ts#L160-L362) (`prepareItems`, `lockGroup`, `create`, `update`, `remove`, `previewInSnapshot`)
  - [`apps/api/prisma/schema.prisma`](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/api/prisma/schema.prisma#L1975-L2011) (model `RmAnchorGroup`, `RmAnchorGroupItem`)
  - [`apps/web/src/features/inventory/rm/rm.service.ts`](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/web/src/features/inventory/rm/rm.service.ts#L57-L58) (`softDelete` wire contract `{ deleted: boolean }`)
- Pengujian backend:
  - [`apps/api/src/test/inventory/rm/rm.service.test.ts`](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/api/src/test/inventory/rm/rm.service.test.ts#L408-L523) (6 kasus BR18 termasuk held-lock race test `waitForLockWait`)
  - [`apps/api/src/test/inventory/rm/rm.routes.test.ts`](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/api/src/test/inventory/rm/rm.routes.test.ts#L295-L345) (uji 401, 403, 200, dan audit logging BR18)
  - [`apps/api/src/test/forecast/rm/anchor-group/anchor-group.read.shared.test.ts`](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/api/src/test/forecast/rm/anchor-group/anchor-group.read.shared.test.ts#L61-L77) (4 unit test `missingRoleReasons`)
  - [`apps/api/src/test/forecast/rm/anchor-group/anchor-group.read.test.ts`](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/api/src/test/forecast/rm/anchor-group/anchor-group.read.test.ts#L99-L124) (uji isolasi planning source untuk member/anchor soft delete)
  - [`apps/api/src/test/forecast/rm/anchor-group/anchor-group.routes.test.ts`](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/api/src/test/forecast/rm/anchor-group/anchor-group.routes.test.ts#L459-L470) (uji invalid reasons dan 409 preview)

### Coverage (owasp.md)
- Idempotency: not found: soft-delete tidak memposting stok, uang, atau dokumen transaksi; panggilan berulang mengembalikan 400 "Raw material sudah berada pada status deleted" di bawah row lock (diuji di [`rm.service.test.ts`](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/api/src/test/inventory/rm/rm.service.test.ts#L397-L401)).
- Race conditions: not found: [`softDelete`](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/api/src/modules/application/inventory/rm/rm.service.ts#L287) mengeksekusi locked check-then-act di dalam transaksi dengan `SELECT id FROM raw_materials WHERE slug = ${slug} FOR UPDATE` (D14); anchor group save mengambil `FOR SHARE` pada baris RM yang sama. Urutan lock terhadap create/update/remove anchor group dan RM update konsisten tanpa siklus deadlock; diuji secara deterministik dengan `waitForLockWait` di [`rm.service.test.ts`](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/api/src/test/inventory/rm/rm.service.test.ts#L410-L436).
- N+1: not found: [`softDelete`](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/api/src/modules/application/inventory/rm/rm.service.ts#L287) menjalankan 4 statement terindeks tanpa loop (D09); [`missingRoleReasons`](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/api/src/modules/application/forecast/rm/anchor-group/anchor-group.read.shared.ts#L95) beroperasi in-memory pada `group.items` yang dimuat secara batch oleh [`evaluateStoredGroups`](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/api/src/modules/application/forecast/rm/anchor-group/anchor-group.read.shared.ts#L101) tanpa menambah query DB.
- A01 Access control / API1 / API5 / API7: not found: endpoint `DELETE /api/app/inventory/rm/:slug` dilindungi `requirePerm("inventory:rm:delete")` (S01); diuji untuk 401 tanpa token dan 403 tanpa permission (`is_system: false`) di [`rm.routes.test.ts`](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/api/src/test/inventory/rm/rm.routes.test.ts#L311-L320); efek konfigurasi lintas-kunci dicatat sebagai abuse case AB7 (S01, S02). Tenant isolation: n/a (S09). SSRF: n/a.
- A02 Misconfiguration / API8: not found: tidak ada perubahan konfigurasi server, header, CORS, atau variabel lingkungan.
- A03 Supply chain: n/a: tidak ada dependensi eksternal yang diubah atau ditambahkan.
- A04 Cryptography: n/a: tidak menyentuh secret, token, paseto, atau kriptografi.
- A05 Injection: not found: raw query di [`softDelete`](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/api/src/modules/application/inventory/rm/rm.service.ts#L293) menggunakan tagged template SQL `tx.$queryRaw` dengan binding parameter `slug` (D04, BSEC003) yang telah divalidasi via `ParamRMSchema`.
- A06 Insecure design / API6: not found: abuse-case walk telah diverifikasi; AB7 disetujui secara desain (user decision 2026-11-10) dengan pencatatan audit log lengkap.
- A07 Authentication / API2: not found: tidak ada perubahan pada alur autentikasi atau token.
- A08 Data integrity: not found: update `deleted_at` dan penghapusan `rm_anchor_group_items` berjalan atomik di dalam satu `$transaction` (D03); relasi foreign key `rm_id` tetap `Restrict`.
- A09 Logging and alerting: not found: [`softDeleteHandler`](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/api/src/modules/application/inventory/rm/rm.controller.ts#L62) memanggil `logActivity` dengan menyertakan nama grup, role, dan yield item yang terhapus (S02); tidak ada data sensitif yang dicatat (S03).
- A10 Exceptional conditions: not found: error 404 (`NotFoundError`) dan 400 (`BadRequestError`) dilempar sebagai subclass `AppError` di dalam transaksi sehingga rollback terjadi otomatis (E01); preview grup tanpa anchor mengembalikan 409 `ConflictError`, bukan 500 (diuji di [`anchor-group.routes.test.ts`](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/api/src/test/forecast/rm/anchor-group/anchor-group.routes.test.ts#L459-L470)).
- API3 Object properties: not found: respon endpoint `DELETE /:slug` tetap `{ deleted: true }` (200), tidak ada property privat yang bocor ke klien.
- API4 Resource consumption: not found: row lock dibatasi oleh timeout transaksi DB dan timeout Hono 60 detik; tidak ada query unbounded.
- API9 Inventory: n/a: tidak ada route yang ditambah atau dihapus.
- API10 Third-party APIs: not found: `enqueueRMSheetSync` dijalankan di luar transaksi setelah commit (C04, J02) sebagai best-effort async job.

Limitations:
- Pengujian dinamis (`bun test`), convention linter, dan verifikasi CI gate tidak dijalankan langsung di sesi ini sesuai batasan penugasan reviewer independen ("Do not run tests or gates"). Verifikasi berpedoman pada bukti eksekusi autor yang tercatat (471 pass, 0 fail; gate exit 0; check:security PASS) serta inspeksi statis menyeluruh terhadap berkas kode, skema, dan test suite.
```

## Dispositions

No finding. Nothing to dispose.
