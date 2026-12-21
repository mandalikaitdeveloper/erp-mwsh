# QC lot inspection (S2) — UI

Design rules: `docs/DESIGN.md`. Pattern source: SAP Fiori for Web v1.154 through the `sap-fiori` skill
(user 2026-12-16) and `frontend-design`. The ERP keeps Poppins, its palette, and shadcn/ui. Feature code:
`apps/web/src/features/qc/incoming/`, `apps/web/src/features/purchase/tracking/`,
`apps/web/src/features/purchase/po/`, `apps/web/src/features/me/notification/`.
QA report (black box per AC): `docs/qa/<YYYY-MM-DD>-qc-lot-inspection.md`.

Status: implemented ([quantity](../../../plans/2026-12-16-qc-lot-quantity.md), [quality](../../../plans/2026-12-16-qc-lot-quality-release.md)). No route, list screen, or permission key is
added. An interactive mockup is in `.design-board/qc-lot-inspection/mockup.html` (local only, not committed).
This file wins when the two differ.

This file replaces these parts of `../count-decision-ux/ui.md`: "Hitung Kuantitas dialog", "Koreksi Hitung
dialog", and "Keputusan Kualitas dialog". The version choice and the plan refresh of
`../sampling-standard-simplify/ui.md` stay, with the changes of D6.

## Screen flow

QC:

```mermaid
flowchart LR
  detail["/qc/incoming/$slug (entry: QC staff)"] -->|"Hitung Kuantitas"| count{{"Hitung Kuantitas, one lot"}}
  count -->|"Simpan"| detail
  count -->|"above 110%"| big{{"Simpan 72.000 Pcs?"}}
  big -->|"Simpan"| decide
  count -->|"last lot saved, may decide"| decide{{"Keputusan Kualitas, one lot"}}
  count -->|"last lot saved, may not decide"| detail
  detail -->|"Keputusan Kualitas"| decide
  decide -->|"Simpan"| detail
  decide -->|"last lot saved"| detail
  detail -->|"Koreksi (count row)"| fix{{"Koreksi Hitung"}}
  fix -->|"Simpan Koreksi"| detail
```

Every dialog asks "Buang perubahan?" when the user leaves it with unsaved entries (D5).

Purchasing:

```mermaid
flowchart LR
  bell["Bell (entry: recipient)"] -->|"row"| delivery["/purchase/delivery/$poSlug"]
  list["/purchase/delivery list"] -->|"Nomor PO"| delivery
  history["/purchase/tracking tab Riwayat"] -->|"Nomor PO"| tracking["/purchase/tracking/$poSlug"]
  tracking -->|"PO Delivery"| delivery
  po["PO detail"] -->|"photo in Tindak Lanjut REJECT"| photo{{"Foto cacat"}}
```

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/qc/incoming/$slug` | Receive, count, decide, and read one Incoming | `qc:incoming:read` | Terima Fisik (`qc:incoming:receive`), Hitung Kuantitas and Koreksi Hitung (`qc:incoming:count`), each with the PO category `read` and `receive` keys; Keputusan Kualitas (`qc:incoming:decide` + PO category `read` key) | implemented |
| `/purchase/delivery` | Shipment list | `purchase:tracking:read` | none | implemented |
| `/purchase/delivery/$poSlug` | Difference per item and shipment | `purchase:tracking:read` + PO category `read` key | none added | implemented |
| `/purchase/tracking` tab `Riwayat`, `/purchase/tracking/$poSlug` | Flags of a finished PO, flags per item | `purchase:tracking:read` + PO category `read` key | none added | implemented |
| PO detail | Baris cacat with photos in "Tindak Lanjut REJECT" | read access of the PO detail | open a photo | implemented (existing section) |

## Screen design decisions

| ID | Decision | Not chosen, and why | Rules |
|---|---|---|---|
| D1 | The count, the correction, and the decision stay dialogs (user 2026-12-16) | An object page: Fiori and DS-F04 prefer it for line items. The user chose the dialog | DS-F04 deviation |
| D2 | One lot per view (user 2026-12-16), also in "Keputusan Kualitas". The header holds a "Lot 1 dari 3" select. Each save stores one lot | All lots in one long form: with box lines and photos, one error can hide below several lots | BR15, AC16 |
| D3 | Since 2026-12-19 the footer of Cek Kuantitas and Cek Kualitas has only "Simpan" (primary) and "Batal", for every lot (user decision). "Simpan" closes the dialog; QC opens the next lot from the detail. "Simpan & Lanjut" went away: it moved QC to the next lot when it should not. Before: "Simpan & Lanjut", "Simpan", "Batal" | A wizard: Fiori excludes it for a familiar daily task. A list of lots beside the form: no room on a phone | Fiori dialog footer, DS-B01 |
| D4 | Koreksi Hitung starts with the lines of the last count (user 2026-12-16). "Alasan koreksi" starts empty. A count without lines (BR43) starts empty | An empty form: QC types every correct line again | BR14 |
| D5 | Since 2026-12-17 only when the device cannot keep the entries (final-decision BR21). Leaving with unsaved entries asks "Buang perubahan?" (user 2026-12-16). The buttons are "Buang" and "Batal", with the focus on "Batal". Nothing shows when the entries equal the start values | No question, as DS-O05 says for a dialog: photos and box lines are lost by one wrong key | DS-O05 exception, DS-W04 |
| D6 | The sampling version belongs to the shown lot. A lot chosen in the "Lot 1 dari 3" select starts with the version and the reason of the lot before it, both visible. Since 2026-12-19 no save moves to the next lot (D3). "Pakai standar dialog" goes away | The default for each lot: it drops the user decision of 2026-12-09 (one choice for all lots) | simplify BR12, BR13 |
| D7 | The result stays in the footer: "Hasil hitung" and "Selisih", or "Jumlah cacat" and "Belum diputuskan" | A result at the end of the form: it is out of view while QC types | Fiori: one key fact |
| D8 | After the BA upload, "Sortir lot" and "Tolak seluruh lot" are two radio options with equal weight, empty at first | A red button next to a quiet one: it pushes QC to one decision (BR37: QC decides) | DS-O02, DS-B03 |
| D9 | "Tidak ada cacat" shows only without a baris cacat. With the tick, "Tambah Cacat" is hidden | Both at once with an error: the form can prevent it | BR36 |
| D10 | Flags are pills with text, never color alone. Purchasing sees the numbers in the shipment card, not in the flag | Numbers in the flag: DEC13 | DS-C08, BR28–BR31 |
| D11 | The shipment detail and the target of the bell are on PO Delivery (user 2026-12-16, DEC26) | PO Tracking: since 2026-12-13 its page has no shipment list | BR32–BR34 |
| D12 | One dialog serves three states of a lot: first decision, HOLD without a BA, and HOLD with a BA. After "Tahan Lot" the dialog stays on the lot and shows the BA number with "Unduh BA" | A success dialog with the document: DS-M does not allow it. A jump to another page: QC loses the lot | BR39, BR51–BR53 |
| D13 | "Permintaan Sampel" is a closed section at the end of the form, with the number of lines in its title | Always open: most decisions have no sample | BR54 |
| D14 | The documents of a lot are in one menu "Dokumen" on its row. The menu holds only what the status allows | One button per document: four buttons per row (DS-G04) | BR51, lot-release BR7–BR10 |

## Elements

### Incoming detail `/qc/incoming/$slug` — delta

Floorplan: object page (existing). At most one primary action: "Hitung Kuantitas" while an uncounted lot
exists, else "Keputusan Kualitas".

```wireframe
< QC Incoming @muted
QCI-0042 @primary | Keputusan Kualitas | Hitung Kuantitas @primary
Item / lot | Jumlah diterima | Hasil hitung | Selisih | Rencana sampling | Pekerjaan lot @table
Riwayat @card
Hitung: 998 Pcs, selisih −2 · 34 box fisik · 7 box dibuka dari minimal 7 · 1 box (@ 28, −2) | Koreksi
Keputusan: GOOD 995, REJECT 3 · 3 cacat dari 80 unit · Rekomendasi Terima | [foto] @muted
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Page load | items, lots, counts with lines, decisions with baris cacat | `GET /api/app/qc/incoming/:slug` | `qc:incoming:read` | AC14, AC47 |
| Hitung Kuantitas | shows while a countable lot exists | → Hitung Kuantitas dialog, first uncounted lot | `qc:incoming:count` + PO category `read` and `receive` keys | AC1, AC48 |
| Status | pill per lot: "HOLD", "RELEASE", "REJECT". Without one: "Belum dihitung" or "Belum diputuskan 1.000" | – | `qc:incoming:read` | AC45, AC60 |
| Dokumen (menu per lot) | "Unduh BA" and "Unggah BA" for a HOLD. The other documents: [lot-release](../lot-release/ui.md#incoming-detail-qcincomingslug--delta) | BA print; → Unggah BA dialog | `qc:incoming:read`; upload: `qc:incoming:decide` + PO category `read` key | AC61, AC62 |
| Keputusan Kualitas | shows while a counted lot has an undecided quantity | → Keputusan Kualitas dialog, first such lot | `qc:incoming:decide` + PO category `read` key | AC42, AC49 |
| Lot table | Jumlah diterima (`received_qty`, was "Acuan hitung"), Hasil hitung (was "Hasil fisik"), Selisih, the boxes of the Packing List and "Box dibuka" ([final-decision](../final-decision/README.md) AC36), plan, work state | – | `qc:incoming:read` | AC1, AC6 |
| Riwayat, count line | counted quantity, Selisih, box numbers, opened and minimum, automatic note, typed reasons, average and strong warning. A count from before the release shows its quantity only | – | `qc:incoming:read` | AC11, AC13, AC14, AC21, AC22, AC48 |
| Koreksi (count line) | the last count of the lot | → Koreksi Hitung dialog | `qc:incoming:count` + PO category `read` and `receive` keys | AC15 |
| Riwayat, HOLD line | "HOLD", the BA number, its files, the typed reason, "Dibatalkan" after a correction | open a file; Koreksi (existing dialog with a reason) | `qc:incoming:read`; Koreksi: `qc:incoming:correct` | AC61, AC65 |
| Riwayat, decision line | samples with their Goods Issue number, Jumlah cacat, recommendation, baris cacat with reason and photos, typed reason, sampling version | open a photo → Foto cacat dialog | `qc:incoming:read` + PO category `read` key for a photo | AC47, AB12 |

### Terima Fisik dialog — delta

Only the reason field and its limit change. [final-decision](../final-decision/ui.md) replaces the quantity field with box lines.

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Alasan kelebihan terima | shows when the item total is above the quantity of its own shipment (was: above `allocated_qty`) | – | `qc:incoming:receive` + PO category `read` and `receive` keys | AC28, AC29 |
| Quantity above 110% of the shipment | field error "Paling banyak 7.920 Pcs (110% dari jumlah kiriman)" | – | same | AC29; replaced by [receive-quantity-difference ui](../receive-quantity-difference/ui.md) (planned): a warning and a confirmation |
| Simpan | – | `POST /api/app/qc/incoming/:slug/receive` | same | AC28, AC29 |

### Hitung Kuantitas dialog

Task: QC staff count one lot from its boxes, several times per day, next to the goods. Floorplan: dialog,
`sm:max-w-3xl`, full screen below `sm`. Header, lot bar, and footer stay in view. Only the body scrolls.

```wireframe
Hitung Kuantitas @primary | x @muted
Lot 1 dari 3 [LOT-0012 · BOX PARFUM 50 ML] | Jumlah diterima 1.000 Pcs @primary
Isi per Box | Jumlah Box Fisik | = 1.000 Pcs | Tambah Isi Lain
[x] 1 box sisa berisi 10 Pcs
Jumlah Box Dibuka (Minimal 7 dari 34 box)
Temuan: Jumlah Box | Isi Sebenarnya | −2 Pcs | Tambah Temuan
Rincian: 32 box (@ 30) | 1 box (@ 28) | 1 box sisa (@ 10) @table
Hasil hitung 998 · Selisih −2 | Simpan @success | Batal @muted
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Lot select | uncounted lots: item name, lot code; "Lot n dari m". One lot: plain text | change the lot (asks first with unsaved entries) | `qc:incoming:count` + PO category `read` and `receive` keys | AC16 |
| Jumlah diterima | `received_qty` with unit | – | same | AC1 |
| Baris isi: Isi per Box, Jumlah Box Fisik | typed; the line total | Tambah Isi Lain; remove a line when two or more exist | same | AC1, AC2 |
| Box sisa (checkbox) | shows with one baris isi and a remainder; on at first. Hint: "Isinya berbeda? Hapus centang, lalu catat sebagai temuan." The hint does not show in a `KG` lot | off: no such box | same | AC6, AC7 |
| Jumlah Box Dibuka | text since 2026-12-17 (final-decision BR1); at most 500 for a lot in `KG` | – | same | AC3, AC10 |
| Alasan box dibuka kurang dari minimal | removed on 2026-12-17 (final-decision BR1) | – | same | AC11 |
| Temuan: Jumlah Box, Isi Sebenarnya | typed; the effect per line. With two or more baris isi: the select "Temuan pada box isi" | Tambah Temuan; remove a line | same | AC2, AC4, AC5 |
| Berat bersih (unit `KG`, instead of Temuan) | one field per opened box; hint with T; strong warning at the field; average warning. With a box sisa or two or more baris isi: the select "Jenis box" per weight (A11) | – | same | AC17–AC22 |
| Rincian hitungan | Box normal, Temuan, Box sisa: boxes × contents = quantity; read-only | – | same | AC4, AC6 |
| Alasan jumlah melebihi sisa PO | shows when the Selisih is above the PO remainder | – | same | AC23–AC25 |
| Hasil hitung, Selisih | computed in the form; the server computes them again | – | same | AC1, AC12 |
| Simpan | the lines, the opened boxes, the reasons, the versions, `idempotency_key` | `POST /api/app/qc/incoming/:slug/counts` with one lot | same | AC1–AC27, AC41 |
| Confirmation above 110% | title "Simpan 72.000 Pcs?", Jumlah diterima 7.200, Hasil hitung 72.000; "Simpan" and "Batal", focus on "Batal" | "Simpan" sends the confirmation with the count | same | AC26, AC27 |

The form shows no SJ quantity (BR11).

### Koreksi Hitung dialog

Floorplan, fields, and checks: as Hitung Kuantitas, for one lot without a lot select.

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Start values | the lines, opened boxes, findings or weights, and reasons of the last count (D4) | – | `qc:incoming:count` + PO category `read` and `receive` keys | AC15 |
| Alasan Koreksi | required, at most 500 characters, empty at first | – | same | AC15 |
| Simpan Koreksi (primary) | – | `POST /api/app/qc/incoming/:slug/corrections` (`COUNT`) → detail | same | AC15, AB8 |

### Keputusan Kualitas dialog

Task: QC staff record the defects of the sample and decide one lot. Floorplan: dialog, same frame as the count.

```wireframe
Keputusan Kualitas @primary | x @muted
Lot 1 dari 2 [LOT-0012 · BOX PARFUM 50 ML] | Belum diputuskan 1.000 Pcs @primary
Periksa 80 unit · Terima sampai 7 cacat (Ac) · Tolak mulai 8 cacat (Re) | Ubah Standar @muted
Cacat sampel: Jumlah | Alasan | [foto] Tambah Foto | Tambah Cacat
Rekomendasi: Terima @card
(x) Terima | ( ) Tahan lot (HOLD)
GOOD | REJECT | Alasan Berbeda dari Rekomendasi | Catatan
Permintaan Sampel (2): Peminta | Penerima | Jumlah | Keperluan | Tambah Sampel
Jumlah cacat 3 dari 80 · Belum diputuskan 0 | Simpan @success | Batal @muted
```

The same dialog for a lot on HOLD:

```wireframe
Keputusan Kualitas @primary | x @muted
Lot 1 dari 2 [LOT-0012 · BOX PARFUM 50 ML] | HOLD 1.000 Pcs @primary
Lot ditahan. 9 cacat dari 80 unit, tolak mulai 8. @card
BAH-202612-00001 | Unduh BA @primary
BA bertanda tangan: belum ada | Unggah BA
( ) Sortir lot | ( ) Tolak seluruh lot @muted
Belum diputuskan 1.000 | Lot Berikutnya | Tutup @muted
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Lot select | counted lots with an undecided quantity | change the lot (asks first with unsaved entries) | `qc:incoming:decide` + PO category `read` key | AC41, AC49 |
| Start values after a corrected first decision | the baris cacat and photos of the corrected decision, with the note "Diisi dari keputusan yang dikoreksi. Periksa lagi." GOOD, REJECT, and the reasons start empty | – | same | AC47, AB11 |
| Plan line | n unit, Ac, Re, version name. Without a plan: "Lot ini tidak memakai rencana sampling." | – | same | AC42, AC48 |
| Ubah Standar | the `PUBLISHED` versions and "Alasan memakai standar ini" (D6). Hidden in a later decision of the lot | `GET /api/app/qc/sampling-standard?status=PUBLISHED&search&page&take`, `GET /api/app/qc/incoming/:slug/sampling-plans?standard` | `qc:incoming:sampling-choose` | – |
| Cacat sampel ("Cacat" without a plan) | per line: Jumlah, Alasan, photos. Hint: "Satu unit dicatat satu kali. Bila ada dua cacat, tulis keduanya di alasan." | Tambah Cacat, Tambah Foto, view or remove a photo, remove a line | `qc:incoming:decide` + PO category `read` key | AC42–AC44, AC51, AC52 |
| Cacat sampel of a later decision | the lines of the first decision, read-only | – | same | AC49 |
| Tidak ada cacat (checkbox) | shows without a line (D9) | on: GOOD = the undecided quantity, REJECT = 0 | same | AC50 |
| Rekomendasi | "Rekomendasi: Terima" (green) or "Rekomendasi: HOLD" (red), with an icon, the numbers, and the text of BR37 | – | same | AC43 |
| Hasil pemeriksaan | radio "Terima" and "Tahan lot (HOLD)". In the first decision at or above Re only HOLD is possible, so the form shows text instead of the radio. A later decision has no such limit: once a HOLD has ended, the rest is decided as GOOD and REJECT, and HOLD stays a choice. HOLD hides GOOD, REJECT, and the samples. Below Re, without a plan, or in a later decision, it needs "Alasan Menahan Lot" | – | same | AC45, AC59 |
| Tahan Lot (primary for HOLD) | the cacat sampel, photos, reason, plan key, versions, `idempotency_key` | `POST /api/app/qc/incoming/:slug/decisions` with the result HOLD. Then the lot shows its HOLD state (D12) | same | AC45, AC59 |
| HOLD state: Unduh BA | BA number, the content of BR51 | BA print in the print window | `qc:incoming:read` | AC61 |
| HOLD state: Unggah BA | the files with name and size; "Hapus" with a reason until a later decision | → Unggah BA dialog | `qc:incoming:decide` + PO category `read` key | AC62 |
| HOLD state: Tindakan untuk lot ini | radio "Sortir lot", "Tolak seluruh lot". Off until a BA file exists, with the hint "Unggah BA yang sudah ditandatangani dulu." | "Tolak seluruh lot" fills GOOD 0 and REJECT = the undecided quantity. "Sortir lot" opens Cacat sortir and empty quantities. When a part of the lot is GOOD already, the second option is "Tolak sisa lot". It fills the same quantities, but it also opens Cacat sortir, because BR47 then needs baris cacat | same | AC45, AC46, AC62, AC66 |
| Cacat sortir | lines as Cacat sampel; shows for "Sortir lot" or after "Tambah Cacat Sortir" | Tambah Cacat Sortir | same | AC53 |
| GOOD, REJECT | filled by BR38 until QC types. A later decision starts with the baris cacat that no active decision has rejected yet ([data.md](data.md#calculation-rules)). The undecided rest is in the footer | – | same | AC44–AC50 |
| Alasan Berbeda dari Rekomendasi | shows when BR40 needs it | – | same | AC46, AC49 |
| Permintaan Sampel | per line: Peminta (radio QC, Prodev), Penerima, Jumlah, Keperluan. The footer then shows "Dapat diserahkan 982". Sum above GOOD: field error "Paling banyak 997 Pcs" | Tambah Sampel, remove a line | `qc:issue:write`; hidden without it | AC63 |
| Catatan (opsional) | existing | – | same | – |
| Simpan | the lines, photos, quantities, reasons, plan key, versions, `idempotency_key` | `POST /api/app/qc/incoming/:slug/decisions` with one lot | same | AC42–AC53, AB9–AB11 |

### Unggah BA dialog

One HOLD. The dialog opens from the decision dialog, the menu "Dokumen", and the `Penyerahan` list.

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Title and data | "Unggah BA BAH-202612-00001", item, lot, held quantity | – | `qc:incoming:decide` + PO category `read` key | AC62 |
| File | PDF, JPEG, PNG, or WebP, at most 10 MB; "2 dari 5 file" | Pilih File; a photo from the phone is possible | same | AC62 |
| Unggah (primary) | – | `POST /api/app/qc/attachment/DECISION/:decisionSlug`, one request per file | same | AC62 |

### BA HOLD print

The existing document print (A4), status "HOLD". It shows the fields of BR51, with the quantity that the HOLD stored, and one row per baris cacat. The signature boxes are QC, Kepala QC,
and Purchasing. A corrected HOLD has the watermark "DIBATALKAN".

### Goods Issue dialog `/qc/issue` — delta

The select "Tujuan" gets the option "Prodev". A QC sample keeps the option of today.

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Tujuan | "Prodev" is new | `POST /api/app/qc/issue` (existing) | `qc:issue:write` | AC64 |

### Foto cacat dialog

One photo with the title "Foto 1: Tutup bocor" and "Tutup". Before the save it shows the local file. After
the save it reads a short-lived link when the dialog opens.

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Photo (Incoming) | reason, photo | `GET /api/app/qc/incoming/:slug/defect-photos/:photoSlug` | `qc:incoming:read` + PO category `read` key | AC47, AB12 |
| Photo (PO detail) | reason, photo | `GET /api/app/purchase/po/:slug/reject-followups/photos/:photoSlug` | read access of the PO detail + PO category `read` key | AC54, AB12 |

### PO Delivery detail `/purchase/delivery/$poSlug` — delta

Floorplan: object page (existing).

```wireframe
< PO Delivery @muted
PO-0012 @primary
KARTU GARANSI · Dipesan 9.000 · Diterima 9.030 | Ada kelebihan @card
Pengiriman Udara @card
Item | Dikirim | Diterima | Hasil hitung | Selisih | Catatan @table
KARTU GARANSI | 1.800 | 1.800 | 1.860 | +60 | 2 box lebih (+60). Alasan: ...
BOX PARFUM | 1.000 | 1.000 | Belum dihitung | – | –
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Item card flag | "Ada kelebihan", "Kelebihan lebih dari 10%", or "Ada kekurangan"; the same pill on the PO Tracking item card | `GET /api/app/purchase/tracking/:poSlug` | `purchase:tracking:read` + PO category `read` key | AC31–AC36 |
| Shipment card, item table | Dikirim, Diterima, Hasil hitung, Selisih, Catatan (automatic note and typed reasons). It replaces the line "name × quantity" | `GET /api/app/purchase/tracking/:poSlug/shipments` | same | AC35, AC37, AC38 |
| Not counted | "Belum dihitung" in Hasil hitung, "–" in Selisih | – | same | AC38 |
| Kirim (existing shipment sheet) | the shippable quantity; a count surplus does not lower it. With a count surplus and a shippable quantity above 0, a hint: "Sisa PO 7.140. Kelebihan hitung 60 tidak mengurangi jumlah yang dapat dikirim." Error: "Kuantitas melebihi sisa yang dapat dikirim (7200)" | `POST /api/app/purchase/tracking/:poSlug/shipments`; the edit of a shipment: `PATCH /api/app/purchase/tracking/:poSlug/shipments/:shipmentSlug` (both existing) | `purchase:tracking:write` + document keys | AC30 |

Below `sm` each table row becomes a block with labels, so that no number needs a sideways scroll.

### Purchasing lists — delta

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| `/purchase/delivery`, column "Hasil QC" | the flags of the items in the shipment, or "-" | `GET /api/app/purchase/tracking/deliveries` | `purchase:tracking:read` | AC31–AC36 |
| `/purchase/tracking` tab `Riwayat`, under "Status PO" | the flags of the PO | `GET /api/app/purchase/tracking` | `purchase:tracking:read` | AC31, AC36 |

### Bell — delta

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Row of a count difference | "Selisih hitung QC", PO number, transport, item with difference, time; no amount | `GET /api/app/me/notifications`; click → mark read, then `/purchase/delivery/$poSlug` (D11) | `purchase:tracking:read` + PO category `read` key ([receive-quantity-difference](../receive-quantity-difference/README.md) BR5, planned) | AC39, AC40 |

### PO detail, "Tindak Lanjut REJECT" — delta

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Catatan QC | one line per baris cacat: number, reason, photo buttons. A decision from before the release keeps its text | open a photo → Foto cacat dialog | read access of the PO detail + PO category `read` key | AC54 |

## Permission matrix

| Action (permission) | RM warehouse staff | QC staff | QC reader | Purchasing with tracking write | Purchasing reader |
|---|---|---|---|---|---|
| Terima Fisik (`qc:incoming:receive` + PO category `read` and `receive`) | allow | deny | deny | deny | deny |
| Read the Incoming, lines, and "Riwayat" (`qc:incoming:read` + PO category `read`) | allow | allow | allow | deny | deny |
| Hitung Kuantitas, Koreksi Hitung (`qc:incoming:count` + PO category `read` and `receive`) | deny | allow | deny | deny | deny |
| Keputusan Kualitas (`qc:incoming:decide` + PO category `read`) | deny | allow | deny | deny | deny |
| Permintaan Sampel (`qc:incoming:decide` and `qc:issue:write` + PO category `read`) | deny | allow | deny | deny | deny |
| Print the BA HOLD (`qc:incoming:read` + PO category `read`) | allow | allow | allow | deny | deny |
| Upload or delete a BA file (`qc:incoming:decide` + PO category `read`) | deny | allow | deny | deny | deny |
| Ubah Standar (`qc:incoming:sampling-choose`) | deny | allow | deny | deny | deny |
| Open a photo on the Incoming (`qc:incoming:read` + PO category `read`) | allow | allow | allow | deny | deny |
| See flags and the shipment table (`purchase:tracking:read` + PO category `read`) | deny | deny | deny | allow | allow |
| Receive the bell (`purchase:tracking:write`, `purchase:tracking:read` + PO category `read`; replaced by [receive-quantity-difference](../receive-quantity-difference/README.md) BR5, planned: `purchase:tracking:read` + PO category `read`) | deny | deny | deny | allow | deny |
| See baris cacat and photos on the PO detail (its read access + PO category `read`) | deny | deny | deny | allow | allow |

Roles are table-driven. The columns name the usual grants; a deployment can combine them. A row with a PO
category key denies an account without that key (AB7, AB12).

## List loading mode

N/A: no new list screen. `/purchase/delivery` and the tab `Riwayat` keep their mode (README → C7).

## Forms

| Form | Fields | Checks before the request | Server errors mapped | Status |
|---|---|---|---|---|
| Hitung Kuantitas | baris isi, box sisa, opened boxes, findings or weights, reasons | BR1–BR3, BR8, BR10, BR16, BR24, BR25 | 422 details → the field of the line, or a form message for an error of a whole list; 409 → form message and a fresh read; entries stay | implemented |
| Koreksi Hitung | the same, and Alasan Koreksi | the same, BR14 | the same; stock opname message (AB8) → form message | implemented |
| Unggah BA | 1–5 files | type and size (BR52) | 400, 413 → at the file; 409 `QC_ATTACHMENT_LOCKED` → form message and a fresh read | implemented |
| Keputusan Kualitas | result, cacat sampel, tick, cacat sortir, photos, action, GOOD, REJECT, reasons, samples, Catatan | BR36, BR39, BR40, BR45, BR47, BR49, BR54, BR55 | 422 details → the field of the line; a refused photo → its line; 413 → form message; 409 `SAMPLING_PLAN_CHANGED` as today | implemented |
| Terima Fisik | existing | BR26 | existing | implemented |

Rules for all four:

- "Simpan" stays active with invalid entries. It shows every field error and moves the focus to the first one (DS-O04).
- Numbers use the Indonesian format: `1.200` and `24,75`. `1.2` is refused with "Isi dengan angka, misalnya 1.200". A
  whole-number field opens the numeric keyboard, a weight field the decimal one.
- A field that appears by a rule (a reason, a weight) keeps its text when it hides and shows again in the same dialog.
- While a save runs, the fields are read-only, the buttons do not react, and the primary reads "Menyimpan…".
- After each save a toast names the lot: "Hitungan LOT-0012 tersimpan", and the dialog closes (D3). A Cek ulang stays on the lot
  and opens its next check only after the fresh detail is loaded, because each save changes the version of the Incoming.

## States

| Region | Empty | Loading | Error |
|---|---|---|---|
| Count dialog | Temuan: "Catat box yang isinya berbeda. Box lain dihitung sesuai isi per box." Weights: "Isi jumlah box dibuka untuk memasukkan berat." | next lot: the body shows a skeleton, the footer waits | 403 or 404: the dialog closes and the page shows its state. 409: "Data Incoming berubah. Periksa lagi isian Anda." |
| Decision dialog | Cacat sortir: "Catat cacat di luar sampel. Cacat ini tidak mengubah rekomendasi." | plan refresh: as `../sampling-standard-simplify/ui.md` → States | photo upload fails: the decision is not saved, the entries and photos stay (AB9) |
| Lost answer of a save | – | – | DS-M07: "Status penyimpanan belum pasti", fields read-only, "Kirim Ulang" with the same `idempotency_key`. See "Uncertain save" below |
| Saved, but the refresh fails | – | – | the toast, then the `Alert` "Hitungan tersimpan. Data terbaru gagal dimuat." with "Muat Ulang" |
| A photo that the browser cannot read, or a sixth photo in a line | – | "Menyiapkan foto…" in the line | at the line: "Foto tidak bisa dibaca. Gunakan JPEG, PNG, atau WebP." or "Paling banyak 5 foto per cacat." |
| Last lot counted by another user | "Semua lot sudah dihitung." with "Tutup" | – | – |
| Shipment table | shipment without QC: "Belum dihitung" | existing skeleton | existing |

Uncertain save:

- The page owns the attempt, not the dialog: the key, the payload, and the files stay unchanged while the result is unknown, also
  after the dialog closes (FS12, L472). The rules are those of the decision today ([sampling-standard](../sampling-standard/ui.md#states)).
- Only the answer to "Kirim Ulang" ends the uncertainty: the first result, or a refusal that the server gives only after its replay
  check. Any other refusal keeps the attempt. "Periksa Data" loads the Incoming again, but a missing count or decision proves nothing:
  the first request can still wait for a lock.
- Leaving asks "Tutup tanpa memastikan status?" instead of D5. The page then shows the `Alert` "Status penyimpanan belum pasti" with
  "Periksa Data" and "Kirim Ulang". A new open of the dialog shows the same attempt, read-only. The other write dialogs of the
  Incoming stay closed until the result is known.
- The same rules hold for "Unggah BA" and "Keluarkan Barang" on this page. Their `Alert` opens the attempt again with "Lihat Unggahan BA"
  or "Lihat Pengeluaran". While a BA upload is uncertain, the decision dialog shows the notice and saves nothing.

## Accessibility

Target: WCAG 2.2 AA.

- The dialog has a name from its title. The focus starts in the first field and returns to the opener, or to the
  page title when the opener is gone.
- "Hasil hitung", "Selisih", and the recommendation are in a polite live region.
- An error sets `aria-invalid` and is linked with `aria-describedby`. A new line takes the focus in its first empty
  field. After a removed line the focus goes to the add button of the section.
- Each icon button names its line, for example "Hapus temuan 2". Each photo button names the photo and the reason.
- Targets are 44 px on touch. Input text is 16 px on a phone, so that the browser does not zoom.
- Minus and plus signs, text, and an icon carry the meaning next to each color.

## Differences from Fiori

| Difference | Fiori source | Decided by | Risk |
|---|---|---|---|
| Count and decision with line items in a dialog | Dialog → Usage; Object page | user 2026-12-16 (D1) | A lot with many findings or weights scrolls inside the dialog. The fixed footer and one lot per view reduce it |
| Poppins, the ERP palette, shadcn/ui | Visual foundations | `AGENTS.md` → Frontend rules | none for the task |
| The save button is green (`success`) | Button → Emphasized | DS-B01 | The green can read as "Terima". The label names the save |

## Known deviations

- DS-F04: the QC dialogs keep line items (existing row in `docs/DESIGN.md` → Known Deviations).
- DS-O05: the three QC dialogs are the first dialogs with an unsaved guard (user 2026-12-16). The implementation
  updates DS-O05 and its row in `docs/DESIGN.md` and `docs/design.rules.json`.

## Open points

| Point | Owner | Default in this file |
|---|---|---|
| An opened box in a `KG` lot with a box sisa or two baris isi: which contents does its weight follow? (README A11) | user | a select "Jenis box" per weight; the box sisa compares with its own contents |
