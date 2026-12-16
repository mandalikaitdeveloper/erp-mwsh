# Review — item slice S9 CODE whole branch, round 1

- Reviewed SHA: 2de6b1f21 (base 67fd2b8bd); reviewer codex:gpt-6-luna effort low, cli read-only, 5 slices; git status empty after
- Result: w2, w4 APPROVED; w1, w3, w5 REVISE (1 high, 3 medium, 2 low)

## Slice w1
Verdict: REVISE  
Summary: [Certain] Migrasi tidak menegakkan bahwa bahan anchor adalah item bertipe `RM`. Akibatnya, database menerima anchor bertipe `FG`, meski model Prisma menyatakan ada CHECK untuk batasan tersebut.

Findings:
- id: F1
  severity: medium
  rule: D13
  path: apps/api/prisma/migrations/20261216150000_prodev_item_key/migration.sql:73-78
  evidence: Migrasi menambahkan `discontinue_anchors_item_type_check` untuk membatasi `item_type` ke `FG`, tetapi tidak menambahkan CHECK untuk `anchor_item_type`. FK pada baris 60 hanya memastikan pasangan ID dan tipe cocok dengan `items`; jadi anchor dengan item `FG` dapat lolos. Komentar model di `apps/api/prisma/schema.prisma:1453-1454` menyatakan CHECK `_anchor_item_type_check` ditambahkan oleh SQL.
  fix: Tambahkan CHECK bernama `discontinue_anchors_anchor_item_type_check` yang membatasi `anchor_item_type` ke `RM`, lalu tambahkan kasus migrasi yang memastikan anchor bertipe `FG` ditolak.


## Slice w2
Verdict: APPROVED
Summary: [Certain] Saya tidak menemukan drift kontrak pada jalur Prodev yang ditinjau. Route API, skema bersama, pemanggilan web, dan catatan item FG cocok pada path, parameter, serta bentuk respons.

Findings:
- Tidak ada.


## Slice w3
Verdict: REVISE  
Summary: **[Certain]** Kontrak skip codes, sort keys, kolom CSV, dan endpoint catatan konsisten antara shared, API, web, dan dokumen. Saya menemukan satu ketidaksesuaian baru: API docs menyatakan semua route memakai status validasi 400, tetapi route sign-off tidak menetapkan status itu.

Findings:
- id: F1
  severity: low
  rule: H03
  path: docs/modules/forecast/discontinue-items/api.md:4
  evidence: Dokumen menyebut status validasi 400 berlaku pada `discontinue.route.ts:21-35` dan `material.route.ts:23-25`. Namun `sign-off/sign-off.route.ts:13-20` memanggil `validate(...)` tanpa argumen status; `apps/api/src/lib/validator.ts:10` menetapkan default 422. Request tidak valid ke endpoint sign-off karena itu menghasilkan 422, berbeda dari klaim dokumentasi.
  fix: Perbarui dokumentasi untuk menyebut cakupan 400 yang sebenarnya, atau tetapkan status 400 pada validator route sign-off agar konsisten dengan klaim.


## Slice w4
Verdict: APPROVED
Summary: [Certain] Tidak ditemukan cacat pada seam lintas modul dalam slice ini. Kunci periode item, filter `GENERAL`, dan pembentukan fingerprint sign-off konsisten dengan pembacaan berbasis `item_id` yang ditinjau.

Findings:
- Tidak ada.


## Slice w5
Verdict: REVISE  
Summary: [Certain] Status dokumen, catatan implementasi, dan instruksi transport umumnya sesuai dengan branch serta `docs/ai-development-flow.md`. Namun, ada satu klaim yang bertentangan dengan aturan bisnis yang disetujui, dan beberapa keterangan Postman masih menjelaskan kontrak lama.

Findings:
- id: F1
  severity: high
  rule: -
  path: docs/prd/README.md:94
  evidence: Baris S9b menyatakan “no anchor group or size factor”. Namun, `docs/modules/forecast/discontinue-items/README.md:114` menetapkan BR3 memakai ukuran FG saat `use_size_calc` aktif, dan AC3 menguji hasilnya: ukuran 30 × 0.1 ML = 3 ML. Catatan koreksi di README:210–211 juga menyatakan keputusan memakai faktor ukuran.
  fix: Ubah ringkasan PRD agar menyebut faktor ukuran FG tetap dipakai saat `use_size_calc` aktif; hanya faktor anchor group yang dihapus.

- id: F2
  severity: medium
  rule: -
  path: apps/api/docs/postman/erp-flamboyan.postman_collection.json:22686
  evidence: Deskripsi request Prodev menyebut `code`, `suggested_code`, dan “reference prefix”, sedangkan kontrak Prodev memakai SKU dan `suggested_sku` (README Prodev BR4; API spec di `docs/modules/prodev/items/api.md`). Deskripsi request Discontinue di `15337` juga menyebut “recipe RM”, padahal respons memakai item dan material fields.
  fix: Perbarui deskripsi request Prodev dan Discontinue agar memakai nama serta istilah kontrak saat ini: `sku`, `suggested_sku`, item, dan material.

- id: F3
  severity: low
  rule: -
  path: apps/api/docs/postman/erp-flamboyan.postman_collection.json:98
  evidence: Collection masih menyediakan variabel global `rm_slug`, `fg_slug`, `prodev_fg_slug`, dan `reference_fg_slug` (baris 113, 231, 235). Request S9 memakai `fg_item_id`, `anchor_item_id`, dan `item_id`; variabel lama ini membuat contoh pemanggilan S9 tidak konsisten.
  fix: Tambahkan variabel `fg_item_id`, `anchor_item_id`, dan `item_id`, lalu gunakan variabel tersebut di request S9. Pertahankan variabel slug yang masih dipakai endpoint legacy.


## Dispositions

| Slice | Finding | Disposition |
|---|---|---|
| w1 | F1 (medium) | rejected in part — an anchor may be an RM item or an FG item with Rencanakan Pembelian (a counted recipe component; data.md "anchor_item_type (FG or RM)"), so no type CHECK; the schema.prisma comment that named a CHECK was wrong and now says so (ARC fix) |
| w3 | F1 (low) | accepted — api.md names the 422 default of the sign-off routes |
| w5 | F1 (high) | accepted — PRD S9b row: size factor kept when "Hitung per ukuran" is on (the discovery text predates the Q4 correction) |
| w5 | F2 (medium) | accepted — 7 Postman request descriptions use sku, suggested_sku, item, and material |
| w5 | F3 (low) | no change — the item variables exist (fg_item_id, item_id, prodev_item_id, reference_item_id, component_item_id, anchor_item_id); the S9 requests use them; the slug variables stay for legacy endpoints, as the finding suggests |
