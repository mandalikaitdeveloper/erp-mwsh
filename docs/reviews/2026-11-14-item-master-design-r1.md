# Item master — DESIGN review r1

- Reviewed commit: `142c270a4`
- Reviewer: Codex CLI 0.169.0, model `gpt-6.1-sol`, effort high, `codex exec -s read-only`
- Author: Claude Code, `claude-opus-5-5`
- Raw output: `/tmp/item-master/design-r1.out`

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Desain commit `142c270a4` masih memiliki celah migrasi, invariant role, dan otorisasi. Cutover bertahap belum konsisten dengan K9; beberapa aturan dapat menghilangkan saldo atau memutus operasi historis.

Findings:

- id: F1
  severity: high
  rule: D03, H07, IM16, K9
  path: docs/modules/inventory/item-master/flow.md:103
  evidence: P1 membekukan master lama, tetapi retarget FK dijadwalkan P3/P4 pada checklist:96. Create FG sekarang membuat forecast param (`apps/api/src/modules/application/inventory/fg/fg.service.ts:291`), dengan FK ke `finish_goods` (`schema.prisma:445`). FG baru yang hanya berada di `items` akan gagal membuat param. Consumer P3/P4 juga masih membaca master beku.
  fix: Bedakan fase implementasi dan fase deployment. Tetapkan cutover atomik semua consumer terkait, atau desain transisi tanpa dual write. Hentikan API writer dan worker lama selama backfill.

- id: F2
  severity: high
  rule: D01, D03, D13
  path: docs/modules/inventory/item-master/data.md:71
  evidence: Dokumen menyebut beberapa kolom “without an FK today”. Padahal `qc_incoming_items.rm_id` masuk FK komposit (`schema.prisma:2407`), lalu `qc_lots.rm_id` masuk FK komposit berikutnya (:2447). `prodev_forecasts.fg_id` dan `prodev_sales_copies.fg_id` juga memiliki FK melalui member (:1064,1089). Remap RM pada PO harus mengikuti seluruh rantai tersebut.
  fix: Ganti daftar dengan graf FK aktual. Tetapkan urutan perubahan constraint dan remap PO → incoming item → lot dalam satu migrasi konsisten.

- id: F3
  severity: high
  rule: IM17, Q3
  path: docs/modules/inventory/item-master/data.md:137
  evidence: Semua key pasangan yang muncul pada kedua tabel memilih saldo FG. BF-P2 hanya menolak overlap ketika kedua saldo nonzero. Skenario FG=0, RM=10 di luar empat pengecualian lolos precondition, lalu bermigrasi menjadi 0. Ini juga bertentangan dengan rekonsiliasi jumlah pada checklist:459.
  fix: Batasi kemenangan saldo FG pada empat key Q3. Pertahankan saldo nonzero untuk overlap zero/nonzero. Tetapkan pemetaan `qty_before` juga.

- id: F4
  severity: high
  rule: D03, D13
  path: docs/modules/inventory/item-master/data.md:138
  evidence: FG dan RM issuance digabung ke unique key `(item_id, channel_id, year, month)` (:60), tetapi aturan benturan tidak ada. Dua issuance pasangan pada channel/bulan sama menjadi satu key. `locked_at` dan `locked_by` juga dapat berbeda (`schema.prisma:1873,1897`).
  fix: Tentukan penggabungan quantity, metadata, dan status lock. Tambahkan precondition untuk benturan yang belum dapat diselesaikan serta contoh hasil migrasinya.

- id: F5
  severity: medium
  rule: D07, D13, H06
  path: docs/modules/inventory/item-master/data.md:132
  evidence: Pemetaan pasangan menentukan ID FG, tetapi belum menentukan pemenang `slug`, nama, kategori, `is_others`, dan `deleted_at`. Pair lama boleh memakai barcode berbeda dari kode FG (`docs/modules/inventory/fg/README.md:91`). Slug sebelumnya unik per tabel, sedangkan `items.slug` unik global.
  fix: Tambahkan matriks penggabungan setiap shared field. Tetapkan penanganan collision slug, pasangan dengan status Trash berbeda, remap kategori, dan identitas RM lama pada URL/import/sheet.

- id: F6
  severity: high
  rule: D12–D14, IM9, IM10
  path: docs/modules/inventory/item-master/flow.md:55
  evidence: Role removal hanya memeriksa last role dan P2003. `item_stocks` mengacu `items`, bukan role (:data.md:14). Karena itu, saldo HOLD tidak menahan penghapusan role RM. Sebaliknya, penambahan role FG pada RM dengan saldo 2.5 juga tidak diperiksa. Serialisasi lock saja tidak memperbaiki kedua keadaan tersebut.
  fix: Periksa invariant keadaan tersimpan setelah item lock. Tolak penghapusan RM selama HOLD masih ada. Tetapkan guard penambahan FG terhadap saldo dan issuance pecahan.

- id: F7
  severity: medium
  rule: D11, D13, IM7
  path: docs/modules/inventory/item-master/data.md:68
  evidence: IM7 menjanjikan incoming FK `Restrict`, tetapi desain hanya menyebut pemindahan target. FK aktual forecast, recipe header, dan forecast param memakai `Cascade` (`schema.prisma:445,481,620,1922`). `Restrict` dari role menuju item (:56–57) tidak melindungi child role.
  fix: Catat `onDelete` untuk setiap incoming FK. Bedakan child konfigurasi yang boleh ikut dihapus dan histori yang wajib menahan role removal.

- id: F8
  severity: high
  rule: IM9, D14, S12
  path: docs/modules/inventory/item-master/README.md:72
  evidence: Whole-number issuance ditempatkan pada ledger. Namun issuance menggunakan upsert langsung, bukan `postStockEntries` (`inventory/issuance/fg/issuance.service.ts:340`). Flow:113 juga hanya menyebut penulisan `item_issuances`. Jalur RM tetap menerima decimal; dual-role item dapat menerima pecahan melalui jalur tersebut.
  fix: Tentukan validasi role dan whole-number pada seluruh writer issuance, termasuk import. Ambil item lock sebelum validasi dan tulis dalam transaksi yang sama.

- id: F9
  severity: high
  rule: S01, D12, D14, IM5
  path: docs/modules/inventory/item-master/flow.md:64
  evidence: Item lock diwajibkan untuk posting dan perubahan role, tetapi belum untuk evaluasi permission status/Trash. Skenario: FG editor membaca role FG, actor lain menambah RM, lalu perubahan status dilanjutkan memakai hasil pemeriksaan lama. Status dual-role berubah tanpa `inventory:rm:write`.
  fix: Evaluasi role, permission, dan business guard setelah item lock. Terapkan pada status, bulk status, Trash, restore, clean, dan import revival.

- id: F10
  severity: medium
  rule: D14
  path: docs/modules/inventory/item-master/flow.md:60
  evidence: Desain mengubah level 3 saja, tanpa urutan beberapa item. Recipe sekarang mengunci FG lalu material (`forecast/recipe/recipe.service.ts:167,177`). Setelah keduanya menjadi `items`, recipe A→B dan recipe B→A dapat mengambil lock berlawanan. Urutan balance pada level 4 tidak mencegahnya.
  fix: Tetapkan satu urutan global seluruh item ID sebelum lock pertama. Sesuaikan recipe, Prodev, PO, import, anchor group, dan ledger.

- id: F11
  severity: high
  rule: D14, Prodev BR12–BR19
  path: docs/modules/inventory/item-master/flow.md:24
  evidence: Proteksi Prodev hanya disebut pada perubahan status. Setelah `is_others` dan Trash menjadi shared field, endpoint RM juga dapat mengubah member FG. Writer RM saat ini tidak menjalankan guard Prodev (`inventory/rm/rm.service.ts:236,298,310`); guard FG terdapat pada `inventory/fg/fg.service.ts:398`.
  fix: Berlakukan BR12 pada semua jalur yang mengubah shared field terlindungi, termasuk RM CRUD, Others bulk action, dan import. Periksa membership setelah item lock.

- id: F12
  severity: high
  rule: S01, FS01
  path: docs/modules/inventory/item-master/api.md:20
  evidence: Restore membutuhkan delete key setiap role, tetapi tabel endpoint mempertahankan permission lama. FG restore sekarang memakai `fg:write` (`inventory/fg/fg.route.ts:121`). UI:13–14 menampilkan Trash dengan satu delete key. Import juga tetap memakai key lama, sementara upsert dapat memulihkan Trash (`inventory/rm/import/bulk/bulk.upsert.ts:183`).
  fix: Tetapkan matriks permission per operasi, termasuk revival melalui import dan bulk clean. Terapkan syarat setiap role pada service, worker, dan UI; tambahkan abuse case bypass restore.

- id: F13
  severity: medium
  rule: S05, H04
  path: docs/modules/inventory/item-master/README.md:129
  evidence: “No scope … Same as FG and RM today” melewatkan kontrol supplier. RM membatasi perubahan fragrance material dan menyaring supplier/price berdasarkan akses (`inventory/rm/rm.service.ts:44–74`). Jalur FG baru menampilkan `rm` fields dan mengubah shared master tanpa keputusan pelestarian kontrol tersebut.
  fix: Catat kontrol field dan write guard yang tetap berlaku pada kedua role view. Tentukan field RM yang boleh dibaca lewat FG, termasuk laporan dan export.

- id: F14
  severity: high
  rule: S13, S17, D13
  path: docs/modules/inventory/item-master/data.md:139
  evidence: Hanya `stock_movements` mendapat identitas baru. `stock_condition_documents.entity_id` tetap menyimpan RM ID lama (`schema.prisma:1324`), dan pembacanya mencari identitas melalui ID itu (`inventory/stock-condition/stock-condition.service.ts:31,50`). Setelah RM pasangan berubah menjadi FG ID, dokumen kehilangan resolusi identitas. Movement tanpa parent juga mungkin ada karena tidak memiliki FK, sementara RM force delete tersedia (`inventory/rm/rm.service.ts:340`).
  fix: Definisikan pemetaan identitas lama yang persisten untuk seluruh referensi polymorphic. Pertahankan snapshot immutable. Tambahkan preflight orphan movement dan kebijakan untuk ID yang tidak dimigrasikan sebelum menetapkan null `item_id` = 0.

- id: F15
  severity: high
  rule: S13, QC handover BR8
  path: docs/modules/inventory/item-master/flow.md:83
  evidence: Reverse baru memakai item yang sama pada kedua sisi; `fg_id` lama disebut hanya histori. Namun pair lama dapat dilepas lalu dipasangkan ulang (FG TD2). Handover yang dahulu memposting RM R → FG A harus tetap membalik FG A, meskipun R kini dipetakan ke item B. Implementasi saat ini sengaja memakai stored `fg_id` (`qc/handover/handover.service.ts:796`).
  fix: Pisahkan reversal dokumen sebelum dan sesudah cutover. Dokumen lama harus memakai identitas posting asli yang dipetakan, bukan pasangan terkini.

- id: F16
  severity: medium
  rule: IM13, H06
  path: docs/modules/inventory/item-master/flow.md:89
  evidence: Own gross forecast menggantikan self recipe, tetapi efek pada `RM_ENGINE`, safety, dan Prodev belum ditentukan. PS5 sebelumnya mempertahankan stored RM forecast. Anchor BR7/BR14 masih bergantung recipe multiplier. Prodev menemukan RM hanya melalui BOM/correction/WO (`prodev/recommendation/recommendation.service.ts:22`); dual-role tanpa recipe dapat hilang dari Recommendation.
  fix: Tetapkan sumber demand dan safety per mode serta Prodev. Perbarui aturan anchor yang bergantung self line. Tambahkan contoh tanpa recipe untuk General, TESTER, dan Prodev.

- id: F17
  severity: high
  rule: H06, S24
  path: docs/modules/inventory/item-master/api.md:51
  evidence: Adapter hanya mendefinisikan shape dan timestamp. Penghapusan role FG dari item yang tetap memiliki RM menghapus row FG detail tanpa men-Trash item. Incremental catalog sekarang mengirim tombstone melalui `deleted_at` (`apps/api/src/lib/integration-catalog.ts:38`). Setelah hard delete role, tidak ada row untuk memberitahukan penghapusan kepada consumer.
  fix: Definisikan tombstone role FG dengan wire shape lama. Atur timestamp, cursor, penambahan ulang role, dan retention yang menghormati jendela incremental sync.

- id: F18
  severity: medium
  rule: D11
  path: docs/modules/inventory/item-master/data.md:98
  evidence: Retention melewati setiap item yang masih direferensikan FK. Setiap item wajib memiliki role, dan role memiliki FK `Restrict` ke item (:56–57). Tanpa perlakuan khusus terhadap child role, tidak ada item valid yang dapat diarsipkan atau dibersihkan.
  fix: Bedakan child komposisi dan referensi bisnis. Definisikan transaksi archive/clean yang menyimpan data role, memeriksa referensi bisnis, lalu menghapus child komposisi dan item.

- id: F19
  severity: medium
  rule: IM17, H06
  path: docs/plans/2026-11-14-item-master-impact-checklist.md:456
  evidence: Oracle rekonsiliasi belum mengurangi FG `KA-0.4MM` dan 28 issuance yang sengaja dikecualikan (:457–460). Selain itu, :399 meminta fixture “byte for byte”, sedangkan status PENDING/FAVOURITE sengaja menjadi ACTIVE. README AC8 juga meminta kesamaan respons setelah P1, sementara adapter dijadwalkan P4.
  fix: Nyatakan formula rekonsiliasi dengan semua pengecualian. Pisahkan kesamaan wire shape dari perubahan nilai yang disetujui. Selaraskan waktu verifikasi integrasi dengan cutover adapter.

- id: F20
  severity: medium
  rule: Q5
  path: docs/plans/2026-11-14-item-master-impact-checklist.md:130
  evidence: IM-RB-W01 menyatakan “A merge maps each old key to a new key”. Q5 pada :43 menetapkan keys tetap per role dan “No role remap”.
  fix: Hapus instruksi remap. Ganti dengan pemeriksaan bahwa permission assignment dan key lama tetap utuh.

- id: F21
  severity: medium
  rule: FD05, J02
  path: docs/modules/inventory/item-master/ui.md:7
  evidence: Desain menjanjikan edit satu menu terlihat pada menu lain. Cache FG dan RM memakai root berbeda (`fg.queries.ts:5`, `rm.queries.ts:8`). FG update hanya menginvalidasi FG/forecast (`use.fg.ts:75`), dan service hanya enqueue sheet FG (`inventory/fg/fg.service.ts:500`). Checklist belum mencatat propagasi perubahan shared item ke kedua view.
  fix: Tambahkan perilaku invalidasi cache dan enqueue sheet kedua role setelah shared-field mutation. Cakup status, Trash, restore, role add/remove, dan import.

- id: F22
  severity: medium
  rule: G12, D12, IM5
  path: docs/modules/inventory/item-master/README.md:134
  evidence: Transisi status masih menjadi open question. Diagram flow:7–11 hanya memberi create NEW_LAUNCHING melalui Prodev, sedangkan tabel :24 mengizinkan “any → ACTIVE / DISCONTINUE”. IM5 mewajibkan write key setiap role, tetapi Prodev finish tetap memakai aturan sendiri tanpa pengecualian yang dicatat.
  fix: Tetapkan matriks create dan transisi ketiga status per role. Nyatakan guard Prodev dan pengecualian permission finish secara eksplisit.

- id: F23
  severity: medium
  rule: FU10, DS-F04
  path: docs/modules/inventory/item-master/ui.md:40
  evidence: Create FG tetap berupa dialog. Ketika role RM dipilih, form memiliki sembilan input: enam field utama, status, checkbox role, dan minimum stock. Form juga memiliki kelompok role kedua. DS-F04 membatasi dialog pada delapan field, satu kelompok, tanpa sub-object.
  fix: Pilih object page atau susun ulang interaksi agar memenuhi dialog test. Catat floorplan dan alasan pada SOP decisions.

- id: F24
  severity: low
  rule: FD04, FU10, DS-F01, DS-F02, DS-W01
  path: docs/modules/inventory/item-master/ui.md:23
  evidence: Primary action berada pada baris filter, bukan di samping judul. Floorplan belum dinamai; mode list hanya “current mode” (:71–72). Create dialog memakai “Simpan” (:47), sedangkan DS-W01 menetapkan verb create “Tambah”.
  fix: Catat floorplan dan mode aktual secara eksplisit. Pindahkan create action ke judul dan gunakan label “Tambah”.

- id: F25
  severity: low
  rule: AGENTS.md discovery
  path: docs/modules/inventory/item-master/README.md:27
  evidence: Klaim praktik SAP/Odoo tidak memiliki sumber. Komentar menyatakan “no URL fetched in this session”, sehingga persyaratan sumber setiap Codebase finding belum terpenuhi.
  fix: Tambahkan sumber primer yang mendukung klaim, atau tandai sebagai asumsi yang belum diverifikasi.

Coverage: Seluruh lima dokumen item-master; ADR 0006; seluruh impact checklist sebagai coverage list; vocabulary product-context; AGENTS.md dan CLAUDE.md. Katalog backend/frontend, D rules, schema-design, checklist auth/security, serta DESIGN bagian screen patterns diperiksa. Klaim schema, ledger, pair, stock constraints, issuance, forecast eligibility, RM planning, QC handover, dan integration catalog dicocokkan dengan kode. Aturan FG P1–P15/F1–F3, PS1–PS8, anchor BR5/BR8 beserta dependensinya, QC BR1–BR8, dan Prodev BR12/BR19 diperiksa.

- Idempotency: diperiksa pada kontrak stok dan alur QC; implementasi baru belum tersedia.
- Race conditions: ditemukan F6, F8–F11.
- N+1: pola batch dan caller planning diperiksa; implementasi baru belum tersedia.
- A01 Access control / API1 / API5 / API7: ditemukan F9, F11–F13; SSRF tidak ditambah.
- A02 Misconfiguration / API8: tidak ada perubahan konfigurasi yang dirancang.
- A03 Supply chain: n/a; tidak ada perubahan dependency.
- A04 Cryptography: n/a; tidak ada perubahan kriptografi.
- A05 Injection: reuse tagged SQL diperiksa; SQL migrasi baru belum tersedia.
- A06 Insecure design / API6: ditemukan pada invariant role dan migrasi.
- A07 Authentication / API2: tidak ada perubahan mekanisme autentikasi yang dirancang.
- A08 Data integrity: ditemukan F1–F8, F14–F19.
- A09 Logging and alerting: activity log dicantumkan; alerting tidak berubah.
- A10 Exceptional conditions: precondition, rollback, dan conflict diperiksa.
- API3 Object properties: ditemukan F13.
- API4 Resource consumption: chunk import dan batas consumer lama diperiksa; kontrak baru belum tersedia.
- API9 Inventory: ditemukan F17; perubahan Postman tercantum.
- API10 Third-party APIs: tidak ada integrasi pihak ketiga baru.

Limitations: Tidak menjalankan tes, gate, migrasi, atau query database. Angka dump produksi dan empat key overlap belum diverifikasi live. Tidak mengaudit seluruh file backend/frontend di luar caller yang disebut. `RTK.md` tidak tersedia. HEAD tetap `142c270a4`; worktree tetap bersih.


## Dispositions (author)

| ID | Sev | Disposition | Evidence / fix |
|---|---|---|---|
| F1 | high | accepted — needs a user decision | Child FKs move in P3/P4 while P1 freezes the masters; `fg.service.ts:291` creates a forecast param with an FK to `finish_goods` (`schema.prisma:445`). Fix: phases become implementation slices; deployment is one release with writers and workers stopped during the backfill (asked to the user, L022) |
| F2 | high | accepted | `schema.prisma:2407` (`qc_incoming_items` composite FK on `po_item_id, po_id, rm_id`), `:2447` (`qc_lots` → incoming item with `rm_id`), `:1064`, `:1089` (Prodev forecast and sales copy → member `fg_id`). Fix: real FK graph and one remap order |
| F3 | high | accepted | FG wins only for the 4 Q3 keys; a zero/nonzero overlap keeps the nonzero side; `qty_before` mapping stated |
| F4 | high | accepted | Issuance collision rule: precondition + quantity and lock merge rule |
| F5 | high→medium | accepted | Field merge matrix; legacy identity table keeps the old RM id and slug |
| F6 | high | accepted | Stored-state guards after the item lock: no RM removal with HOLD or open QC; no FG add with a fractional balance or issuance |
| F7 | medium | accepted | `onDelete` per incoming FK |
| F8 | high | accepted | Issuance writers do not use the ledger (`issuance/fg/issuance.service.ts:340`); validate under the item lock in each writer |
| F9 | high | accepted | Role, permission, and business guards evaluated after the item lock |
| F10 | medium | accepted | One global item lock order (id ascending) before the first item lock (`recipe.service.ts:167,177`) |
| F11 | high | accepted | Prodev BR12 guard on every shared-field writer; RM writers have none today (`rm.service.ts:236,298,310`) |
| F12 | high | accepted | Permission matrix per operation, including import revival (`rm/import/bulk/bulk.upsert.ts:183`) and FG restore key (`fg.route.ts:121`) |
| F13 | medium | accepted | Supplier and price field controls (`rm.service.ts:44-74`) stay on the RM view; the FG view exposes no RM fields |
| F14 | high | accepted | Legacy identity map for every polymorphic reference (`stock_condition_documents.entity_id`, `schema.prisma:1324`); orphan movement preflight |
| F15 | high | accepted | Old handovers reverse with the posted identity mapped through the legacy map (`handover.service.ts:796`) |
| F16 | medium | accepted | Demand and safety source per mode and for Prodev; anchor self line |
| F17 | high | accepted | Role removal becomes a soft removal (`removed_at`) so the integration catalog can send a tombstone (`src/lib/integration-catalog.ts:38`) |
| F18 | medium | accepted | Role rows are composition: archive copies them; business references block |
| F19 | medium | accepted | Reconciliation formula with the exclusions; shape equality plus an approved value map; integration check at the release |
| F20 | medium | accepted | IM-RB-W01 contradicts Q5; replaced by an "assignments unchanged" check |
| F21 | medium | accepted | Invalidate both query roots and enqueue both sheets after a shared-field mutation (`use.fg.ts:75`, `fg.service.ts:500`) |
| F22 | medium | accepted | Status create and transition matrix with the Prodev exception |
| F23 | medium | accepted | Create dialog keeps one role; the second role is added from the row action (DS-F04) |
| F24 | low | accepted | Floorplan named; create action beside the title; "Tambah" |
| F25 | low | accepted | SAP and Odoo claim marked as an unverified assumption |
