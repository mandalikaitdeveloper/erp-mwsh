# Item master — DESIGN review r7 (change after approval)

- Reviewed commit: `57f0ad9eb` (diff `d09b4c3f0..57f0ad9eb`)
- Reviewer: Codex CLI 0.169.0, model `gpt-6.1-sol`, effort high, `codex exec -s read-only`
- Author: Claude Code, `claude-opus-5-5`
- Trigger: user decisions 2026-11-15 (PO lines and supplier prices reference `items`, general items)

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Desain `57f0ad9eb` masih memiliki satu temuan high, enam medium, dan satu low. Keputusan pengguna dipertahankan; masalah berada pada konsistensi aturan, kontrak pendukung, dan acceptance coverage.

Findings:

- id: F1
  severity: high
  rule: IM10, IM25, AC5, AC19
  path: docs/modules/inventory/item-master/flow.md:154
  evidence: Jalur baru mewajibkan FG-only melewati QC Incoming. Namun IM10 (`README.md:84`) membatasi HOLD pada item berperan RM. AC5 (`README.md:121`) bahkan mewajibkan posting HOLD FG-only ditolak. QC receive memang memposting HOLD (`apps/api/src/modules/application/qc/incoming/incoming.service.ts:832`). Akibatnya, receipt FG-only pada AC19 tertahan sebelum handover.
  fix: Selaraskan IM10 dan AC5 dengan penerimaan FG-only melalui QC. Tentukan batas HOLD untuk custody QC, guard pelepasan role, dan acceptance receive–decision–handover.

- id: F2
  severity: medium
  rule: IM2, IM15, D13
  path: docs/architecture/0006-item-master.md:55
  evidence: Extension baru mengizinkan general item tanpa role. Namun keputusan ADR:19 masih menyatakan “An item has one or two roles”. ADR:24–25 dan `README.md:37` masih menjamin PO hanya mereferensikan RM. `flow.md:92` juga mewajibkan active role untuk pembuatan dokumen PO. Selain itu, `data.md:93,198` masih memvalidasi semua child terhadap role row, walaupun PO dan supplier sekarang menunjuk `items`.
  fix: Perbarui cardinality ADR dan pengecualian FK PO/supplier. Pisahkan guard pembuatan PO dari guard QC. Nyatakan RC7 berdasarkan target aktual setiap FK dan rantai komposit.

- id: F3
  severity: medium
  rule: H06, IM15, IM25
  path: docs/modules/inventory/item-master/api.md:96
  evidence: Kontrak PO diperluas ke semua item, tetapi adapter integrasi (`api.md:70–79`) tidak membahas kedua endpoint `/api/integration/v1/purchase-orders`. Reader memakai `rm.barcode` dan `rm.raw_mat_category` (`apps/api/src/modules/integration/purchase-order/purchase-order.service.ts:24,84`). Schema baris integrasi strict (`packages/shared/src/integration/purchase-order/purchase-order.schema.ts:31–47`). Mapping FG/general, kebijakan baris tanpa QC, dan coverage receipt general belum ditetapkan.
  fix: Tambahkan mapping kedua endpoint dengan wire shape tetap. Tetapkan perlakuan GENERAL dan kuantitas receipt tanpa QC. Tambahkan baseline list/detail untuk PO FG-only, general, dan campuran.

- id: F4
  severity: medium
  rule: IM25, D12, D14, S11
  path: docs/modules/inventory/item-master/flow.md:155
  evidence: Aturan baru hanya menjelaskan receipt stok-nol. Jalur API/UI, partial receipt, replay, coverage, dan reversal belum dijelaskan. Entry receipt sekarang menolak receipt baru (`apps/api/src/modules/application/purchase/po/receipt/receipt.service.ts:205–208`). Reversal tanpa lot QC masuk jalur legacy yang memeriksa saldo lalu mengurangi stok (:363–408). Receipt general tanpa lot dan tanpa stok membutuhkan perlakuan berbeda.
  fix: Tetapkan entry penerimaan general, pencatatan receipt, dan perhitungan status PO. Definisikan reversal tanpa perubahan stok. Tambahkan acceptance partial receipt, replay, concurrent receipt, reversal, dan PO campuran.

- id: F5
  severity: medium
  rule: S01, S05, IM5, IM24
  path: docs/modules/inventory/item-master/api.md:89
  evidence: Endpoint baru memakai `inventory:item:*`, tetapi matriks :23–36 hanya mencakup FG/RM/dual-role. IM5 (`README.md:79`) menghitung permission dari active roles; general memiliki nol role. Kontrak hanya menyebut penolakan general oleh role endpoints (:96), tanpa aturan eksplisit penolakan slug ROLE oleh general endpoints. Batas otorisasi edit, status, Trash, restore, dan clean belum lengkap.
  fix: Tambahkan kolom GENERAL pada matriks dan cabang eksplisit pada IM5. Wajibkan general-only lookup pada seluruh endpoint general. Tambahkan kasus token `item:*` mengakses slug ROLE, serta 401/403 untuk endpoint baru.

- id: F6
  severity: medium
  rule: IM19, IM26, D13, D14, T11
  path: docs/modules/inventory/item-master/README.md:100
  evidence: IM26 mengizinkan supplier/price untuk FG-only dan general. Namun kontrak pengelolaannya belum ada. FG view tetap melarang RM-only fields (:93); form general tidak mencantumkan supplier (`ui.md:106`). Writer existing melalui `syncSuppliers` mengunci `raw_materials` (`apps/api/src/modules/application/inventory/shared/rm-write.shared.ts:123–136`). Tidak ada AC/AB untuk supplier FG/general atau perluasan preferred supplier.
  fix: Tentukan operasi, UI, dan permission pengelolaan supplier per item. Pertahankan IM19 dan partial unique `supplier_materials_one_preferred_per_rm` pada kolom yang kini berisi item id. Tambahkan acceptance fragrance denial, penyaringan harga, dan concurrent preferred-supplier writes untuk FG/general.

- id: F7
  severity: medium
  rule: IM2, IM24, D11, T11
  path: docs/modules/inventory/item-master/README.md:131
  evidence: AC18–20 dan AB16 mencakup pembelian, receipt, role endpoint, dan pemalsuan kind. Belum ada AC/AB untuk larangan general masuk forecast, planning, resep, Prodev, sales, atau katalog. Larangan konversi melalui import juga belum tercakup. Lifecycle/status general tidak masuk tabel create/status (`flow.md:21–33`). Clean/retention general tanpa role belum memiliki acceptance case.
  fix: Tambahkan acceptance pengecualian general pada seluruh status, serta penolakan konversi melalui import. Tetapkan default/allowed status. Cakup Trash–restore, clean/retention tanpa referensi, Restrict ketika memiliki PO/supplier, dan reservasi SKU setelah penghapusan.

- id: F8
  severity: low
  rule: IM24
  path: docs/modules/inventory/item-master/ui.md:106
  evidence: Form general menambahkan “Deskripsi”. Namun model hanya menempatkan `description` pada `FinishGoodDetail` (`data.md:56`). General tidak pernah memiliki role row. Penyimpanan dan kontrak field tersebut belum ditentukan.
  fix: Tentukan pemilik field description untuk general, atau hapus field tersebut dari form desain.

Coverage: Seluruh diff tersimpan diperiksa terhadap lima dokumen modul, ADR 0006, dan konteks review r1–r6. Pemeriksaan mencakup IM rules, permission matrix, FK graph, urutan drop–remap–add, mapping backfill, RC1–RC8, rantai QC, kedua Integration API PO readers, IM19, preferred-supplier partial unique, lifecycle general, SKU registry, dan status. FD04 mencatat mode paged 25; implementasi URL state belum dinilai.

- Idempotency: found — F4.
- Race conditions: not found pada urutan lock desain; coverage supplier perlu dilengkapi melalui F6.
- N+1: not found pada reader integrasi yang diperiksa; coverage memakai query set-based.
- A01 Access control / API1 / API5 / API7: found — F5; SSRF n/a, tanpa outbound baru. Tenant n/a menurut S09.
- A02 Misconfiguration / API8: n/a — konfigurasi tidak berubah.
- A03 Supply chain: n/a — dependency tidak berubah.
- A04 Cryptography: n/a — kriptografi tidak berubah.
- A05 Injection: not found pada query pendukung yang dibaca.
- A06 Insecure design / API6: found — F1, F4, F7.
- A07 Authentication / API2: n/a — autentikasi tidak berubah.
- A08 Data integrity: found — F1, F4.
- A09 Logging and alerting: n/a — mekanisme tidak berubah; implementasi baru belum dinilai.
- A10 Exceptional conditions: found — F1, F4.
- API3 Object properties: found — kontrak supplier belum lengkap, F6.
- API4 Resource consumption: not found pada pilihan pagination desain; implementasi belum dinilai.
- API9 Inventory: found — adapter PO belum dicakup, F3.
- API10 Third-party APIs: n/a — tidak ada konsumsi API baru.

Limitations: Review desain statis berdasarkan diff tersimpan dan konteks filesystem. Tidak menjalankan git, tes, gate, migrasi, browser, atau query database. Tidak mengubah file. Keterikatan dokumen filesystem pada commit tidak diverifikasi melalui git. `RTK.md` tidak tersedia.


## Dispositions (author)

| ID | Sev | Disposition | Fix |
|---|---|---|---|
| F1 | high | accepted | IM10: `HOLD` for any role item in a QC_INCOMING warehouse, RM-only outside it; FG role removal refused with an open QC lot; AC5 and AC19 rewritten (receive → decision → handover) |
| F2 | medium | accepted | ADR cardinality and FK sentence; README recommendation; flow.md PO guard separated from the QC guard; RC7 and retarget step 5 by the actual FK target |
| F3 | medium | accepted | api.md Integration PO list and detail mapping with the strict wire shape, received quantity per item kind, new FG-only, general, and mixed PO cases |
| F4 | medium | accepted | flow.md general receipt: endpoint, idempotency key, PO then item lock, partial receipts, mixed PO status, stock-free reversal; AC23 |
| F5 | medium | accepted | Permission matrix gains a General item column; IM5 branch; IM27 kind-only lookup (404) with AB17; 401/403 per general endpoint |
| F6 | medium | accepted | IM26: RM form keeps suppliers; FG-only and general items get a "Supplier & Harga" row action with the screen write key; fragrance guard and preferred-supplier unique per item; AC24 |
| F7 | medium | accepted | IM27 status set and import refusal; AC21 exclusions, AC22 Trash, clean Restrict, SKU kept; AB18 |
| F8 | low | accepted | "Deskripsi" removed from the general item form |
