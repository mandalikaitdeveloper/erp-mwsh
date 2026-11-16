# Item master — DESIGN review r8 (fix-only, r7)

- Reviewed commit: `ab4a551b5` (diff `57f0ad9eb..ab4a551b5`)
- Reviewer: Codex CLI 0.169.0, model `gpt-6.1-sol`, effort high, `codex exec -s read-only`

## Reviewer reply

Verdict: REVISE
Summary: [Certain] F2, F3, F5, F7, F8 closed; F1, F4, F6 still open dengan severity medium. Diff `57f0ad9eb..ab4a551b5` tidak menunjukkan masalah high/medium tambahan di luar sisa temuan tersebut.

Findings:

- id: F1
  severity: medium
  rule: IM10, AC6, AB3
  path: docs/modules/inventory/item-master/README.md:84
  evidence: STILL OPEN. IM10 dan AC19 kini mengizinkan HOLD FG-only dalam QC. Namun AC6 (:123) tetap menjamin “no HOLD balance exists on an item without the RM role”. AB3 (:149) mengulang larangan tersebut. Jalur receipt sudah diperbaiki, tetapi acceptance race masih menolak hasil yang kini sah.
  fix: Selaraskan AC6 dan AB3 dengan pengecualian QC. Perbarui ringkasan HOLD pada ADR:22. Samakan guard pelepasan FG pada IM10 dan flow.md:79.

- id: F2
  severity: medium
  rule: IM2, IM15, D13
  path: docs/architecture/0007-item-master.md:19
  evidence: CLOSED. ADR membedakan role item dan general item; :25 mengecualikan PO/supplier dari FK role. README:37 sudah dikoreksi. flow.md:92 memisahkan guard PO/QC. data.md:93,198 memvalidasi target FK aktual serta rantai QC.
  fix: —

- id: F3
  severity: medium
  rule: H06, IM15, IM25
  path: docs/modules/inventory/item-master/api.md:77
  evidence: CLOSED. Mapping mencakup list/detail Integration PO, wire shape tetap, SKU/category dari item, serta sumber received quantity menurut kind. Baseline FG-only, general, dan campuran ditetapkan.
  fix: —

- id: F4
  severity: medium
  rule: IM25, S01, S11, S14, T08
  path: docs/modules/inventory/item-master/flow.md:160
  evidence: STILL OPEN. Entry, partial receipt, lock order, status campuran, dan reversal tanpa stok sudah ditetapkan. Namun kedua endpoint belum memiliki permission. Reversal (:164) belum menetapkan idempotency, reason, atau aturan replay. ui.md:112 hanya menjelaskan picker dan label “Tanpa QC”; aksi penerimaan/reversal belum ditentukan. AC23 belum mencakup partial receipt.
  fix: Tetapkan permission receive/reverse menurut kategori PO. Definisikan reversal dengan reason, idempotency, dan satu efek per receipt. Tambahkan aksi UI serta acceptance partial receipt dan replay reversal.

- id: F5
  severity: medium
  rule: S01, S05, IM5, IM27
  path: docs/modules/inventory/item-master/api.md:23
  evidence: CLOSED. Matriks mencakup GENERAL untuk read, edit, status, Trash, restore, dan clean. IM5 memberi cabang general. IM27 dan AB17 menetapkan kind-only lookup. api.md:99 mewajibkan 401/403 serta membedakan penolakan lookup dan penambahan role.
  fix: —

- id: F6
  severity: medium
  rule: IM19, IM26, T11
  path: docs/modules/inventory/item-master/README.md:100
  evidence: STILL OPEN. IM26 menetapkan row action, write key, fragrance guard, dan preferred-supplier unique per item. Namun kontrak read/write supplier untuk aksi baru belum tercantum dalam api.md. AC24 (:138) hanya menguji FG-only; general item dan penyaringan supplier/price belum memiliki acceptance coverage.
  fix: Tetapkan operasi API supplier untuk FG-only/general, termasuk read permission dan filter IM19. Perluas acceptance ke general serta pembaca tanpa akses supplier/fragrance. Cakup concurrent preferred-supplier saves pada kedua kind.

- id: F7
  severity: medium
  rule: IM2, IM24, IM27, D11
  path: docs/modules/inventory/item-master/README.md:101
  evidence: CLOSED. IM27 menetapkan default ACTIVE, allowed status, dan penolakan import general. AC21 mencakup pengecualian domain; AB18 melindungi import. AC22 mencakup Trash, restore, Restrict, dan reservasi SKU. Strategi retention umum tetap berlaku pada item tanpa role (data.md:120,130).
  fix: —

- id: F8
  severity: low
  rule: IM24
  path: docs/modules/inventory/item-master/ui.md:106
  evidence: CLOSED. “Deskripsi” dihapus dari form general. Tidak diperlukan penyimpanan description pada item tanpa role.
  fix: —

Coverage: Seluruh saved diff, disposisi r7, lima dokumen modul, ADR 0007, dan konteks reader integrasi, receipt, supplier, serta constraint terkait.

- Idempotency: found — F4.
- Race conditions: lock order dan unique diperiksa; acceptance HOLD bertentangan, F1.
- N+1: tidak ditemukan pola baru; desain saja.
- A01 Access control / API1 / API5 / API7: found — permission receipt belum ditetapkan, F4; tanpa outbound baru.
- A02 Misconfiguration / API8: n/a — konfigurasi tidak berubah.
- A03 Supply chain: n/a — dependency tidak berubah.
- A04 Cryptography: n/a — kriptografi tidak berubah.
- A05 Injection: n/a — tanpa query baru.
- A06 Insecure design / API6: found — F1, F4, F6.
- A07 Authentication / API2: n/a — autentikasi tidak berubah.
- A08 Data integrity: reversal diperiksa; kontrak belum lengkap, F4.
- A09 Logging and alerting: n/a — implementasi tidak berubah.
- A10 Exceptional conditions: found — replay reversal belum ditetapkan, F4.
- API3 Object properties: found — coverage filter supplier/price belum lengkap, F6.
- API4 Resource consumption: paged 25 dipertahankan; implementasi belum dinilai.
- API9 Inventory: mapping Integration PO ditambahkan; kontrak operasi baru belum lengkap, F4/F6.
- API10 Third-party APIs: n/a — tanpa konsumsi API baru.

Limitations: Review desain statis berdasarkan saved diff. Tidak menjalankan git, tes, gate, migrasi, database, atau browser. Tidak mengubah file. Kesesuaian filesystem dengan commit tidak diverifikasi melalui git. `RTK.md` tidak tersedia.


## Dispositions (author)

Closed by the reviewer: F2, F3, F5, F7, F8.

| ID | Sev | Fix |
|---|---|---|
| F1 | medium | AC6 and AB3 allow HOLD in a QC warehouse; ADR line 22; flow.md FG role removal guard matches IM10 (any open QC lot) |
| F4 | medium | Reversal with reason, idempotency key, D12 status guard, one effect; permission = existing PO category receive and reverse keys; UI actions "Terima" and "Batalkan penerimaan"; AC23 covers partial receipt and replays |
| F6 | medium | api.md supplier endpoints for FG-only and general items (read and write keys, IM19 filters, fragrance guard); AC24 covers both kinds and filtered readers |
