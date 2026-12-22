# DESIGN review r2 — qc receive quantity difference

- Reviewed commit: `1d0feb628` (delta `7193b071f..1d0feb628`)
- Reviewer: Codex CLI, model gpt-6.3-astra, effort high, `codex exec -s read-only`
- Author: Claude Code (claude:claude-opus-5-5)

## Reply

Verdict: REVISE

Summary: [Certain] F3 belum selesai karena penerima tidak dapat melihat seluruh selisih untuk Incoming tanpa pengiriman. Delta juga menyisakan ketidakkonsistenan referensi kuantitas, izin membuka detail, dan beberapa kriteria penerimaan.

Findings:
- id: F1
  severity: medium
  rule: S13, BR1, BR8
  path: docs/modules/qc/receive-quantity-difference/data.md:21-23
  evidence: [Certain] Kalimat “null on old rows and on rows that are not received” bertentangan dengan “for every Incoming item, received or absent”. AC20 hanya mencakup item yang diterima sebagian. AC15 masih memakai pengiriman.
  fix: Batasi nilai null pada data lama dan Incoming yang belum menjalani penerimaan. Tambahkan AC tanpa pengiriman dengan item A tidak datang dan item B diterima. Pastikan referensi A tetap tersedia setelah alokasi menjadi nol.

- id: F3
  severity: high
  rule: BR4, BR8
  path: docs/modules/qc/receive-quantity-difference/ui.md:31-32,91
  evidence: [Certain] Baris lonceng menampilkan tiga item pertama. Desain mengandalkan PO Delivery untuk sisanya. `apps/api/src/modules/application/purchase/tracking/tracking.service.ts:591-597` hanya mengambil `purchaseTrackingShipment`. `tracking-shipments-section.tsx:56-59` menampilkan keadaan kosong ketika pengiriman tidak tersedia. Jika empat item berbeda pada Incoming tanpa pengiriman, penerima tidak dapat membaca item keempat.
  fix: Sediakan tampilan seluruh `receive_difference.items[]` dari notifikasi, termasuk item yang tidak datang. Tambahkan AC dengan empat item berbeda tanpa pengiriman. Pertahankan navigasi PO Delivery sebagai tindakan yang tersedia.

- id: F4
  severity: low
  rule: FS01, S05
  path: docs/modules/qc/receive-quantity-difference/README.md:142-143
  evidence: [Certain] Fixture W1 menyebut izin LOCAL read dua kali dan tidak menyebut `qc:incoming:read`. `apps/web/src/app/(application)/qc/incoming/$slug/index.tsx:11` dan `incoming.route.ts:71` memerlukan izin tersebut. `permission-dependencies.ts:161` menetapkannya sebagai prasyarat `qc:incoming:receive`.
  fix: Cantumkan `qc:incoming:read` pada fixture W1 dan matriks izin UI. Bedakan izin membuka detail dari izin POST penerimaan.

- id: F5
  severity: low
  rule: S10, BR3
  path: docs/modules/qc/receive-quantity-difference/README.md:163
  evidence: [Certain] AC17 mencakup dua batch milik satu item. Belum ada AC untuk beberapa item yang melewati batas. `api.md:29-30` mewajibkan satu respons 422 yang mencantumkan seluruh item tersebut.
  fix: Tambahkan AC dengan A sebesar 125 dari 100 kg dan B sebesar 60 dari 50 kg. Pastikan dialog dan respons 422 mencantumkan keduanya.

- id: F17
  severity: medium
  rule: BR1, BR3, AC16
  path: docs/modules/qc/receive-quantity-difference/ui.md:50-52,68
  evidence: [Certain] Desain mempertahankan teks selisih terhadap jumlah dikirim, tetapi memakai alokasi untuk konfirmasi tanpa pengiriman. `receive-item.tsx:113,159-160` menghitung selisih terhadap `sj_qty`. `incoming-forms.ts:84-85` memakai `allocated_qty` untuk batas penerimaan tanpa pengiriman. `incoming.service.ts:146-149` memungkinkan kedua nilai berbeda. Dengan SJ 150 kg, alokasi 100 kg, dan penerimaan 125 kg, formulir menampilkan kekurangan 25 kg sekaligus memperingatkan kelebihan 110%.
  fix: Gunakan referensi BR1 secara konsisten untuk selisih, peringatan, dan konfirmasi. Beri label “Jumlah dialokasikan” ketika pengiriman tidak tersedia. Tambahkan AC dengan SJ dan alokasi berbeda.

- id: F18
  severity: medium
  rule: BR4, AC6, AC23
  path: docs/modules/qc/receive-quantity-difference/api.md:56
  evidence: [Certain] Identitas pengiriman hanya berupa `transport_method` dan `shipment_reference`. `apps/api/prisma/schema.prisma:2285-2288` menetapkan `slug` unik dan `reference` opsional. `tracking.service.ts:1612-1615,1644-1655` mengizinkan perubahan transportasi dan referensi setelah penerimaan. Dua pengiriman Darat tanpa referensi dari PO yang sama tidak dapat dibedakan melalui kontrak tersebut. Perubahan referensi juga dapat mengubah hasil pembacaan ulang.
  fix: Sertakan identitas pengiriman yang stabil, misalnya `shipment_slug`. Tetapkan apakah transportasi dan referensi mengikuti nilai terkini atau nilai saat penerimaan. Selaraskan AC6 dan AC23.

- id: F19
  severity: low
  rule: BR9, AC21
  path: docs/modules/qc/receive-quantity-difference/README.md:167
  evidence: [Certain] AC21 meminta badge jumlah belum dibaca muncul tanpa menetapkan notifikasi awal. `docs/modules/notification/ui.md:38` dan `notification-bell.tsx:57-64` menyembunyikan badge ketika jumlahnya nol.
  fix: Gunakan kondisi awal AC6 untuk pemeriksaan badge bernilai satu. Tambahkan pemeriksaan bahwa lonceng tetap terlihat tanpa badge ketika jumlahnya nol.

Coverage: [Certain] Saya memeriksa seluruh 607 baris delta `7193b071f..1d0feb628`, catatan putaran pertama, dan disposisi F1–F16. Pemeriksaan mencakup perubahan README, API, data, flow, UI, serta penanda pada notification dan lot-inspection. F2, F6–F16 telah diperbaiki secara substantif. F1, F3, F4, dan F5 masih memerlukan tindak lanjut. Saya memeriksa sumber penerimaan, koreksi, penghitungan, idempotensi, izin, Prisma, migrasi, notifikasi, formulir, dan PO Delivery. Saya juga memeriksa aturan H06, DS-F04, DS-C08, penguncian transaksi, dan pembacaan tanpa N+1. Tidak ditemukan masalah baru pada FK gabungan, urutan replay, atau pengiriman notifikasi dalam transaksi.

Limitations: Peninjauan statis terbatas pada delta DESIGN dan sumber yang relevan. Saya tidak membaca ulang seluruh target, menjalankan tes, gate, migrasi, atau browser. Tidak ada berkas yang diubah.
## Dispositions

All 7 findings were checked against the code and accepted.

- F1: accepted. data.md limits null to rows from before the change and to Incomings not received yet. AC25 added.
- F3: accepted. The bell row lists every differing item (BR4, ui.md); the PO Delivery detail lists only shipments
  (`tracking.service.ts:591-597`). AC26 added.
- F4: accepted. W1 holds `qc:incoming:read`; the matrix names the read key for the detail.
- F5: accepted. AC27 covers two items above 110%.
- F17: accepted. BR1 and ui.md use one reference in the form, labeled "dialokasikan" without a shipment. AC28 added.
- F18: accepted. `receive_difference.shipment_slug` added; transport and reference are current values (api.md, data.md).
- F19: accepted. AC21 starts from AC6 and checks the count and the bell without a count.

Candidate lessons: F3 (a "see more" target that does not show every source row). Recorded as L626.
