# Purchase CODE review, backend round 1

Reviewed commit: `b6e38fde77783c29588df56043ae9cf1976a074f`
Reviewer: AGY 1.5.9, `gemini-4-hydrogen-high`, effort high
The first attempt returned no verdict after a blocked MCP call. The bundled retry produced this verdict.

Verdict: APPROVED

## Summary

[Certain] Tidak ada temuan High atau Medium pada diff backend commit `b6e38fde77783c29588df56043ae9cf1976a074f` (T7–T10). Urutan kunci kebijakan (`takeSharedPolicyLock` / `takeExclusivePolicyLock` sebelum kunci baris PO), replay idempotensi sebelum validasi revisi kebijakan, penolakan revisi basi dua arah, cakupan kategori pada baris dan `total` di `GET /purchase/po/candidates/ready` serta `GET /purchase/po`, dan kompatibilitas rute/payload lama sudah konsisten dengan kontrak dan aturan yang diberikan.

## Findings

1. **Low** — **S22** — `apps/api/src/modules/application/purchase/po/candidates/ready.service.ts:39-47`
   [Certain] Pencarian `ILIKE` ber-wildcard awal pada `raw_materials.name`, `barcode`, dan `slug` tidak memakai indeks trigram (juga dicatat di laporan keamanan). Risiko DoS saat ini teredam karena kondisi `wo.month`, `wo.year`, dan `wo.status = 'APPROVED'` menyaring kandidat lebih dulu sebelum join PK ke `raw_materials`, dan panjang `search` serta `take` (maks 100) dibatasi. Namun, jika satu bulan memiliki ribuan WO disetujui, beban pencocokan string tetap meningkat; tambahkan indeks trigram jika volume bulanan bertambah besar.

2. **Low** — **D14 (Test gap)** — `apps/api/src/test/purchase/po/po-approval-policy-race.test.ts:281-286`
   [Certain] Tes `"concurrent submits share the lock and do not block each other"` hanya menjalankan satu panggilan `submit` di dalam `Promise.all([...])`. Implementasi produksi (`takeSharedPolicyLock` menggunakan `pg_advisory_xact_lock_shared` di `purchase-approval-policy.shared.ts:20-21`) sudah benar dan interaksi kunci eksklusif-vs-shared sudah teruji dua arah, tetapi skenario dua submit bersamaan saat shared lock ditahan belum benar-benar terverifikasi oleh tes ini.

3. **Low** — **S01 / D10 (Test gap)** — `apps/api/src/test/purchase/po/settings/approval-policy.routes.test.ts` & `apps/api/src/test/purchase/po/candidates/ready.routes.test.ts`
   [Certain] Middleware `forbidActAs` terpasang di `settings.route.ts:20`, tetapi belum ada tes rute untuk token act-as atau payload tanpa `expected_revision` pada `PUT /settings/approval-policy`. Di `ready.routes.test.ts`, alokasi dari PO `CANCELLED` (agar sisa kuota WO kembali tersedia) dan hidrasi label sumber `PRODEV` lewat endpoint `/ready` belum diuji langsung.

## Coverage

- **Policy lock, replay, dan konflik revisi (`purchase-approval-policy.shared.ts`, `approval.service.ts`, `decision-request.shared.ts`, `settings.service.ts`)**: [Certain] `submitPurchaseOrder` mengambil `takeSharedPolicyLock(tx)` sebelum `lockPurchaseOrder(tx, slug)` dan `updateApprovalPolicy` mengambil `takeExclusivePolicyLock(tx)` tanpa kunci PO, sehingga tidak ada siklus deadlock. `findDecisionReplay` berjalan sebelum `assertPolicyRevision`; `expected_policy_revision` hanya masuk ke `hashRequest` saat dikirim, sehingga replay request lama maupun baru tetap sukses setelah mode berubah, sementara key sama dengan revisi berbeda menghasilkan 409 `IDEMPOTENCY_CONFLICT`. Revisi basi atau hilang setelah perubahan runtime mengembalikan 409 `STALE_PURCHASE_APPROVAL_POLICY_REVISION` sebelum mutasi status/approval/change. Perubahan kebijakan tidak menyentuh PO `PENDING_APPROVAL`, dan mode langsung tetap memeriksa izin `publish`.
- **Otorisasi & audit (`settings.route.ts`, `settings.controller.ts`, `candidates.route.ts`)**: [Certain] Semua rute baru/berubah memakai `requirePerm` atau `requireAnyPerm` sebelum `validate` dan handler. `PUT /settings/approval-policy` dijaga `PURCHASE_PO_APPROVAL_POLICY_WRITES_ENABLED` (default `false`, 503 saat mati), menulis histori append-only (`purchaseOrderApprovalPolicyChange`) dalam transaksi yang sama, dan memanggil `logActivity` hanya jika mode berubah tanpa membocorkan teks `reason`.
- **Kompatibilitas kontrak (`settings.service.ts`, `po.service.ts`, `approval.service.ts`)**: [Certain] `GET /purchase/po/settings` mempertahankan bentuk ketat `{ po_approval_enabled }` (H06) mengikuti kebijakan efektif. `submit` tanpa `expected_policy_revision` tetap diterima selama kebijakan masih `inherited:*`. `GET /purchase/po` mempertahankan filter default (mengecualikan `DRAFT` dan `PENDING_APPROVAL` bila `scope` kosong) sementara `scope=open`, `scope=all`, `status=DRAFT`, `status=PENDING_APPROVAL`, dan pencarian `suppliers.name` konsisten antara path Prisma dan path SQL.
- **Cakupan kategori & paginasi (`ready.service.ts`, `po.service.ts`)**: [Certain] `ready.service.ts` menolak `query.category` di luar izin baca aktor dengan 403 dan menerapkan filter kategori SQL ke `COUNT(*)` maupun kueri halaman sebelum `LIMIT`/`OFFSET`, dengan urutan stabil `rm.name ASC, rm.id ASC, wo.id ASC`. Penentuan kategori `FRAGRANCE` konsisten antara filter dan proyeksi kolom `category`. Tidak ada kueri dalam loop (`findMany` dan `loadProdevProjectionLabels` dilakukan secara batch).

## Limitations

- [Certain] Tidak ada tool yang dijalankan dalam review ini (sesuai instruksi); hasil gate API (exit 0) dan 887 tes Purchase lulus bersumber dari laporan worker.
- [Certain] File di luar bundle diff tidak dibaca langsung, termasuk skema `@erp/shared` (`settings.schema.ts`, `candidates.schema.ts`, `approval.schema.ts`) untuk memeriksa batas `.max()`/`strict()` serta `prisma/schema.prisma` dan migrasi T6 (misalnya apakah `supplier_materials` memiliki unique index parsial untuk `is_preferred = true` agar join di `ready.service.ts:45` tidak menggandakan baris bila data kotor, serta definisi `CHECK` pada tabel histori kebijakan).

## Author dispositions

- F1: no index change. `apps/api/prisma/schema.prisma:902–903` declares trigram indexes for name and barcode. Slug is checked inside the approved monthly WO set. Actual planner use was not measured in this review.
- F2: accepted as a test-only follow-up. Run two submissions on different POs while the shared lock is held.
- F3: deferred. The changed routes already exercise 401/403, stale or blank settings and category scoping. Contract and service tests retain the associated validation cases.
