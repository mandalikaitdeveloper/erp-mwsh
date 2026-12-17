# QC checks with an outcome, and the final decision (S4)

Status: implemented ([plan](../../../plans/2026-12-17-qc-final-decision.md))
Owner modules: backend `apps/api/src/modules/application/qc/incoming/`, contract `packages/shared/src/qc/incoming/`, frontend `apps/web/src/features/qc/incoming/`
Base path: `/api/app/qc`
Plans: [2026-12-17-qc-final-decision](../../../plans/2026-12-17-qc-final-decision.md)

## Purpose

`Terima Fisik` records the boxes of the Packing List. A lot then passes three steps: the quantity check, the quality check, and the
final decision.
Each check ends with an outcome: check again, hold, or release. The final decision shows the result, takes the samples, and
moves the good quantity to the destination warehouse in the same save.

This change builds on [lot-inspection](../lot-inspection/README.md) (S2) and [lot-release](../lot-release/README.md) (S3). Their
rules stay, except the rows of "Rules that this change replaces".

## Problem and impact

- Problem: a shortage in the count has no outcome. QC cannot count again without a correction, and cannot hold the lot with a
  document.
- Problem: one form holds the defects, GOOD, REJECT, and the samples. QC then makes a separate `Penyerahan`.
- Problem: a closed or reloaded form loses its entries.
- Who: QC staff, the warehouse that waits for the goods, and Purchasing, which reads the shortage.
- Outcome: one lot goes from receipt to the destination warehouse in three short forms, with a document per outcome.
- Success signal: AC1–AC50 pass.
- Non-goals: a claim to the supplier for a sample, an approval by the receiver, and a draft that moves to another device.
- Affected data: counts, decisions, attachments, Goods Issues, `Penyerahan`, and stock of Gudang QC and the destination.

## Codebase findings

- Exists: the count from boxes with ⌈√N⌉ + 1 (`packages/shared/src/qc/incoming/count-calculation.ts`, `minimumOpenedBoxes`).
- Exists: the sampling plan from the AQL matrix (`apps/api/src/modules/application/qc/internal/sampling-plan.calc.utils.ts`).
- Reuse: a HOLD decision stores defects without a stock posting, and a later decision links to its sample
  (`apps/api/src/modules/application/qc/incoming/incoming.decision.service.ts`, `decideLot`).
- Reuse: samples post as Goods Issues in the transaction of the decision (`postDecisionSamples`).
- Gap: only `penyerahan.service.ts` can hand over. A service must not import the service of another feature, so the posting moves
  to `qc/internal/`.
- Gap: the attachment owner has no count, so a count cannot own a signed Berita Acara.
- Gap: the web app keeps form entries in React state only.
- Exists: the box lines of Terima Fisik on the lot (`lots[].packing_lines`). The count form copied them into fields, so QC saw them as
  a second entry.
- Practice: the sampling plan √N + 1 rounds up to a whole container (IK.QC.01.01; PharmTech, "√N+1 rule").
- Practice: receiving software fills the expected count from the packing list, and staff change only a difference (vendor blogs of
  Racklify and PackageX; weak sources).

Weak points (told to the user):

- W1: PR #978 is not merged. This branch contains it, so #978 merges first or closes.
- W2: a release at or above Re accepts a lot that the sampling standard rejects. BR12 asks for a reason and prints it.
- W3: a defect without a photo is weaker evidence for a claim (BR10).
- W4: boxes that show without an entry can hide a missing box, because QC can save without a count. S2 DEC2 refused them for this reason.
  The user chose them with the button of BR23.
- W5: an arrival without a Surat Jalan has no supplier delivery number for a claim. BR24 now requires the Surat Jalan.
- W6: without the SPK, QC needs a device at the goods. No paper sheet remains for a network failure (BR25).

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| QC staff | Save a quantity check with its outcome; upload its signed BA | `qc:incoming:count` + PO category `read` and `receive` keys | PO categories of the role | implemented |
| QC staff | Save a quality check | `qc:incoming:decide` + PO category `read` key | PO categories of the role | implemented |
| Kepala QC, or another holder of the key | Save the final decision of a lot; release a held lot without a new check; reject a whole lot (BR36) | `qc:incoming:release` + PO category `read` key. The key needs `qc:incoming:read`, `count`, and `decide` | PO categories of the role | implemented |
| Kepala QC | Add samples to the final decision | also `qc:issue:write` | as above | implemented |
| Warehouse staff | See the `Penyerahan` of their own warehouse, and receive it (BR37–BR39) | `qc:penyerahan:receive`, which needs `qc:penyerahan:read`, and access to the destination warehouse. No PO category key | their warehouses | implemented |
| QC reader | Print the reports and the BA | `qc:incoming:read` + PO category `read` key | as above | implemented |

Two new keys, `qc:incoming:release` and `qc:penyerahan:receive`. No role gets them by itself: an administrator gives the first to Kepala QC and the
second to the warehouse staff before the release, else only a system account can do that step. The final decision sends the goods without `qc:penyerahan:submit`, because the transfer is part of the decision.

## Business rules

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | "Jumlah box dibuka" is ⌈√N⌉ + 1 of the N physical boxes, at most N. The form shows it as text with its formula; QC does not type it. When "Reject" and "Box isi lebih" hold more boxes, the number rises to them | user 2026-12-17 ("tidak dapat diinput tapi langsung muncul"; "ikut rumus, naik otomatis") | shared calculation, service, form | implemented |
| BR2 | The form has the columns Good and Reject, each with its boxes and pcs. In Reject, QC enters the boxes first, then the pcs that each box misses; Good follows. A box of 25 with 23 is 1 reject box with Reject 2, and its other 23 pcs are Good. "Box isi lebih" holds a box with too many pcs | user 2026-12-17 ("2 pcs"; "harusnya ada kolom good kemudian reject") | pure calculation, form | implemented |
| BR3 | Reject kuantitas of a lot is Jumlah diterima − Hasil hitung, and 0 for a surplus. A missing box counts too | follows BR2 and S2 BR6 | pure calculation | implemented |
| BR4 | A count with a difference needs an outcome: Cek ulang, Hold, or Release. The first entry in Reject replaces "Simpan" with three buttons: Ulangi Pengecekan, Hold, and Release. A count without a difference is a Release | user 2026-12-17 | service, form | implemented |
| BR5 | Cek ulang stores the count and moves no stock. A lot has at most 3 of them in the quantity check | user 2026-12-17 | service, form | implemented |
| BR6 | Release posts the counted quantity, as a count does today. It has a Laporan Kuantitas with the missing quantity | user 2026-12-17 | service, print | implemented |
| BR7 | Hold ends the count: it stores the count with a BA number and moves no stock, and the dialog closes. The lot stays in Gudang QC until its follow-up (BR34) | user 2026-12-17 ("kalo hold yaudah di hold"; "kalo statusnya dihold yaudah outputnya BA aja"; "ok" to the proposed flow) | service, form | implemented |
| BR8 | The quality check fills the number of units from the sampling plan. It names the number of opened boxes as the source of the sample | user 2026-12-17; S2 BR36 | form | implemented |
| BR9 | QC enters Total Reject. Good is the units to check minus Total Reject | user 2026-12-17 | form | implemented |
| BR10 | With a Total Reject above 0, lines with a quantity and a reason appear. Both are required. A line can have up to 5 photos | user 2026-12-17 | service, form | implemented |
| BR11 | The check cannot be saved while the sum of the lines differs from Total Reject. The form shows both numbers | user 2026-12-17 | service, form | implemented |
| BR12 | With a Total Reject above 0, QC chooses Cek ulang (at most 3), Hold, or Release. Without one it is a Release. A Release at or above Re, and a Hold below it, need a typed reason | user 2026-12-17 ("boleh, wajib alasan") | service, form | implemented |
| BR13 | A quality Hold ends the check and has a BA. In its follow-up QC checks again, releases the lot, with sorted defects when there are any, or rejects the whole lot. A signed BA file is optional, and the form says when there is none. The rest of an older lot that is partly GOOD or issued needs its lines, so QC releases it with them | user 2026-12-17; S2 BR47, AC66; the optional file: the answer "ok" of BR7 | service, form | implemented |
| BR14 | A quality Release moves no stock. The lot waits for the final decision. Until then no Goods Issue takes its undecided goods | follows BR16 | service | implemented |
| BR15 | Card 1 is read-only: Good = Jumlah diterima (or Hasil hitung when it is higher) − Reject kuantitas − Reject kualitas, and the two rejects | user 2026-12-17 | service, form | implemented |
| BR16 | Card 2 takes samples: one line each for QC and Prodev, and more lines on request. A line has its recipient, reason, and pcs. The recipient of the first two lines is filled in | user 2026-12-17 | service, form | implemented |
| BR17 | Total Good = Good − samples. Total Reject = Reject kuantitas + Reject kualitas + samples. The two add up to the goods of Card 1 | user 2026-12-17 | pure calculation, form | implemented |
| BR18 | The samples are at most Good. The server computes every total; the request holds only the samples | BR17, S10 | service | implemented |
| BR19 | The save posts GOOD and REJECT, the samples, and one `Penyerahan` of Total Good to the destination, all or nothing | user 2026-12-17 ("langsung otomatis") | service | implemented |
| BR20 | A sample is never a REJECT of the supplier: it makes no "Tindak Lanjut REJECT" | S2 BR55 | service | implemented |
| BR21 | The entries of the three forms stay after a close, a reload, and a lost session, on the same device and account. A save or "Mulai dari awal" removes them | user 2026-12-17 | form | implemented |
| BR22 | Terima Fisik records the boxes of the Packing List per item: lines of Jumlah box and Isi per box. Jumlah diterima is their total; QC does not type it. An item without boxes needs the mark "Item ini tidak datang" | user 2026-12-17 ("10 box @ 200pcs, 11 box @ 100pcs"; "berdasarkan packing list yang diterima"); the mark: agent | service, form | implemented |
| BR23 | The quantity check shows the boxes of BR22 as text and computes from them at once. "Jumlah box berbeda" opens the fields when the physical boxes differ. A lot without box lines shows the fields, and QC fills them once | user 2026-12-17 ("tampil, ada tombol koreksi"); the lot without lines: agent | form | implemented |
| BR24 | Terima Fisik needs at least one active Packing List file, stored or new. The SJ number, date, and at least one SJ file are required too, given there or stored before | user 2026-12-17 ("packing list wajib"; "nomor surat jalan di form terima fisik dijadikan wajib"; "wajibkan juga tanggal dan file sj") | service, DB trigger, form | implemented |
| BR25 | There is no SPK. The forms of the two checks replace the paper sheet. The Laporan Kuantitas, the Laporan Kualitas, the Berita Acara, and the Label QC stay. A lot without one of them has no "Dokumen" menu | user 2026-12-17 ("gaperlu spk lagi di uji kuantitas dan kualitas") | form | implemented |
| BR26 | QC chooses the destination warehouse in Keputusan Akhir. The warehouse of Tandai Tiba is filled in. Goods that move need one: an active STANDARD RM warehouse, or an FG warehouse for a Kertas Tester with an active paired FG. The lot then shows the warehouse of its `Penyerahan` | user 2026-12-17 ("di form keputusan akhir nanti ada ditransfer ke gudang mana") | service, form | implemented |
| BR27 | From the second check, Cek Kuantitas and Cek Kualitas show one tab per check: the earlier ones read-only, and the form last. A corrected check has no tab | user 2026-12-17 ("kalo cek ulang bisa muncul tab gitu cek 1, cek 2, cek 3") | form | implemented |
| BR28 | Cek Kuantitas and Cek Kualitas of a lot do not wait for each other. Each lot row shows the status and the button of both. Only "Keputusan Akhir" and "Tolak seluruh lot" wait for the count, because they move stock. Before the count, the sampling plan uses the received quantity | user 2026-12-17 ("cek kuantity dan kualitas bisa dilakukan bersamaan", "muncul per itemnya") | service, page | implemented |
| BR29 | In Terima Fisik, Isi per Box fills Jumlah Box: the full boxes of the sent quantity that no other line holds. A new line with 1 box takes the rest. QC can change both, and a typed Jumlah Box stays | user 2026-12-17 ("diisi otomatis input boxnya berdasarkan dari input pcs"; "muncul kolom input baru berdasarkan rekomendasinya"); a typed count stays: agent | form | implemented |
| BR30 | The QC screens, messages, and prints say "Issue" for rejected goods, and "ISSUE" for the stock condition REJECT. The code, the API, and the database keep `reject` and `REJECT`. In these docs, "reject" names the same goods | user 2026-12-17 ("jangan pernah menggunakan kata reject ganti dengan issue di qc") | page, shared messages | implemented |
| BR31 | Cek Kuantitas shows, in this order: the total, Jumlah box dibuka, Good, and Issue. QC can type the boxes of Good or of Issue, and the other one follows, so both together are Jumlah box dibuka. The boxes that stay closed count with their stated contents, so the Good of the lot covers all boxes | user 2026-12-17 ("1. total pcs, 2. jumlah box dibuka, 3. inputan jumlah good, 4. inputan jumlah issue"; "jumlah box ini harusnya ngikutin box dari sampel"); the link of both fields: agent | form | implemented |
| BR32 | The next check starts with the entries of the check before it, and QC can change each one. The last check is the result; checks are not added up. The weights of a KG lot and the photos start empty. "Cek lagi" after a Hold starts with the entries of that Hold | user 2026-12-17 ("iya ikuti saranmu") | form | implemented |
| BR33 | Cek Kualitas shows "Rumus pengecekan" in its own card: the lot quantity with its range and level, the units to check with the units per box, the limits, and the standard. A second card shows Diperiksa − Total Issue = Good, and QC types only Total Issue | user 2026-12-17 ("buatin kan card tersendiri untuk informasi rumus pengecekan") | form | implemented |
| BR34 | A held lot has the button "Tindak Lanjut Hold" in its step, beside "Unduh BA". It offers "Cek lagi", Release, and, for quality only, "Tolak seluruh lot". Only "Cek lagi" opens the next check. That check can end in Cek ulang, Hold, or Release. In Cek Kualitas it takes a new sample, and its result replaces the Hold; the two are not added up. A held lot is not in the list of the lots to check | user 2026-12-17 ("kalo hold yaudah di hold"; "kalo statusnya dihold yaudah outputnya BA aja"; "ok" to the proposed flow); replace, not add: agent | service, form, page | implemented |
| BR35 | A Release that follows a Hold without a new result needs a typed reason: every quality Release without a new sample, and a count Release with the counted quantity of the Hold. The follow-up of a quantity Hold sends the boxes of that Hold again | user 2026-12-17 ("kalo hold yaudah di hold"; "kalo statusnya dihold yaudah outputnya BA aja"; "ok" to the proposed flow) | service, form | implemented |
| BR36 | Every lot waits for the release decision of Kepala QC. "Release" in a check only ends that check. Only a holder of `qc:incoming:release` saves the final decision, releases a held lot without a new result, or rejects the whole lot. A lot waits from a Hold of either check, or from the Release of both, until that decision. The status is "Menunggu keputusan rilis" | user 2026-12-17 ("menunggu keputusan rilis hanya bisa diupdate oleh kepala qc atau orang yang memiliki hak aksesnya"; "semua harusnya menunggu kepala qc") | route, service, form | implemented |
| BR37 | A `Penyerahan` waits for its warehouse: "Menunggu diterima gudang". Until the receipt the goods stay GOOD in Gudang QC and are reserved. A Goods Issue or a second `Penyerahan` cannot take them | user 2026-12-17 ("iya 1 kerjakan dulu") | service, page | implemented |
| BR38 | The warehouse types what arrived of each lot, from 0 to the sent quantity, and presses "Terima". Only then the received quantity moves. A difference needs a reason, and it is free GOOD in Gudang QC again. When nothing arrived, the document is "Ditolak gudang" and no stock moves | user 2026-12-17 | service, form | implemented |
| BR39 | Only a holder of `qc:penyerahan:receive` with access to the destination warehouse receives. The person who sent the goods or released one of the lots cannot, also with a system account | user 2026-12-17; warehouse transfer, the checker of a receipt | route, service | implemented |
| BR40 | "Batalkan Penyerahan" also works before the receipt. It then only frees the goods. After the receipt it takes back the received quantity | user 2026-12-17; S3 BR19 | service | implemented |

Example for BR38: QC sends 997 and 970 arrive. The warehouse gets 970, and 27 wait in "Siap Diserahkan" again.

Example for BR17: 1.000 received, reject 10 and 5, samples 15. Good is 985. Total Good is 970 and Total Reject is 30. Together they are 1.000.
`Good − Total Reject` would subtract the 15 rejected units twice, because Good is already without them.

## Rules that this change replaces

| Rule | Change |
|---|---|
| S2 BR2, BR10 | "Jumlah box dibuka" is computed, not typed. Fewer boxes than the minimum are refused, and the reason field goes away (BR1) |
| S2 BR39 | A Hold is no longer forced at or above Re (BR12) |
| S2 BR53 | A Hold ends without a signed BA file. The file is optional, and "Cek lagi" is a new way on (BR13, BR34) |
| S2 BR45 | The photo is optional (BR10) |
| S2 BR54, BR55 | The samples move from the quality check to the final decision (BR16) |
| S3 BR7, BR8 | The SPK goes away (BR25) |
| S3 BR17, BR19 | The stock moves at the receipt, not at the save. A reversal also works before the receipt (BR37–BR40) |
| S3 BR13, BR15 | A lot of the new flow goes out with its final decision. The `Penyerahan` screen keeps the history, the reversal, and lots without a destination |
| arrival-document BR3, BR4 | Terima Fisik needs the Packing List file and the Surat Jalan (BR24) |
| S2 ui.md D5 | "Buang perubahan?" goes away, because the entries stay (BR21) |

## Acceptance criteria

The lot is BOX PARFUM, 1.000 Pcs received, 40 boxes of 25, n unit 80, Ac 7, Re 8, destination Gudang RM.

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1 | Given 40 boxes, then Jumlah box dibuka is 8 and the form shows "√40 + 1 = 8 box" as text, without a field | Cek Kuantitas | shared test, FE UI test |
| AC2 | BR2, BR3 | Given 1 box with Reject 2, then its Good is 23, Hasil hitung is 998, and Reject kuantitas is 2 | Cek Kuantitas | shared test, FE UI test |
| AC3 | BR4 | Given the count of AC2 without an outcome, then the save is refused. A count of 1.000 needs none | Cek Kuantitas | API test, FE UI test |
| AC4 | BR5 | Given AC2 with Cek ulang, then Gudang QC still holds HOLD 1.000 and the lot can be counted. A fourth Cek ulang is refused | Cek Kuantitas | API test |
| AC5 | BR6 | Given AC2 with Release, then HOLD is 998, PO Open rises by 2, and the Laporan Kuantitas shows 2 missing | Incoming | API test, FE UI test |
| AC6 | BR7 | Given AC2 with Hold, then HOLD is 1.000 and the lot has a BA number. A Release of the same 998 without a reason is refused. With a reason and no BA file it is saved | Incoming | API test |
| AC7 | BR8, BR9 | Given the lot of AC5, then the form shows 80 units from 8 boxes. Total Reject 3 gives Good 77 | Cek Kualitas | FE UI test |
| AC8 | BR10 | Given Total Reject 3 and a line without a reason, then the save is refused at that field. A line without a photo is accepted | Cek Kualitas | API test, FE UI test |
| AC9 | BR11 | Given Total Reject 3 and lines of 1 and 1, then the save is refused with "Jumlah baris 2 dari 3". Lines of 2 and 1 are accepted | Cek Kualitas | API test, FE UI test |
| AC10 | BR12 | Given 3 rejects with Cek ulang, then no stock moves and the lot can be checked again. A fourth Cek ulang is refused | Cek Kualitas | API test |
| AC11 | BR12 | Given 9 rejects and Release without a reason, then it is refused. With a reason it is saved, and the Laporan Kualitas shows the reason | Cek Kualitas | API test, FE UI test |
| AC12 | BR13 | Given a Hold with 9 rejects and no BA file, then a Release with a reason and 91 sorted defects give Reject kualitas 100 | Cek Kualitas | API test |
| AC13 | BR13 | Given that Hold, when QC rejects the whole lot, then REJECT is 998 and nothing goes to Gudang RM | Cek Kualitas | API test |
| AC14 | BR14 | Given a Release with 3 rejects, then Gudang QC holds HOLD 998 and the lot shows "Menunggu keputusan akhir" | Incoming | API test |
| AC15 | BR15 | Given AC14, then Card 1 shows Good 995, Reject kuantitas 2, and Reject kualitas 3, without an input | Keputusan Akhir | FE UI test |
| AC16 | BR16, BR17 | Given samples QC 5, Prodev 10, and one more line of 2, then Total Good is 978 and Total Reject is 22 | Keputusan Akhir | shared test, FE UI test |
| AC17 | BR18 | Given samples of 996, then the save is refused with "Paling banyak 995 Pcs" | Keputusan Akhir | API test, FE UI test |
| AC18 | BR19 | Given AC16 is saved, then Gudang QC holds REJECT 3 and GOOD 978 that waits for Gudang RM, and one `Penyerahan` of 978 and three Goods Issues exist | Keputusan Akhir | API test |
| AC19 | BR19 | Given a destination that is archived, when QC saves AC16, then it is refused and no stock moves | Keputusan Akhir | API test |
| AC20 | BR19 | Given samples of 995, then the save makes no `Penyerahan` | Keputusan Akhir | API test |
| AC21 | BR20 | Given AC18, then "Tindak Lanjut REJECT" of the PO shows 3, not 22 | PO detail | API test |
| AC22 | BR21 | Given a half-filled form, when QC closes it or reloads the page, then the entries and photos are there when it opens again | all three | FE UI test |
| AC23 | BR21 | Given a saved form, or "Mulai dari awal", then the next open is empty. Another account on the device does not see the entries | all three | FE UI test |
| AC24 | BR19 | Given a surplus of 10 (1.010 counted) and 3 rejects, then Good is 1.007 | Keputusan Akhir | shared test, API test |
| AC25 | BR13 | Given an older lot with GOOD 600 and a held rest of 400, when QC rejects the rest without lines, then it is refused. With Release and 400 sorted defects, the final decision gives REJECT 400 | Cek Kualitas | API test, FE UI test |
| AC26 | BR22 | Given 10 boxes of 200 and 11 boxes of 100 on the Packing List, then Jumlah diterima is 3.100 and the lot keeps both lines. A request with another total is refused | Terima Fisik | shared test, API test, FE UI test |
| AC27 | BR22 | Given a second item without boxes, then the save is refused at that item. With "Item ini tidak datang" it is saved without that item | Terima Fisik | FE UI test |
| AC28 | BR23, BR1 | Given the lot of AC26, then Cek Kuantitas shows both lines as text and Jumlah box dibuka 6, from √21 + 1. QC can save without typing | Cek Kuantitas | FE UI test |
| AC29 | BR23, BR3 | Given the lot of AC26, when QC presses "Jumlah box berbeda" and enters 9 boxes of 200, then Good is 2.900 and Reject is 200. The form still shows 10 boxes of the Packing List | Cek Kuantitas | FE UI test |
| AC30 | BR1 | Given the lot of AC26 with 8 boxes in "Reject", then Jumlah box dibuka is 8, and the count stores 8 with a minimum of 6. Without those boxes it is 6 again | Cek Kuantitas | shared test, API test, FE UI test |
| AC31 | BR23 | Given a lot without box lines, when QC opens Cek Kuantitas, then the fields show and are empty. Jumlah box dibuka appears after the boxes are filled | Cek Kuantitas | FE UI test |
| AC32 | BR24 | Given an arrival with a Packing List file and no Surat Jalan, then the receive is refused and names the SJ number, date, and file. With the three, the lot is HOLD in Gudang QC | Terima Fisik | API test, FE UI test |
| AC33 | BR24 | Given an arrival with only a Surat Jalan file, then the receive is refused with "File Packing List wajib dilampirkan". With a new Packing List file it is saved | Terima Fisik | API test, FE UI test |
| AC34 | BR25 | Given a received lot before its count, then Cek Kuantitas and Cek Kualitas show no "Unduh SPK", and the lot has no "Dokumen" menu. After a released count the menu has the Laporan Kuantitas | Incoming | FE UI test |
| AC35 | BR26 | Given AC16 with another RM warehouse chosen, then that warehouse gets 978 and the lot shows it. Without a stored or chosen warehouse the form asks for one | Keputusan Akhir | API test, FE UI test |
| AC36 | BR1 | Given a received lot of 100 boxes of 300, then the lot table shows "100 box @ 300" and "11 dari 100 box" before the count. After the count it shows the number of the count | Incoming | FE UI test |
| AC37 | BR27 | Given a lot with one held check, then the tabs are "Cek 1 · Hold" and "Tindak Lanjut". After "Cek lagi" the last tab is "Cek 2 · Sekarang". "Cek 1" shows its Good, Reject, time, user, and BA without a save button. The entries of "Cek 2" stay | Cek Kuantitas, Cek Kualitas | FE UI test |
| AC38 | BR28 | Given a received lot without a check, then its row shows "Cek Kuantitas" and "Cek Kualitas". A quality Release before the count is stored and moves no stock. "Keputusan Akhir" shows only after both are released; a request for it before the count is refused | Incoming detail | FE UI test, API test |
| AC39 | BR29 | Given 5.952 Pcs sent, when QC types Isi per Box 200, then Jumlah Box is 29 and a new line shows 1 box of 152. With Jumlah Box typed as 10, it stays 10 and the line of the rest goes | Terima Fisik | FE logic test, FE UI test |
| AC40 | BR31 | Given 12 boxes of 1.000, then 5 are opened and Good shows 5. When QC types 4 in Good, then Issue has 1 box and waits for its pcs. With Issue 2 the lot has Good 11.998. With 6 in Good, the save is refused: "Paling banyak 5 box dibuka" | Cek Kuantitas | FE logic test, FE UI test |
| AC41 | BR32 | Given Cek 1 with 1 box that misses 2 and Cek ulang, then Cek 2 opens with 1 box and 2. When QC changes it to 1 box and 5, then the lot has Issue 5, not 7 | Cek Kuantitas, Cek Kualitas | FE logic test, FE UI test |
| AC42 | BR33 | Given a lot of 1.000 with 8 opened boxes, then the card shows 80 to check, 10 per box, accepted at 0–7, and held from 8. With Total Issue 3 the second card shows 80 − 3 = 77 | Cek Kualitas | FE UI test |
| AC43 | BR7, BR13, BR35 | Given AC2 or 9 rejects of 80, when QC presses Hold, then the dialog closes and the row shows "Hold", "Unduh BA", and "Tindak Lanjut Hold". A Release there without a reason is refused; with one it is saved without a BA file | Cek Kuantitas, Cek Kualitas | API test, FE UI test |
| AC44 | BR34 | Given a quality Hold with 9 rejects, when QC starts "Cek lagi" and releases with 2, then the final decision has Reject kualitas 2, not 11. A quantity Hold takes a new Cek ulang, Hold, or Release in "Cek 2" | Cek Kuantitas, Cek Kualitas | API test, FE UI test |
| AC45 | BR36 | Given a held lot, or a lot that both checks released, then Penyerahan shows it with "Menunggu keputusan rilis". Kepala QC presses "Putuskan" and gets the dialog of that step. QC staff without the key has no "Putuskan" and no "Keputusan Akhir", and can start "Cek lagi" | Penyerahan, Incoming | API test, FE UI test |
| AC46 | BR37, BR38 | Given 978 sent to Gudang RM, then Gudang RM holds 0 and the document waits. When the warehouse presses "Terima" with 978, then Gudang RM holds 978, Gudang QC holds GOOD 0, and the document names the receiver | Penyerahan | API test, FE UI test |
| AC47 | BR38 | Given 997 sent, when the warehouse types 970 without a reason, then it is refused. With a reason Gudang RM gets 970, and "Siap Diserahkan" shows the lot with 27 | Penyerahan | API test, FE UI test |
| AC48 | BR38 | Given 10 sent, when the warehouse types 0 with a reason, then the document is "Ditolak gudang", no stock moves, and QC can send 10 again | Penyerahan | API test, FE UI test |
| AC49 | BR40 | Given a document that waits, when Kepala QC reverses it, then it is "Dibatalkan", the goods are free, and the warehouse cannot receive it | Penyerahan | API test, FE UI test |
| AC50 | BR37 | Given a document that waits, when QC corrects the decision of its lot, then it is refused with the number of the document | Incoming | API test |

QA scope: report needed: black box AC1–AC50, white box BR1–BR40.

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Own totals | The final decision sends `good_qty` or `reject_qty` | 422; the server computes them | S10, BR18 | API test | implemented |
| AB2 | Double submit | The same final decision twice, or in parallel | One decision, one `Penyerahan`, one stock posting | S11 | API test | implemented |
| AB3 | Skipped step | A final decision without a quality Release or before the count, or "Tolak seluruh lot" before the count | Refused | BR14, BR28 | API test | implemented |
| AB4 | Cross-scope | An account without the PO category key saves a check or a final decision | 403 | S05 | API test | implemented |
| AB5 | Fourth check in parallel | Two Cek ulang at the limit run at the same time | One is saved, one is refused | D12–D14 | API test | implemented |
| AB6 | Wrong warehouse | The final decision names an unknown, archived, or QC warehouse, or an FG warehouse without a paired FG | 422; no stock moves | BR26 | API test | implemented |
| AB7 | Mismatched lines | A direct request sends lines that differ from its Total Reject | 422 | BR11 | API test | implemented |
| AB8 | Goods leave before the decision | A Goods Issue takes the undecided goods of an older lot after its quality Release | Refused; no stock moves | BR14 | API test | implemented |
| AB9 | Boxes that do not add up | A direct request sends boxes with another total than `received_qty`, or replays its key with other boxes | 422; 409 `IDEMPOTENCY_CONFLICT` | S10, S11, BR22 | API test | implemented |
| AB10 | Own number of opened boxes | A direct request opens 5 or 7 of 21 boxes, also with a typed reason | 422; no count | BR1 | API test | implemented |
| AB11 | Replay with another file | The key of a saved receive comes again with a file of another type | 409 `IDEMPOTENCY_CONFLICT` | S11, BR24 | API test | implemented |
| AB12 | Release without Kepala QC | An account with `qc:incoming:decide` and `count` only sends a final decision, a Release of a held lot, or "Tolak seluruh lot" | 403; nothing is stored | S01, BR36 | API test | implemented |
| AB13 | Own goods | The person who released the lot or sent the document receives it | 409 `QC_RECEIVER_INVALID`; no stock moves | S14, BR39 | API test | implemented |
| AB14 | Another warehouse | Staff of another warehouse open, list, or receive the document | 403 on the detail, not listed, 404 on the receipt | S05, BR39 | API test | implemented |
| AB15 | Double receipt | Two receipts, or a receipt and a reversal, at the same time; the same request twice | One posting; the other is refused or replays | S11, D14 | API test | implemented |

## SOP decisions

| Topic | Decision | Rule |
|---|---|---|
| Outcomes | New values on the count and on the decision result, not new tables. The history, the BA, and the correction then work as they do | A08 |
| Final decision | Its own endpoint. The decision endpoint keeps the checks and the rejection of a whole lot | S10 |
| Transfer | The posting of `Penyerahan` moves to `qc/internal/`, and both services call it | A04 |
| Waiting goods | `allocated_good_qty` of the lot reserves them, and no new stock place. So every balance and the forecast column "Di QC" stay correct | D13 |
| Limit of 3 | Counted under the lot lock, from the stored checks that are not corrected | D14 |
| Entries that stay | IndexedDB in the browser, per account, lot, and form. It can hold photos; `localStorage` cannot. No token or key goes in it | FS02 |
| Boxes of the Packing List | Their own table and an optional request field. An old client and a replay of an old request keep working | S11 |
| Undo | Reverse the `Penyerahan`, received or not, and the samples, then correct the final decision, as today | S3 BR20 |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | user 2026-12-17 |
| C2 | Actors, permissions, scope | Clear | S2 and S3 keys |
| C3 | Scope and non-goals | Clear | user 2026-12-17 |
| C4 | Rules and examples | Clear | BR1–BR40, AC1–AC50 |
| C5 | Data, lifecycle, delete strategy | Clear | nothing is deleted; a correction reverses |
| C6 | States and transitions | Clear | [flow.md](flow.md) |
| C7 | UX flow and list mode | Clear | dialogs (S2 D1); no new list |
| C8 | Edge, failure, and abuse cases | Clear | AB1–AB15 |
| C9 | Integrations and background work | N/A | none |
| C10 | Non-functional, privacy, compliance | Clear | entries stay on the device only (BR21) |
| C11 | Impact on modules and the contract | Clear | Codebase findings |
| C12 | Terminology | Clear | S2 and S3 terms |
| C13 | Completion signal | Clear | AC1–AC50 |

## Clarifications

### Session 2026-12-17

- Q: What is the base? → A: PR #978, `feature/qc-lot-inspection` (user)
- Q: A box of 25 holds 23. What is the reject? → A: 2 pcs (user)
- Q: How do the goods move after the final decision? → A: automatically, in the same save (user)
- Q: Is Release possible at or above Re? → A: yes, with a typed reason. It replaces DEC28 of 2026-12-16 (user)
- Q: Is a photo required per defect line? → A: no. It replaces DEC14 and DEC16 of 2026-12-16 (user)
- Q: Total Good = good − total reject? → A: BR17. The literal formula subtracts the rejects twice (agent, told to the user)
- The user asked to work without approval stops: "ayo kerjakan gausah minta approval apapun tapi kalo ga jelas tanyakan".
- Q: What is the first step? → A: Terima Fisik, filled from the Surat Jalan with Jumlah box and pcs per box, for example 10 box @ 200 and
  11 box @ 100. The quantity check then computes the boxes to open from them, per item (user, after the first trial)
- Q: From which document come the boxes? → A: from the Packing List that arrives, not from the Surat Jalan (user, correction)
- Q: The boxes of Terima Fisik are known. What happens when the physical boxes differ? → A: they show as text, with a button to correct
  them (user, after the second trial)
- Q: Can QC change "Jumlah box dibuka"? → A: no. It follows the formula and rises by itself with "Box tidak sesuai" (user)
- Q: Which document does Terima Fisik need? → A: the Packing List. The Surat Jalan is optional (user). Later the same day: the SJ number, date, and file are required (user)
- Q: Is the SPK still needed? → A: no, because QC does both checks in the form. It replaces S3 BR7 (user)
- Q: Must the signed BA be uploaded before a held lot goes on? → A: no. Hold ends the check with its BA as the output, and the follow-up is its own step. It replaces DEC29 of 2026-12-16 (user)
- Q: Do only held lots wait for Kepala QC, or every lot? → A: first "hanya untuk lot hold", then "semua harusnya menunggu kepala qc" (user). The last answer applies (BR36)
- Q: May the goods move without the warehouse? → A: no. The warehouse accepts them first, with the quantity that arrived (user)
- ASSUMPTION: the warehouse gets no notification yet. It opens the tab "Menunggu Diterima" (agent, told to the user).
- ASSUMPTION: a lot without box lines needs its boxes typed once in Cek Kuantitas (agent, told to the user).
- ASSUMPTION: an item with two supplier batches has two lots, and each lot has its own number of boxes to open (agent).
- ASSUMPTION: an item without boxes is not skipped silently; it needs "Item ini tidak datang" (agent, told to the user).

## Ready

Ready: 2026-12-17, Kujangga (SA). The user waived the Ready stop and the start bundle in the message above.

## Open questions

None.
