# Item master — DESIGN review r2

- Reviewed commit: `857c98a36`
- Reviewer: Codex CLI 0.169.0, model `gpt-6.1-sol`, effort high, `codex exec -s read-only`
- Author: Claude Code, `claude-opus-5-5`
- Raw output: `/tmp/item-master/design-r2.out`

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Review DESIGN commit `857c98a36`: 16 temuan r1 closed, 9 masih open, dan 4 temuan baru. Celah utama: urutan FK, identitas publik, permission lintas role, migrasi invariant, dan sinkronisasi.

Findings:

- id: F1
  severity: high
  rule: D03, H07, IM16, K9
  path: docs/modules/inventory/item-master/flow.md:39
  evidence: CLOSED. P1–P4 kini branch slices. Release menghentikan API dan worker sebelum backfill serta retarget seluruh consumer.
  fix: -

- id: F2
  severity: high
  rule: D01, D03, D13
  path: docs/modules/inventory/item-master/data.md:84
  evidence: STILL OPEN. Graf sudah benar, tetapi urutan hanya melepas FK rantai QC sebelum mengganti seluruh `rm_id`. FK `purchase_order_items.rm_id` masih menunjuk `raw_materials` (`apps/api/prisma/schema.prisma:1566`). Menggantinya dengan UUID FG yang tidak ada pada `raw_materials` gagal sebelum langkah pemasangan FK baru. Checklist:88 juga masih menyebut empat kolom ber-FK komposit sebagai “without an FK”.
  fix: Nyatakan urutan lengkap: buat target role, lepas FK master dan rantai terkait, remap seluruh child, lalu pasang serta validasi FK baru. Koreksi checklist.

- id: F3
  severity: high
  rule: IM17, Q3
  path: docs/modules/inventory/item-master/data.md:165
  evidence: CLOSED. Overlap biasa mengambil sisi nonzero. Hanya empat key Q3 mengambil FG, termasuk `qty_before`.
  fix: -

- id: F4
  severity: high
  rule: D03, D13
  path: docs/modules/inventory/item-master/data.md:139
  evidence: CLOSED. BF-P3 menolak dua quantity nonzero pada key issuance sama. Baris :166 menetapkan pemenang quantity dan metadata lock.
  fix: -

- id: F5
  severity: medium
  rule: D07, H06, IM18
  path: docs/modules/inventory/item-master/data.md:142
  evidence: STILL OPEN. BF-P6 hanya memeriksa slug item hasil merge, bukan benturan dengan alias lama. Contoh valid: pasangan F/R memiliki slug `bar`/`foo`; pasangan G/S memiliki slug `foo`/`baz`. Item baru mempunyai slug `bar` dan `foo`, sehingga BF-P6 lolos. Namun `/inventory/rm/foo` sekaligus menjadi alias lama R→F dan slug item G yang kini memiliki role RM.
  fix: Tetapkan namespace serta prioritas resolusi alias per role. Periksa benturan canonical slug dengan seluruh legacy alias saat backfill dan create berikutnya. Tambahkan acceptance case tersebut.

- id: F6
  severity: high
  rule: D12–D14, IM9, IM10
  path: docs/modules/inventory/item-master/flow.md:73
  evidence: CLOSED untuk guard operasional r1. Add FG memeriksa saldo dan issuance pecahan. Remove RM memeriksa HOLD dan QC terbuka setelah item lock.
  fix: -

- id: F7
  severity: medium
  rule: D11, D13, IM7
  path: docs/modules/inventory/item-master/data.md:70
  evidence: CLOSED. Graf menyatakan target, `onDelete`, serta pemisahan konfigurasi Cascade dan histori Restrict.
  fix: -

- id: F8
  severity: high
  rule: D14, S12, IM9
  path: docs/modules/inventory/item-master/README.md:77
  evidence: CLOSED pada aturan utama. IM9 mencakup setiap issuance writer. API:16 dan flow:84 mewajibkan validasi role serta whole quantity setelah item lock.
  fix: -

- id: F9
  severity: high
  rule: S01, D12, D14, IM5
  path: docs/modules/inventory/item-master/flow.md:84
  evidence: CLOSED. Role, permission, dan business guard dibaca setelah lock, termasuk status, Trash, restore, clean, dan import.
  fix: -

- id: F10
  severity: medium
  rule: D14
  path: docs/modules/inventory/item-master/flow.md:84
  evidence: CLOSED. Semua item ID diurutkan ascending dan dikunci bersama sebelum balance. Recipe, Prodev, PO, serta import tercakup.
  fix: -

- id: F11
  severity: high
  rule: D14, Prodev BR12
  path: docs/modules/inventory/item-master/README.md:80
  evidence: CLOSED untuk bypass shared-field r1. IM12 mencakup writer FG/RM, bulk action, Trash, import, dan role removal.
  fix: -

- id: F12
  severity: high
  rule: S01, FS01, IM5
  path: docs/modules/inventory/item-master/api.md:32
  evidence: CLOSED. Restore menggunakan delete key. Matriks mencakup clean, force delete, serta revival melalui import. UI:17 mengikuti seluruh key yang diperlukan.
  fix: -

- id: F13
  severity: high
  rule: S05, H04, IM19
  path: docs/modules/inventory/item-master/README.md:87
  evidence: STILL OPEN. IM19 mempertahankan fragrance write guard hanya pada “RM view”. Matriks API:26 meminta dua inventory write key untuk shared fields, tanpa guard fragrance pada jalur FG. Actor dengan kedua inventory write key tetapi tanpa `supplier:fragrance:read` dapat mengubah nama/unit melalui FG. Operasi sama melalui RM ditolak oleh `rm.service.ts:44–49,209–215`; key akses berasal dari `rm.controller.ts:13`.
  fix: Terapkan fragrance write guard pada seluruh writer shared item, termasuk FG edit, bulk action, dan import. Pertahankan stripping field supplier pada read/report.

- id: F14
  severity: high
  rule: S13, S17, IM18
  path: docs/modules/inventory/item-master/data.md:167
  evidence: CLOSED. Movement dan condition document mendapat `item_id`; identitas posting lama tetap utuh. BF-P7 dan RC6 mencakup orphan yang membutuhkan keputusan eksplisit.
  fix: -

- id: F15
  severity: high
  rule: S13, QC BR8
  path: docs/modules/inventory/item-master/flow.md:102
  evidence: CLOSED untuk pemilihan identitas r1. Reversal sebelum cutover memakai stored `fg_id` dan identitas RM lot, bukan pasangan terkini.
  fix: -

- id: F16
  severity: medium
  rule: IM13, H06
  path: docs/modules/inventory/item-master/flow.md:110
  evidence: STILL OPEN. Tabel menetapkan `RM_ENGINE` membaca stored RM forecast, tetapi belum menentukan sumber history setelah self recipe diabaikan. `rm-forecast.run.shared.ts:580` memakai `fetchBomSalesMap` untuk RM regular. Helper tersebut mengembalikan map kosong tanpa recipe (`rm-forecast.bom.shared.ts:20–33`). Dual-role tanpa recipe dapat kehilangan penjualan sendiri pada run berikutnya.
  fix: Definisikan history usage dual-role untuk engine, safety, dan Riwayat Pemakaian: own issuance serta konsumsi BOM lain, dengan aturan antiduplikasi. Tambahkan contoh tanpa recipe.

- id: F17
  severity: high
  rule: H06, S24, IM18
  path: docs/modules/inventory/item-master/api.md:70
  evidence: STILL OPEN. Soft removal menyediakan tombstone selama item masih ada, tetapi clean/retention menghapus item dan role (`data.md:119`). Kontrak `updated_since` tidak membatasi umur watermark (`packages/shared/src/integration/catalog/catalog.schema.ts:59–73`). Consumer yang kembali setelah penghapusan dapat kehilangan tombstone. FG `KA-0.4MM` juga tidak dimigrasikan maupun mendapat legacy ref (`data.md:162,179`), sehingga adapter berbasis item tidak mengirim penghapusannya.
  fix: Tetapkan sumber tombstone yang bertahan setelah clean/retention, termasuk pengecualian KA. Tetapkan kebijakan watermark lama dan full resync tanpa mengubah wire shape yang disepakati.

- id: F18
  severity: medium
  rule: D11
  path: docs/modules/inventory/item-master/data.md:119
  evidence: CLOSED. Clean/retention kini membedakan composition role dari business references dan menghapus child konfigurasi serta role sebelum item.
  fix: -

- id: F19
  severity: medium
  rule: IM17, H06
  path: docs/modules/inventory/item-master/data.md:176
  evidence: STILL OPEN. BF-P4 sudah mewajibkan FG KA berada di Trash, tetapi RC2 meminta active FG role = `live FG − 1`. Pengecualian KA terhitung dua kali. Selain itu, role aktif berarti `removed_at IS NULL`; role item di Trash tidak otomatis removed. Hitungan role aktif saja tidak sama dengan hitungan master live.
  fix: Tulis predicate rekonsiliasi lengkap. Untuk role live, join item dengan `deleted_at IS NULL` dan role dengan `removed_at IS NULL`. Jangan kurangi KA lagi dari jumlah live.

- id: F20
  severity: medium
  rule: Q5
  path: docs/plans/2026-11-14-item-master-impact-checklist.md:132
  evidence: CLOSED. IM-RB-W01 kini memeriksa key serta assignment tetap sama dan melarang remap.
  fix: -

- id: F21
  severity: medium
  rule: FD05, J02, IM20
  path: docs/modules/inventory/item-master/flow.md:121
  evidence: STILL OPEN. Enqueue hanya dilakukan ketika item masih memiliki role. Setelah FG role dihapus, kondisi FG false sehingga baris sheet FG lama tidak mendapat delete job. Worker sekarang membedakan upsert/delete (`inventory/fg/sheet/sheet.service.ts:45–71`). Saat backfill mengganti slug RM pasangan dengan slug FG, pencarian berdasarkan slug baru juga dapat menambahkan baris tanpa membersihkan slug lama (`inventory/rm/sheet/sheet.service.ts:53–58`).
  fix: Tentukan enqueue berdasarkan role sebelum dan sesudah mutation: delete untuk role yang hilang, upsert untuk role aktif. Tetapkan resync/rekey sheet saat cutover.

- id: F22
  severity: high
  rule: S01, IM5, IM12, Prodev BR12
  path: docs/modules/inventory/item-master/flow.md:25
  evidence: STILL OPEN. Pengecualian finish mengasumsikan member Prodev hanya memiliki role FG. Namun Add RM tidak memiliki guard (:74), dan tabel planning mendukung member dual-role (:110). Member dapat mendapat RM role saat OPEN, lalu `prodev:finish` mengubah status RM tanpa `inventory:rm:write`. Adopsi grup juga belum membatasi dual-role (`docs/modules/prodev/README.md:198`).
  fix: Selaraskan aturan member dual-role, add role, adoption, finish, dan Prodev soft delete. Tegakkan asumsi FG-only atau dokumentasikan pengecualian permission yang aman untuk dual-role.

- id: F23
  severity: medium
  rule: FU10, DS-F04
  path: docs/modules/inventory/item-master/ui.md:45
  evidence: STILL OPEN. Mempertahankan “current fields” belum memenuhi dialog test meskipun role kedua dipindah. `fg-form-fields.tsx:37–115` sudah memiliki sembilan field produk: code, name, size, gender, category, unit, status, description, Others. Create juga merender planning dan grouping (`create.tsx:83–96`). DS-F04 membatasi delapan field dan satu group.
  fix: Pertahankan keputusan dialog satu role. Tentukan maksimal delapan field dalam satu group; pindahkan field tambahan ke aksi edit terpisah.

- id: F24
  severity: low
  rule: FD04, FU10, DS-F01, DS-F02, DS-W01
  path: docs/modules/inventory/item-master/ui.md:13
  evidence: CLOSED. Floorplan list report tercatat, primary create berada di judul (:25), mode paged disebut (:79–80), dan add-role memakai “Tambah”.
  fix: -

- id: F25
  severity: low
  rule: AGENTS.md discovery
  path: docs/modules/inventory/item-master/README.md:34
  evidence: CLOSED. Klaim SAP/Odoo kini ditandai sebagai asumsi belum terverifikasi, bukan bukti.
  fix: -

- id: F26
  severity: low
  rule: IM9, DS-F04, Q6
  path: docs/plans/2026-11-14-item-master-impact-checklist.md:249
  evidence: NEW. Coverage masih meminta whole-number check untuk “sellable-only”, padahal IM9 mencakup dual-role. Baris :443 masih meminta role selection pada create/edit; :446 meminta category screens, sedangkan README:49 menyatakan tidak ada category editor.
  fix: Selaraskan coverage: setiap item dengan FG role, role kedua melalui row action, dan category lookup tanpa editor baru.

- id: F27
  severity: high
  rule: D13, IM9, IM10, IM17
  path: docs/modules/inventory/item-master/data.md:137
  evidence: NEW. BF-P1–P7 belum memvalidasi invariant role pada hasil backfill. Pasangan live dengan FG qty 0 dan RM qty 2.5 lolos BF-P2, lalu menghasilkan item ber-role FG dengan saldo 2.5 (:165). RM issuance pecahan juga lolos bila sisi FG kosong. Pasangan dengan RM di Trash dan HOLD tersisa dapat menghasilkan FG-only item dengan HOLD (:153).
  fix: Tambahkan precondition terhadap keadaan hasil mapping: whole quantity untuk item ber-role FG dan HOLD hanya dengan active RM role. Hentikan migrasi pada pelanggaran; jangan membulatkan otomatis.

- id: F28
  severity: medium
  rule: H06, H04, IM8, IM10
  path: docs/modules/inventory/item-master/api.md:15
  evidence: NEW. Desain mengarahkan stock view FG/RM ke tabel sama, tetapi belum menentukan tampilan HOLD untuk dual-role. Mapper FG sekarang menganggap semua kondisi selain GOOD sebagai REJECT (`inventory/fg/stock/stock.service.ts:44–50`). Kontrak FG juga tidak memiliki `hold_qty` (`packages/shared/src/inventory/fg/stock/stock.schema.ts:35–41`). Retarget saja membuat HOLD QC terbaca sebagai REJECT.
  fix: Definisikan projection kondisi, physical total, dan filter pada kedua role view. Catat perubahan kontrak/UI FG atau pengecualian HOLD secara eksplisit.

- id: F29
  severity: medium
  rule: D12–D14, QC BR2, IM7
  path: docs/modules/inventory/item-master/flow.md:75
  evidence: NEW. Remove FG hanya ditahan last role dan Prodev. Dual-role item pada PO tujuan FG atau FG lot terbuka dapat kehilangan role FG. Handover kemudian mensyaratkan role tersebut (:91), sementara `destination_kind` incoming tetap immutable (`docs/modules/qc/handover-to-fg/README.md:55`). Pengadaan yang sebelumnya valid menjadi tertahan.
  fix: Tetapkan guard removal FG untuk komitmen PO/QC tujuan FG yang masih terbuka. Cakup pengecekan setelah item lock dan race dengan pembuatan dokumen.

Coverage: Seluruh lima dokumen item-master, ADR 0006, seluruh impact checklist sebagai coverage list, vocabulary product-context, review/disposisi r1, AGENTS.md, dan CLAUDE.md diperiksa. Katalog backend/frontend, D rules, schema-design, checklist auth/security, serta DESIGN bagian screen patterns diterapkan. Klaim schema/FK, ledger, issuance, pair, Prodev guard, supplier access, cache, sheet, stock condition, forecast RM, QC handover, dan integration catalog dicocokkan dengan kode. Aturan FG P1–P15/F1–F3, PS1–PS8, anchor BR5/BR8 beserta dependensinya, QC BR1–BR8, dan Prodev BR12 diperiksa.

- Idempotency: not found — kontrak existing stock/QC dan ledger diperiksa; implementasi baru belum tersedia.
- Race conditions: found — F22, F29; protokol item lock diperiksa.
- N+1: not found — source planning, projection, dan mapper memakai batch; kode baru belum tersedia.
- A01 Access control / API1 / API5 / API7: found — F13, F22. Tenant n/a sesuai S09; tidak ada URL fetch baru.
- A02 Misconfiguration / API8: n/a — tidak ada perubahan konfigurasi.
- A03 Supply chain: n/a — tidak ada dependency baru.
- A04 Cryptography: n/a — tidak ada perubahan kriptografi.
- A05 Injection: not found — reuse tagged SQL diperiksa; SQL migrasi baru belum tersedia.
- A06 Insecure design / API6: found — F5, F16, F23, F27–F29.
- A07 Authentication / API2: n/a — mekanisme autentikasi tidak berubah.
- A08 Data integrity: found — F2, F17, F19, F21, F27.
- A09 Logging and alerting: not found — activity log tercatat; alerting tidak berubah.
- A10 Exceptional conditions: found — F2, F19; precondition dan prosedur restore diperiksa.
- API3 Object properties: found — F13.
- API4 Resource consumption: not found — reuse batch, pagination, dan chunk import diperiksa; batas schema baru belum tersedia.
- API9 Inventory: found — F17; perubahan Postman tercantum.
- API10 Third-party APIs: n/a — tidak ada integrasi pihak ketiga baru.

Limitations: Tidak mengubah file atau menjalankan tes, gate, migrasi, browser, maupun query database. Angka produksi dan empat key Q3 belum diverifikasi live. `RTK.md` tidak tersedia; CodeGraph MCP tidak terhubung, sehingga pemeriksaan memakai sumber langsung. Review ini menilai desain, bukan keberhasilan implementasi. Pemeriksaan akhir: HEAD tetap `857c98a36`, worktree bersih.


## Dispositions (author)

Closed by the reviewer: F1, F3, F4, F6, F7, F8, F9, F10, F11, F12, F14, F15, F18, F20, F24, F25.

| ID | Sev | Disposition | Fix |
|---|---|---|---|
| F2 | high | accepted | data.md: full retarget order (fill role tables → drop every incoming and chain FK → remap → add FKs → validate); checklist IM-DB-C03 corrected |
| F5 | medium | accepted | IM21 + BF-P9: canonical slug never equals a legacy slug of another item; lookup order canonical then legacy per menu source; AC12 |
| F13 | high | accepted | IM19: fragrance write guard on every shared-field writer of an item with an active RM role (FG edit, bulk, import); AB13 |
| F16 | medium | accepted | flow.md RM planning: usage history = own `item_issuances` + BOM consumption of other recipes; `fetchBomSalesMap` gains the own-issuance term |
| F17 | high | accepted | IM22 + `item_catalog_tombstones` (no FK, never deleted): written at clean Trash, retention, and for FG `KA-0.4MM`; AC11 extended |
| F19 | medium | accepted | RC2 predicate: live item joined to an active role row; `KA-0.4MM` not subtracted again |
| F21 | medium | accepted | IM20: sheet jobs from roles before and after (upsert / delete); one-time sheet rekey at the release |
| F22 | high | accepted | IM12: a Prodev member stays FG-only (RM add refused for an open member; adoption only without an active RM role); finish exception justified; AB14 |
| F23 | medium | rejected with evidence | The design adds no field to the create dialog. The 9 fields and the planning and grouping groups exist today (`fg-form-fields.tsx:37-115`, `create.tsx:83-96`, file history from 2026-10-09). Fixing that debt is out of scope (AGENTS.md coding guideline 6); recorded as an open question and in SOP decisions |
| F26 | low | accepted | Checklist: IM9 wording, role row actions instead of form selection, category lookup without an editor |
| F27 | high | accepted | BF-P8: role invariants checked on the mapped result; no rounding |
| F28 | medium | accepted | FG stock response gains `hold_qty` (additive); each condition maps to its own field; AC13; ui.md FG stock view |
| F29 | medium | accepted | Remove FG role refused with an open PO line to an FG warehouse or an open FG-kind QC lot or handover; document creation locks the item and needs the active role |
