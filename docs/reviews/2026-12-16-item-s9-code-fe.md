Reviewer: codex:gpt-6-luna, effort low (user, start bundle 2026-12-16), cli `codex exec -s read-only`, detached review checkouts; `git status --short` empty after each round.

# fe (S9a) CODE r1 (reviewed 74aef8058)
## Slice fa1
Verdict: REVISE  
Summary: [Likely] `copyReference` dapat menghapus indikator pemuatan untuk permintaan sebelumnya saat dua salinan resep berjalan pada baris yang sama. Respons lama juga dapat menimpa hasil yang lebih baru bila baris masih memakai item referensi yang sama.

Findings:
- id: F1
  severity: medium
  rule: -
  path: apps/web/src/features/prodev/use.bom-copy.ts:41
  evidence: `copying` hanya menyimpan `memberKey`; setiap permintaan menjalankan `next.delete(key)` di `finally`. Jika dua permintaan untuk baris yang sama berjalan bersamaan, permintaan pertama yang selesai menghapus indikator saat permintaan kedua masih berjalan.
  fix: Lacak jumlah permintaan aktif per baris atau gunakan token permintaan per baris; hapus indikator hanya ketika permintaan aktif terakhir selesai.
- id: F2
  severity: medium
  rule: BR7
  path: apps/web/src/features/prodev/use.bom-copy.ts:34
  evidence: Respons hanya dianggap usang jika `memberKey` atau `reference_item_id` berubah. Dua permintaan untuk baris dan referensi yang sama tetap lolos pemeriksaan; jika permintaan kedua selesai lebih dulu lalu permintaan pertama, resep dari permintaan pertama menimpa hasil terbaru.
  fix: Simpan ID generasi permintaan per baris dan terapkan hasil hanya jika ID-nya masih yang terbaru.

## Slice fa2
Verdict: APPROVED  
Summary: [Certain] Berkas slice yang dibuka memakai DTO bersama `@erp/shared`, mengirim `item_id`, dan mencetak kolom SKU serta Nama Material sesuai dokumen modul. Saya tidak menemukan temuan pada berkas dan tes yang ditinjau.

Findings:
- none

## Slice fa3
Verdict: REVISE  
Summary: [Certain] Ada satu ketidaksesuaian UI pada batas ukuran yang ditampilkan untuk ukuran referensi kosong. Saya tidak menjalankan tes, sesuai instruksi review.

Findings:
- id: F1
  severity: low
  rule: DS-G02
  path: apps/web/src/features/prodev/components/projection-modal/step-members.tsx:26
  evidence: `copiedDataPreview` menampilkan `Baru · ${groupName}` saat `referenceSize === null`, tanpa bagian ukuran. Dokumen `docs/modules/prodev/items/ui.md` mensyaratkan preview “Baru · <nama grup> · <reference_size> ml”.
  fix: Tampilkan preview dengan format yang ditetapkan untuk ukuran null, atau klarifikasi format kosong di dokumen UI.

## Slice fa4
Verdict: REVISE  
Summary: [Certain] Komponen yang ditinjau tidak menunjukkan masalah kontrak atau otorisasi yang jelas. Namun, cakupan UI pada track ini belum membuktikan satu perilaku yang diwajibkan T19: pemilihan satuan BOM dari opsi konversi dan pengiriman `unit_id`.

Findings:
- id: F1
  severity: medium
  rule: FU08
  path: apps/web/src/test/prodev/ui/step-bom.test.tsx:32
  evidence: Tes mem-mock `useProdevComponentOptions` dengan `items: []`; kedua kasus hanya memastikan tab dan tombol salin. Tidak ada kasus untuk memilih material, menampilkan opsi satuan konversi, mengganti satuan, atau memastikan nilai terpilih masuk ke formulir, padahal T19 meminta kasus UI untuk pemilih satuan.
  fix: Tambahkan kasus UI dengan material yang memiliki beberapa opsi konversi. Pilih satuan non-default dan pastikan pilihan terpantul pada kontrol serta state formulir yang dikirim.
  
## Slice fa5
Verdict: APPROVED  
Summary: Tidak ditemukan bug atau pelanggaran yang didukung bukti pada enam file slice. [Certain] Payload penyesuaian forecast memakai `item_id`, dan catatan FG Builder hanya menampilkan tautan saat pengguna memiliki `prodev:read`.

Findings:
- Tidak ada.

## Slice fa6
Verdict: REVISE  
Summary: [Certain] Komponen rekomendasi menampilkan dan mengirim aksi tulis tanpa pembungkus `<Can>`, padahal task T19 mensyaratkan kontrol tulis mengikuti permission matrix. Tes menguji props `canEdit` dan hook tiruan, tetapi tidak membuktikan izin aktual mengendalikan kontrol tersebut.

Findings:
- id: F1
  severity: high
  rule: FS01
  path: apps/web/src/features/prodev/components/recommendation/index.tsx:79
  evidence: Toolbar menampilkan “Bulk koreksi” dan “Buat Draft WO” hanya berdasarkan `canEdit`; tabel juga menerima `canEdit` di baris 114. Di [recommendation-table.tsx](/Users/mandalika/Library/Application%20Support/orca/chat-scratch/61ec15e72869009fa5d90b5535369187/rv-74aef8058/apps/web/src/features/prodev/components/recommendation/recommendation-table.tsx:47), checkbox dan aksi buang draft memakai kondisi yang sama. Tidak satu pun kontrol tersebut dibungkus `<Can perm={PERMISSIONS.prodev.manage}>`. Tes menggunakan `canEdit: false` secara langsung atau mock hook, sehingga tidak membuktikan permission `prodev:manage` menyaring semua kontrol tulis.
  fix: Bungkus setiap kontrol tulis dan aksi baris dengan `<Can perm={PERMISSIONS.prodev.manage}>`, lalu uji tanpa permission dan dengan permission melalui state pengguna nyata pada komponen.

## Dispositions
| Slice | Finding | Disposition |
|---|---|---|
| fa1 | F1 (medium) | accepted — pre-existing logic (the diff changes only a comment in `use.bom-copy.ts`), fixed on this branch: per-row request generation token; the loading mark clears only for the latest request |
| fa1 | F2 (medium) | accepted — same fix: apply a response only when its generation is the latest of the row |
| fa2 | – | APPROVED |
| fa3 | F1 (low) | rejected — an FG item size is a required positive integer (`packages/shared/src/item/item.schema.ts:69`), so the null branch does not occur for a reference FG item |
| fa4 | F1 (medium) | accepted — add UI cases for the unit select of step 3 (several conversion options, a non-default unit is selected and reaches the submitted form state) |
| fa5 | – | APPROVED |
| fa6 | F1 (high) | rejected — `canEdit` comes from `useCanEditProjection` = `status === "OPEN" && has(PERMISSIONS.prodev.manage)` (`apps/web/src/features/prodev/components/detail/can-edit.ts:9-11`), the permission gate of the write controls; the diff does not change it (`detail-tabs.tsx:21,44`) |

## Round 2 (delta 74aef8058..2f17caf4b)
### Slice fa1
Verdict: APPROVED  
Summary: [Certain] Temuan fa1 yang diterima sudah diperbaiki. Token generasi per baris mencegah respons lama menimpa hasil terbaru dan mencegah permintaan lama menghapus indikator loading yang masih aktif. Tidak ada cacat baru yang terlihat pada delta.

Findings:
- Tidak ada.

### Slice fa4
Verdict: APPROVED
Summary: [Certain] Finding fa4 diterima dan sudah diperbaiki: tes UI kini mencakup opsi konversi, pemilihan satuan non-default, serta nilai `unit_id` pada form. Delta juga menambahkan perlindungan terhadap hasil salin BOM yang datang tidak berurutan; tidak ditemukan cacat baru pada delta.

Findings:
- Tidak ada.

### Slice fa6
Verdict: APPROVED  
Summary: [Certain] Perbaikan generation memastikan hanya permintaan salin BOM terbaru yang memperbarui hasil, error, dan status loading baris. Bukti penolakan F1 sebelumnya sesuai dengan kode: `canEdit` hanya bernilai benar jika status `OPEN` dan pengguna memiliki `prodev:manage`.

Findings:
- Tidak ada.

