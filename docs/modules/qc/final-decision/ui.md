# QC final decision (S4) — UI

Status: implemented. Frame, accessibility, and uncertain saves: as [lot-inspection ui](../lot-inspection/ui.md). This file replaces its
"Keputusan Kualitas dialog", its decisions D5 and D13, and the parts of "Hitung Kuantitas dialog" named below.

## Screen flow

```mermaid
flowchart LR
  detail["/qc/incoming/$slug (entry: QC staff)"] -->|"Terima Fisik"| receive{{"Terima Fisik"}}
  receive -->|"Terima ke Gudang QC"| detail
  detail -->|"Cek Kuantitas"| count{{"Cek Kuantitas"}}
  count -->|"Cek Ulang"| count
  count -->|"Hold: BA in the same dialog"| count
  count -->|"Release"| quality{{"Cek Kualitas"}}
  detail -->|"Cek Kualitas"| quality
  quality -->|"Cek Ulang"| quality
  quality -->|"Hold: BA in the same dialog"| quality
  quality -->|"Release"| final{{"Keputusan Akhir"}}
  detail -->|"Keputusan Akhir"| final
  final -->|"Simpan & Transfer"| detail
```

The page has one button per step that some lot waits for. The first step in the order of the diagram is the primary action, and the others are
outline buttons. After a Hold the dialog stays on the lot and shows its Berita Acara with "Unduh BA" and "Unggah BA". A check that releases the
last lot opens the next step. The close button is "Tutup" while the entries stay on the device, and "Batal" when they do not.

## Elements

### Terima Fisik dialog

The item part changes. The Surat Jalan fields, the files, and the notes stay.

```wireframe
BOTOL KACA 30 ML: SJ 3.100 Pcs | [ ] Item ini tidak datang @primary
Isi box sesuai Packing List @muted
Jumlah Box 10 | Isi per Box 200 | = 2.000 Pcs
Jumlah Box 11 | Isi per Box 100 | = 1.100 Pcs
Tambah Isi Lain
Batch supplier (opsional) | Tambah batch
21 box · Jumlah diterima 3.100 Pcs @card
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Baris box | Jumlah Box and Isi per Box, typed from the Packing List, which "Dokumen tersimpan" opens when it is attached; the total of the line is read-only | Tambah Isi Lain, remove | `qc:incoming:receive` + PO category `receive` | AC26 |
| Jumlah diterima | boxes and quantity of the item; "Kurang 1.100 Pcs dari surat jalan" or "Lebih …" when it differs | – | same | AC26 |
| Item ini tidak datang | hides the fields of the item; the item stays in the PO remainder | – | same | AC27 |
| Batch | each supplier batch has its own boxes and becomes its own lot | Tambah batch, remove | same | AC26 |
| Terima ke Gudang QC | – | `POST /qc/incoming/:slug/receive` | same | AC26, AC27 |

### Cek Kuantitas dialog

```wireframe
Cek Kuantitas @primary | Cek ke-1 @muted
Jumlah diterima 1.000 Pcs
Packing list 40 box (40 @ 25). Ubah kalau jumlah fisik berbeda. @muted
Jumlah Box Fisik 40 | Isi per Box 25 | = 1.000 Pcs
Jumlah Box Dibuka 8 (Minimal √40 + 1 = 8 box, dibulatkan ke atas)
Box tidak sesuai: Jumlah Box | Good per Box | Reject 2 Pcs | Tambah Box
Good 998 · Reject 2 @card
(x) Cek ulang (sisa 3) | ( ) Release | ( ) Hold
Simpan @success | Tutup @muted
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Isi box | filled from the boxes of the Packing List, which stay readable above the lines. Empty for a lot from before the release | Tambah Isi Lain, remove | `qc:incoming:count` + PO category keys | AC28, AC29 |
| Jumlah Box Dibuka | filled from the formula until QC types; the formula below it | – | `qc:incoming:count` + PO category keys | AC1 |
| Box tidak sesuai | Jumlah Box, Good per Box; Reject is read-only | Tambah Box, remove | same | AC2 |
| Hasil pilihan | shows with a difference; "Cek ulang" names what is left, and it is off at 0 | – | same | AC3, AC4 |
| Simpan | the entry and its outcome | `POST /qc/incoming/:slug/counts` | same | AC3–AC6 |

### Cek Kualitas dialog

```wireframe
Cek Kualitas @primary | Cek ke-1 @muted
Periksa 80 Pcs dari 8 box yang dibuka · Ac 7 · Re 8 | Ubah Standar @muted
Total Reject 3 | Good 77
Jumlah | Keterangan | Foto (opsional) | Tambah Keterangan
Jumlah baris 3 dari 3 @card
(x) Cek ulang (sisa 3) | ( ) Release | ( ) Hold
Simpan @success | Tutup @muted
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Total Reject, Good | typed; Good is read-only | – | `qc:incoming:decide` + PO category `read` | AC7 |
| Baris reject | quantity, reason, photos; the first line opens by itself above 0 | Tambah Keterangan, remove | same | AC8 |
| Jumlah baris | the sum against Total Reject; "Simpan" is off while they differ | – | same | AC9 |
| Hasil pilihan, Alasan | as above; a red notice at or above Re; the reason of BR12 | – | same | AC10, AC11 |
| After a Hold | BA download and upload; then "Release" with sorted defects, or "Tolak seluruh lot". A held rest of a partly GOOD lot shows only "Release", with a hint | `POST /qc/incoming/:slug/decisions` | same | AC12, AC13 |

### Keputusan Akhir dialog

```wireframe
Keputusan Akhir @primary
Good 995 | Reject Kuantitas 2 | Reject Kualitas 3 @card
Sampel QC: Jumlah | Penerima | Keterangan @card
Sampel Prodev: Jumlah | Penerima | Keterangan | Tambah Pengambilan @card
Total Good 978 · Total Reject 22 @primary
Dikirim ke Gudang RM
Simpan & Transfer @success | Tutup @muted
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Card 1 | Good, Reject kuantitas, Reject kualitas; read-only | – | `qc:incoming:decide` + PO category `read` | AC15 |
| Card 2 | lines "Sampel QC" and "Sampel Prodev" stand ready with their Penerima filled in; an empty quantity is no sample | Tambah Pengambilan, remove | also `qc:issue:write`; hidden without it | AC16, AC17 |
| Totals | Total Good, Total Reject, the warehouse | – | same | AC16 |
| Simpan & Transfer | – | `POST /qc/incoming/:slug/final-decisions` | same | AC18–AC20 |

### Prints

| Print | When | Content |
|---|---|---|
| Laporan Kuantitas | a Release of the quantity check | lot data, boxes, opened boxes, Good, Reject, the missing boxes, and the reasons |
| BA Kuantitas | a quantity Hold | the same, with the BA number and the signature boxes QC, Kepala QC, and Purchasing |
| Laporan Kualitas | after the final decision | as today, plus the reason of BR12, the samples, Total Good, and Total Reject |

## Entries that stay (BR21)

- A form stores its entries 300 ms after each change. Closing keeps them and asks nothing.
- The next open shows the entries and "Isian terakhir dipulihkan" with "Mulai dari awal".
- Entries for another version of the lot stay, and the form checks them against the fresh lot.
- Entries older than 7 days are removed. A browser that refuses storage keeps today's behavior, without an error.
