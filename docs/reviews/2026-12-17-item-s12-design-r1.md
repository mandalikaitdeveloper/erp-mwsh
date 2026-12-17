# Item S12 release — DESIGN review r1

Reviewed SHA: b02223f92 · Reviewer: codex exec -s read-only, gpt-6-luna, effort medium · 3 parallel slices
(d1 README + ADR 0031, d2 data.md, d3 flow.md) · Verdict: REVISE (all three slices) · Fixes: dba77c267 (SA, README), f96b6256b (ARC)

## Slice d1 (README, ADR 0031)

Verdict: REVISE
Summary: [Certain] Ada konflik antara jaminan gate read-only dan endpoint run yang dicantumkan sebagai bagian gate. Sumber lain yang diperiksa mendukung peta permission dan keputusan pemindahan paired RM.

Findings:
- id: F1
  severity: medium
  rule: S01
  path: docs/architecture/0031-item-release-migration.md:31-32,70-71
  evidence: ADR menyatakan gate membaca hasil melalui API, lalu mencantumkan `POST /forecast/run` dan `POST /forecast/rm/run`. Kedua rute menjalankan `enqueueHandler` setelah validasi pada [run.route.ts](/private/tmp/claude-501/s/147391391358/scratchpad/rv-b02223f92/apps/api/src/modules/application/forecast/run/run.route.ts:12) dan [rm/run.route.ts](/private/tmp/claude-501/s/147391391358/scratchpad/rv-b02223f92/apps/api/src/modules/application/forecast/rm/run/run.route.ts:12). Karena itu, memanggil endpoint tersebut mengantrekan pekerjaan dan tidak memenuhi jaminan gate read-only.
  fix: Tetapkan cara gate memperoleh hasil forecast tanpa memicu endpoint yang mengubah state. Jika endpoint run diperlukan, dokumentasikan prasyarat hasil yang sudah tersedia dan keluarkan POST dari operasi gate.

Coverage: Membaca AGENTS.md, README S12, ADR 0031, katalog aturan backend, migrasi item, stock, issuance, recipe, registry permission, layanan item forecast, rute forecast dan run, ADR 0029, serta bagian S12 dan keputusan 2026-12-07 di `slices-todo.md`.
Limitations: Tidak membaca `data.md` dan `flow.md` karena slice ini secara khusus menetapkan README dan ADR sebagai target. Tidak menjalankan tes.
Disposition d1-F1: **accepted.** The forecast runs change state, so "read-only gate" was wrong. Fixed: ADR 0031 item 6,
flow.md §4 (runs are the only writes, clone only, clone allow list), README BR20 and AB6 wording (f96b6256b, dba77c267).

## Slice d2 (data.md)

Verdict: REVISE  
Summary: **[Certain]** Desain memiliki konflik yang bisa membuat perpindahan data gagal pada dataset produksi: tabel target memakai batasan unik dan CHECK tambahan yang belum tercakup sebagai blocker atau transformasi. Saya menemukan dua kasus konkret.

Findings:
- id: F1
  severity: high
  rule: D13
  path: docs/modules/item/release/data.md:55
  evidence: Desain menyatakan dua baris resep yang memetakan ke komponen sama menjadi blocker. Namun `production_recipe_lines` juga menolak komponen yang sama dengan item resep melalui CHECK `production_recipe_lines_not_self_check` (`apps/api/prisma/schema.prisma:5204-5209`). Resep legacy yang memakai FG itu sendiri sebagai komponennya akan lolos blocker yang disebutkan, lalu insert ditolak CHECK.
  fix: Tambahkan pemeriksaan sebelum penulisan yang menolak baris resep dengan `component_item_id` sama dengan `recipe_item_id`, dan jelaskan sumber serta tindakan koreksinya.

- id: F2
  severity: medium
  rule: -
  path: docs/modules/item/release/data.md:57
  evidence: `item_issuances` memiliki unique key `(item_id, channel_id, year, month)` menurut desain. Namun baris FG dan paired RM dapat dipetakan ke item FG yang sama, sehingga baris legacy dari kedua sumber untuk channel dan bulan yang sama bertabrakan. Desain menyebut collision blocker, tetapi mapping file tidak menyediakan cara menggabungkan atau memilih nilai `qty` dan lock metadata; transaksi akan gagal jika data demikian ada.
  fix: Nyatakan konflik tersebut sebagai precondition yang dideteksi sebelum penulisan, atau tetapkan aturan penggabungan dan cara menangani perbedaan lock metadata.

Coverage: Membaca penuh `AGENTS.md`, `docs/modules/item/release/data.md`, serta aturan backend `rules.md`; memeriksa model Item, ItemSupplier, ItemStockBalance, ProductionRecipe, dan ProductionRecipeLine di Prisma schema.
Limitations: Belum memeriksa seluruh migrasi ADR 0029, SKU schema, ledger stok, atau dokumen README dan ADR 0031; temuan terbatas pada bukti yang dibaca.
Disposition d2-F1: **accepted.** Dev data: all 77 paired FG recipes hold their own paired RM; 9 hold only that line.
Business rule asked (Q19): drop the self line; no recipe when no line is left. Applied: README BR8, AC34; data.md §2 and
ID6. The "two lines with one component" blocker was also wrong: `production_recipe_lines` has no unique key on the
component, and dev holds 8 legit pairs (fixed + size-based quantity); removed.

Disposition d2-F2: **accepted.** Business rule asked (Q20): blocker, fixed in the old system; no sum. Applied: README BR3,
data.md §2.

## Slice d3 (flow.md)

Verdict: REVISE  
Summary: [Certain] Desain cutover belum selaras dengan waktu yang dapat ditulis ledger. Desain juga belum menyebut penguncian yang diwajibkan sebelum posting stok.

Findings:
- id: F1
  severity: medium
  rule: D14
  path: docs/modules/item/release/flow.md:53
  evidence: Flow menerima `--cutover` dan menjanjikan pergerakan saldo pada waktu cutover, tetapi langkah posting hanya menyebut `postItemStockEntries`. Ledger menetapkan `created_at` dari jam database saat insert dan tidak menerima waktu posting (`apps/api/src/lib/item-stock-ledger.ts:741`). Jika waktu argumen berbeda dari waktu eksekusi, gerakan tidak tercatat pada waktu cutover yang diminta.
  fix: Tetapkan `--cutover` harus sama dengan waktu eksekusi, atau rancang cara pencatatan waktu yang kompatibel dengan ledger dan ADR 0023 sebelum implementasi.
- id: F2
  severity: medium
  rule: D14
  path: docs/modules/item/release/flow.md:56
  evidence: Flow memanggil `postItemStockEntries` tanpa menyebut lock lokasi dan item. Ledger menyatakan pemanggil harus lebih dahulu mengunci Warehouse, outlet, lalu item (`apps/api/src/lib/item-stock-ledger.ts:8-10`). Advisory lock `item-migration` tidak menggantikan lock tersebut.
  fix: Tambahkan urutan lock sebelum posting stok, termasuk cara mengunci outlet dan item dalam batch sesuai urutan tetap.

Coverage: Membaca aturan backend, flow.md, data.md §§1–4, ADR 0023, helper ledger dan impor saldo awal, queue config, worker, activity logger, serta route forecast FG/RM.  
Limitations: Tidak menjalankan tes atau perintah yang menulis ke repositori. `bun run team:whoami` gagal karena `origin/staging` tidak terjangkau; saya melanjutkan pemeriksaan baca-saja.
Disposition d3-F1: **accepted.** `--cutover` removed; the cutover time is the database time of the apply transaction
(`lib/item-stock-ledger.ts:741`). data.md §2, flow.md §2.

Disposition d3-F2: **accepted.** flow.md §2 step 4 now takes the ledger lock order (Warehouse, outlet, item) once before
the first stock chunk (`lib/item-stock-ledger.ts:8-10`, `:220`, `:237`, `:256`).

Note on d3 limitation: `team:whoami` failed in the read-only reviewer sandbox (no network); not a finding.

## Candidate lessons

- A design that maps two legacy keys onto one item must check the target CHECKs, not only the unique keys (self
  component). Recorded as a candidate; write it with the plan if the cause repeats.
