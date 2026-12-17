# Gudang QC, Penyerahan, and QC documents (S3)

Status: implemented (branch `feature/qc-lot-inspection`)
Owner modules: backend `apps/api/src/modules/application/qc/`, `apps/api/src/modules/application/forecast/`; contract `packages/shared/src/qc/`, `packages/shared/src/rbac/permissions.ts`; frontend `apps/web/src/features/qc/`
Base path: `/api/app/qc`
Plans: [quality and release](../../../plans/2026-12-16-qc-lot-quality-release.md)

## Purpose

Received goods wait in Gudang QC until QC has checked them. QC then hands the accepted quantity over to the RM or FG
warehouse. Each step has its document: BA HOLD, Laporan Kualitas, and Label QC.

The count, the decision, HOLD, the BA HOLD, and the samples belong to [lot-inspection](../lot-inspection/README.md) (S2).

## Problem and impact

- Problem: goods count as usable RM stock at `Terima Fisik`, before QC has checked them. QC writes its work order, report, and
  labels outside the system.
- Who: QC staff, the RM and FG warehouse staff, and the planner who reads the RM stock.
- Outcome: only checked goods reach the RM or FG warehouse, with the net quantity. QC prints its documents from the lot.
- Success signal: AC1–AC29 pass. No stock of a new incoming reaches RM or FG without a `Penyerahan`.
- Non-goals: an exit for REJECT goods (return to the supplier, disposal), a label printer
  connection, and the items of `staging` (PO and QC on items).
- Affected data: stock of `QC_INCOMING` warehouses, the lots, the dormant handover tables, the forecast column "Di QC".

## Terms

UI words stay Indonesian. The terms of [lot-inspection](../lot-inspection/README.md#terms) apply.

| Term | Meaning |
|---|---|
| Gudang QC | The warehouse with the stock role `QC_INCOMING` |
| Gudang Reject QC | The REJECT stock inside Gudang QC (A1) |
| RELEASE | Status of a lot with GOOD from a decision and without an open HOLD |
| Penyerahan | The document that moves GOOD from Gudang QC to one RM or FG warehouse |
| Dapat diserahkan | The net quantity of a lot that a `Penyerahan` can still take (BR12) |
| SPK | Surat Perintah Kerja: the former work sheet of one lot. Removed on 2026-12-17 (final-decision BR25) |
| Laporan Kualitas | The quality report of one lot with the status RELEASE |
| Label QC | The sticker on one box: date, status, and item name |

## Codebase findings

Base branch: `main` (S2 DEC19, DEC27).

- Exists: each new incoming is `DIRECT` (`apps/api/src/modules/application/qc/incoming/internal/incoming-arrival.shared.ts:359`).
  `Terima Fisik` posts GOOD at the destination at once (`apps/api/src/modules/application/qc/incoming/incoming.service.ts:1085-1099`).
- Reuse: the older path is still in the code. It posts HOLD at the QC warehouse (`incoming.service.ts:1088`), and the decision moves
  HOLD to GOOD or REJECT there (`incoming.service.ts:1895-1901`).
- Reuse: the forecast shows HOLD and GOOD of a QC warehouse as "Di QC", without REJECT
  (`apps/api/src/modules/application/forecast/internal/forecast.stock.shared.ts:99-116`).
- Exists: the QC warehouse of an arrival is the first active one by name (`incoming-arrival.shared.ts:122-134`). The development database
  has one, "QC", active, for RM and FG (read 2026-12-16). It has no incoming, so it shows nothing about old lots.
- Gap: "Di QC" reads the stock rows of the exact month only (`forecast.stock.shared.ts:111`). The ledger writes a row for a month only at a
  posting in it (`apps/api/src/lib/stock-ledger.ts:264`). A lot that waits in Gudang QC over a month end would leave "Di QC" (BR21).
- Gap: no handover exists. `cd81bc46d` removed it on 2026-12-14
  ([plan](../../../plans/2026-12-14-remove-qc-handover.md)). The tables `qc_handovers` and `qc_handover_items` and the lot columns
  `handed_over_qty` and `allocated_good_qty` are still there (`apps/api/prisma/schema.prisma:3363-3366`, `:3702`, `:3753`).
- Gap: that removal says old GOOD in a QC warehouse has no exit (its weak point 1). The count on production is not known.
- Reuse: the pairing of a Kertas Tester with its FG (`apps/api/src/modules/application/qc/internal/fg-pair.shared.ts:7`).
- Reuse: a lot balance check already includes the handed over quantity
  (`apps/api/prisma/migrations/20261019090000_qc_incoming/migration.sql:883`).
- Exists: documents print in a browser window, from which the user saves a PDF
  (`apps/web/src/lib/utils/print-report.ts:323`, `apps/web/src/lib/utils/print-host.ts:69`). Not found: a PDF or barcode library, an SPK, a
  quality report, or a label.
- `origin/staging` has Gudang QC and `Penyerahan` on items (`docs/modules/purchase/po-qc-items/README.md` there, BR14, BR35–BR47). It
  uses the tables `qc_penyerahan` and `qc_penyerahan_lines` and the keys `qc:penyerahan:read`, `:submit`, `:reverse`. A table with
  the same name on `main` would collide at the back-merge.

Practice:

- SAP posts goods that need an inspection to inspection stock. The usage decision moves them to unrestricted or blocked stock, and
  it can take out the sample ([SAP, usage decision](https://help.sap.com/saphelp_470/helpdata/en/c6/f842ad4afa11d182b90000e829fbfe/content.htm)) `[Likely]`.
- Hold means "not decided yet", and reject means "failed and kept apart"
  ([iFactory](https://ifactoryapp.com/tools/incoming-inspection-iqc/accept-hold-reject-lot), a vendor page) `[Guessing]`.
- No rule of BPOM for the contents of a QC label was found.

Weak points (told to the user):

- W1: this reverses two earlier answers: goods go straight to RM (2026-12-10), and `Penyerahan RM` is no longer used (2026-12-14).
  Goods that can be used on the day they arrive will wait for QC and the `Penyerahan`.
- W2: REJECT goods have no way out of Gudang QC on `main`. Only `staging` has the disposal.
- W3: `main` and `staging` get two versions of Gudang QC and `Penyerahan`. The back-merge must drop one.
- W4: if the quality slice of S2 goes live before this feature, a lot on HOLD is already usable RM stock.

Decision: this feature goes live together with the quality slice of S2 (W4, user 2026-12-16).

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| QC staff, QC reader | Print the Laporan Kualitas and the Label QC | `qc:incoming:read` and the PO category `read` key | PO categories of the role | implemented |
| QC staff, warehouse staff | See the `Penyerahan` list and its history, and print a `Penyerahan` | `qc:penyerahan:read` and the PO category `read` key | PO categories of the role | implemented (new key) |
| QC staff | Hand over | `qc:penyerahan:submit` and the PO category `read` key | PO categories of the role | implemented (new key) |
| Warehouse staff | Receive a `Penyerahan` | `qc:penyerahan:receive` and access to the destination warehouse (final-decision BR39) | their warehouses | implemented (new key) |
| Kepala QC | Reverse a `Penyerahan` | `qc:penyerahan:reverse` and the PO category `read` key | PO categories of the role | implemented (new key) |
| QC staff | Upload the BA from the `Penyerahan` list | as S2 BR52 | as S2 | implemented |

## Scope

In scope: the items of `Business rules`.
Out of scope: `Problem and impact` → Non-goals.

## Business rules

### Stock in Gudang QC

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | `Terima Fisik` of a new incoming posts the received quantity as HOLD stock in Gudang QC. Nothing posts in the RM or FG warehouse | user 2026-12-16 ("barang masuk ke gudang qc dulu lalu disalurkan"); replaces arrival-document BR15 | service | implemented |
| BR2 | The PO Open quantity still falls at `Terima Fisik`. The count changes the stock in Gudang QC and the Open quantity by its difference | arrival-document BR16, BR17, with Gudang QC in place of the destination | service | implemented |
| BR3 | A decision moves stock inside Gudang QC: GOOD becomes RELEASE stock, and REJECT goes to Gudang Reject QC at once. REJECT never goes to RM or FG | user 2026-12-16 ("reject masuk gudang reject QC"); replaces arrival-document BR18 | service | implemented |
| BR4 | Stock in Gudang QC is not usable RM or FG stock. The forecast shows HOLD and GOOD there as "Di QC" and subtracts them from the recommendation | handover-to-fg BR9–BR12; replaces arrival-document BR21 | forecast read | implemented |
| BR5 | At the release, each received lot without an active decision moves: its quantity leaves the RM or FG warehouse and becomes HOLD in Gudang QC. A lot with an active decision finishes the direct flow. An incoming that is not received yet uses BR1–BR4 | user 2026-12-16 ("hanya jika sudah dicek, jika belum ikut alur baru"; A2) | service | implemented |
| BR6 | A lot has the status HOLD (S2 BR39, BR49), RELEASE (GOOD above 0 and no open HOLD), or REJECT (the whole lot is rejected). Another lot has no status yet | user 2026-12-16 | service, page | implemented |
| BR21 | "Di QC" counts a lot in every month in which it is in Gudang QC, also in a month without a posting | follows BR4; the gap in Codebase findings | forecast read | implemented |
| BR22 | A lot of BR5 does not move when its warehouse holds less than its quantity, or when its Kertas Tester has another paired FG than at the receipt. It finishes the direct flow, also when the stock comes back later. The release gives a list of these lots | user 2026-12-16 ("tetap alur lama"); changed pair: user 2026-12-16 ("setuju") | release step | implemented |

### Documents

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR7 | After `Terima Fisik`, QC can download one SPK per lot, from the lot and from the count and decision dialogs. It shows the PO, supplier, SJ, item, lot, supplier batch, quantity, n unit, and Ac / Re, with empty columns for the box count and the defects | user 2026-12-16 ("SPK nah ini nanti bisa diunduh", "per item"); contents: user 2026-12-16 (A3) | print | removed on 2026-12-17 (final-decision BR25) |
| BR8 | Before the count, the SPK uses Jumlah diterima. After the count, it uses the counted quantity | follows S2 BR6 | print | removed on 2026-12-17 (final-decision BR25) |
| BR9 | A lot with the status RELEASE has a Laporan Kualitas. It shows the lot data, the count, the sample, each baris cacat, GOOD, REJECT, the samples, and the BA number of an earlier HOLD. Since 2026-12-17 a lot on HOLD has it too, with the status HOLD and without GOOD and REJECT | user 2026-12-17 ("laporan hasil ujinya mana"); user 2026-12-16 ("unduh laporan kualitas"); signatures: user 2026-12-16 (A4) | print | implemented |
| BR10 | A lot with the status RELEASE has Label QC, one per box. A label is 2,5 × 2,5 cm and one print page, for a label printer. It shows the date of the decision, "RELEASE", the item name, and the lot code | user 2026-12-16 ("tanggal, status, nama item", "satu per box"); size, printer, lot code, and date: user 2026-12-16 (A5) | print | implemented |
| BR11 | The number of labels starts with Jumlah box fisik of the last count, or with 1 when the count has no boxes. QC can change it before the print | user 2026-12-16 | form | implemented |

"Unduh" opens the print window, as every ERP document does. The user saves it as a PDF there.

### Penyerahan

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR12 | Dapat diserahkan = GOOD of the decisions − Goods Issues and samples − open loans − earlier `Penyerahan`, also one that waits for its warehouse. A returned loan is GOOD again | user 2026-12-16 ("hasil total yang sudah dikurangi dll"); loan: user 2026-12-16 (A6), as a direct lot today | service | implemented |
| BR13 | A lot of the final decision goes out by itself since 2026-12-17 (final-decision BR19). The `Penyerahan` list shows every lot that waits for the release decision ("Menunggu keputusan rilis", final-decision BR36), and every RELEASE lot with Dapat diserahkan above 0. It shows the status and the quantities, and it filters by status | user 2026-12-16 ("daftar penyerahan hold dan release") | service, page | implemented |
| BR14 | A HOLD lot cannot be handed over. Its row offers the BA HOLD to download and to upload (S2 BR51, BR52), and Kepala QC gets "Putuskan", which opens the open step of the lot in its Incoming. Every row has "Laporan" with the Laporan Kualitas and the Laporan Kuantitas | user 2026-12-16 ("kalo hold ada upload berita acara") | service, page | implemented |
| BR15 | The final decision makes its own `Penyerahan` since 2026-12-17 (final-decision BR19). A `Penyerahan` goes to one warehouse and takes one or more RELEASE lots. Each quantity is above 0 and at most Dapat diserahkan. A part of a lot is allowed | user 2026-12-16 ("hanya bisa menyerahkan ke dua gudang") | service, form | implemented |
| BR16 | The warehouse is the destination of the lot from its shipment: an RM warehouse, or an FG warehouse for a Kertas Tester with a paired FG | arrival-document BR12–BR14; user 2026-12-16 (A7) | service | implemented |
| BR17 | Since 2026-12-17 the stock moves when the warehouse receives the goods (final-decision BR37–BR39). For an FG warehouse, the RM leaves Gudang QC, and the same whole number of the paired FG arrives | user 2026-12-16 (A8; `staging` BR40); handover-to-fg BR5–BR7 | service | implemented |
| BR18 | Each `Penyerahan` has a number and a print with the signature boxes QC and Penerima. The history lists every document | user 2026-12-16 (A8) | service, print | implemented |
| BR19 | Kepala QC can reverse a `Penyerahan` once, with a reason, before or after its receipt (final-decision BR40). After the receipt it is refused when the warehouse no longer holds the quantity | handover-to-fg BR8; user 2026-12-16 (A9) | service | implemented |
| BR20 | While a lot has a `Penyerahan` that is not reversed, its count and its decisions cannot be corrected | `staging` BR45; user 2026-12-16 (A9) | service | implemented |

## Acceptance criteria

The lot of S2 AC42 is BOX PARFUM, 1.000 Pcs, n unit 80, Ac 7, Re 8.

| ID | Rule | Criterion | Screen | Verified by |
|---|---|---|---|---|
| AC1 | BR1 | Given a shipment of 1.000 to an RM warehouse, when the warehouse saves `Terima Fisik`, then Gudang QC holds HOLD 1.000, and the RM warehouse holds 0 | Incoming | API test |
| AC2 | BR2 | Given a PO of 1.000 that is received in full, then Open is 0. When QC counts 990, then Gudang QC holds HOLD 990, and Open is 10 | Incoming | API test |
| AC3 | BR3 | Given the lot of S2 AC42, when QC saves GOOD 997 and REJECT 3, then Gudang QC holds GOOD 997, REJECT 3, and HOLD 0. The RM warehouse holds 0 | Incoming | API test |
| AC4 | BR4 | Given a need of 2.000 without other stock and Open 0, and the lot of AC3, then "Di QC" is 997 and the recommendation is 1.003. After a `Penyerahan` of 997, "Di QC" is 0, the stock is 997, and the recommendation is still 1.003 | RM Recommendation | API test |
| AC5 | BR5 | Given a lot of 500 that got the decision GOOD 490 and REJECT 10 before the release, then the release moves nothing. The RM warehouse still holds GOOD 490, and the lot is not on the `Penyerahan` list | Incoming, Penyerahan | API test |
| AC6 | BR6 | Given the HOLD of S2 AC45 with its BA, when QC sorts GOOD 900 and REJECT 100, then the status is RELEASE. When QC rejects 1.000 instead, then it is REJECT, and the lot is not on the `Penyerahan` list | Incoming | API test |
| AC7 | BR7 | Given an incoming with two items, when QC downloads the SPK of BOX PARFUM, then it shows that lot only, with 1.000, n unit 80, and Ac 7 / Re 8 | Incoming | FE UI test + QA black box; removed (final-decision BR25) |
| AC8 | BR8 | Given Jumlah diterima 1.000 and a count of 990, then the SPK shows 1.000 before the count and 990 after it | Incoming | FE UI test; removed (final-decision BR25) |
| AC9 | BR9 | Given the lot of AC3, then the Laporan Kualitas shows 3 of 80, GOOD 997, REJECT 3, and each baris cacat. A HOLD lot has one with the status HOLD, 9 of 80, and no Total Good | Incoming, Penyerahan | FE UI test + QA black box |
| AC10 | BR10, BR11 | Given the lot of AC3 with 40 boxes, when QC opens Label QC, then the number is 40. QC changes it to 39, and the print has 39 labels. The number 0 shows an error. A HOLD lot has no Label QC | Incoming | FE UI test + QA black box |
| AC11 | BR12 | Given the lot of AC3 with the samples QC 5 and Prodev 10, then Dapat diserahkan is 982. After a loan of 10 it is 972, and after its return 982 | Penyerahan | API test |
| AC12 | BR13 | Given a HOLD lot, the lot of AC11, a REJECT lot, and a lot without a decision, then the list shows the first two. The filter "Menunggu keputusan rilis" shows the first one | Penyerahan | API test + FE UI test |
| AC13 | BR14 | Given a HOLD lot, then its row has no "Serahkan", and QC can download and upload its BA there. A direct request with this lot is refused | Penyerahan | API test + FE UI test |
| AC14 | BR15 | Given the lot of AC11, when QC hands over 400, then 582 is left. A quantity of 583 is then refused, and nothing is saved | Penyerahan | API test + FE UI test |
| AC15 | BR15, BR16 | Given one lot for an RM warehouse and one for an FG warehouse, when QC selects both for one `Penyerahan`, then it is refused with a message | Penyerahan | API test + FE UI test |
| AC16 | BR17 | Given the lot of AC11, when QC hands over 982 and the warehouse receives it, then Gudang QC holds GOOD 0 and REJECT 3, and the RM warehouse holds 982 | Penyerahan | API test |
| AC17 | BR16, BR17 | Given a Kertas Tester lot with GOOD 500 and an FG destination, when QC hands over 500 and the warehouse receives it, then Gudang QC loses 500 RM, and the FG warehouse gets 500 of the paired FG. A quantity of 10,5 is refused | Penyerahan | API test |
| AC18 | BR18 | Given the document of AC16, then its print shows the number, the date, the lot, 982, the warehouse, and the boxes QC and Penerima | Penyerahan | FE UI test + QA black box |
| AC19 | BR19 | Given the document of AC16, when Kepala QC reverses it with a reason, then Gudang QC holds GOOD 982 and the RM warehouse 0. A second reversal is refused | Penyerahan | API test |
| AC20 | BR19 | Given the document of AC16 and an RM warehouse that holds 900 now, when Kepala QC reverses it, then it is refused, and no stock moves | Penyerahan | API test |
| AC21 | BR20 | Given the document of AC16, when QC corrects the count or the decision, then it is refused with the number of the document. After the reversal and the reversal of the samples 15, the decision can be corrected. After that, the count can be corrected | Incoming | API test |
| AC22 | BR3 | Given the lot of AC3, when a request hands over its REJECT 3, then it is refused | Penyerahan | API test |
| AC23 | BR5 | Given a lot of 500 that was received before the release and has no decision, when the release step runs, then the RM warehouse loses 500, Gudang QC holds HOLD 500, and the PO Open quantity does not change. A second run moves nothing | Incoming | API test |
| AC24 | BR22 | Given the lot of AC23 and an RM warehouse that holds 300, when the release step runs, then no stock moves, and the list names the lot. QC finishes it in the direct flow. A second run, with 600 in that warehouse, does not move it either | Incoming | API test |
| AC25 | BR21 | Given the lot of AC3 decided in December 2026 without a later posting, then "Di QC" in January 2027 is 997 | RM Recommendation | API test |
| AC26 | BR22 | Given a Kertas Tester lot of 100 that was received into an FG warehouse as FG A before the release, and its RM is paired with FG B now, when the release step runs, then no stock moves, and the list names the lot with this reason. When QC later counts 99, FG A falls to 99, and FG B does not change | Incoming | API test |
| AC27 | BR4 | Given a Kertas Tester with a lot of 100 for an FG warehouse in Gudang QC, and an old direct lot of 100 in an RM warehouse, then its "Di QC" is 100 | RM Recommendation | API test |
| AC28 | BR22 | Given a Kertas Tester lot of 100 that was received as FG A and counted as 99 on FG B before the release, when QC corrects the count to 100 after it, then FG B rises by 1, and FG A does not change. Given another lot of FG A, decided GOOD 100, with a loan of 10 that took FG B before the release, when the loan comes back, then FG B rises by 10, and FG A does not change | Incoming, Goods Issue | API test |
| AC29 | BR22 | Given two Kertas Tester lots of 100 in one FG warehouse, X received as FG A and Y as FG B, whose pairs were then exchanged, and one save before the release that counted both as 99, when QC corrects the count of X to 100 after the release, then it is refused, and no stock moves | Incoming | API test |

QA scope: report needed: black box AC1–AC29, white box BR1–BR22.

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Quantity above net | A direct request hands over more than Dapat diserahkan | Refused; no stock posting | S10, BR15 | API test | implemented |
| AB2 | Parallel documents | Two `Penyerahan` of 982 for one lot run at the same time | One is saved, one is refused | D12–D14 | API test | implemented |
| AB3 | Double submit | The same `Penyerahan` is sent twice | One document and one stock posting | S11 | API test | implemented |
| AB4 | Cross-scope | An account without the PO category `read` key lists, opens, prints, or hands over a lot | Not listed, or refused | S05, S09 | API test | implemented |
| AB5 | Wrong warehouse | A request names another warehouse than the destination of the lot | Refused; the server reads the destination | S10, BR16 | API test | implemented |
| AB6 | Sample and `Penyerahan` together | A Goods Issue and a `Penyerahan` of one lot run at the same time | Their sum never goes above GOOD | D12–D14, BR12 | API test | implemented |
| AB7 | Release without a check | A request hands over a lot on HOLD or without a decision | Refused | BR14, BR15 | API test | implemented |
| AB8 | Correction during a `Penyerahan` | A decision correction and a `Penyerahan` of one lot run at the same time | One is refused; the balance stays correct | D12–D14, BR20 | API test | implemented |
| AB9 | Script in a name | An item or supplier name holds HTML | The prints show it as text | FS (print escaping) | FE UI test | implemented |
| AB10 | Old reservation | A request hands over GOOD that a draft of the old handover still reserves | Refused with the free quantity; no stock posting | BR12, D13 | API test | implemented |

## SOP decisions

ARC decided these rows from the rules, the code, and the rule catalog. All are implemented.

| Topic | Decision | Rule |
|---|---|---|
| Place of the stock | One value per lot says where its stock is. The coverage rule of the incoming keeps the PO side. A lot of the old flow and a lot of the new flow can be in one incoming | BR2, BR5 |
| Tables | The dormant handover tables, not new ones and not the names of `staging` | W3 |
| Names | Module, path, menu, and keys use `penyerahan`, as on `staging`. The back-merge then shows the two versions as one conflict | W3 |
| Old permission keys | `qc:handover:*` does not come back. The three new keys start without a role | S01 |
| Documents | No endpoint and no stored file: the web app prints from the Incoming detail | BR7–BR11 |
| Delete strategy | Never deleted; one reversal | D11, S13 |
| Scope | PO category `read` key per lot: lists filter, writes answer 403 | S05 |
| Release step | A script with a read-only first run, not a migration: it must post through the ledger and can skip lots. Its result per lot is stored once | BR5, BR22 |
| Month end | "Di QC" reads the newest balance up to the month | BR21 |
| Background job | None: a document has at most 50 lots | J02 |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | user 2026-12-16 |
| C2 | Actors, permissions, scope | Clear | key names from `staging`; A9 |
| C3 | Scope and non-goals | Clear | the exit for REJECT is a non-goal (user 2026-12-16) |
| C4 | Rules and examples | Clear | BR1–BR22, AC1–AC29; A1–A9 confirmed |
| C5 | Data, lifecycle, delete strategy | Clear | a `Penyerahan` is never deleted, only reversed (BR19) |
| C6 | States and transitions | Clear | BR5, BR6, BR19, BR20, BR22 |
| C7 | UX flow and list mode | Clear | paged list, dialog form (user 2026-12-16) |
| C8 | Edge, failure, and abuse cases | Clear | AB1–AB9 |
| C9 | Integrations and background work | N/A | no job, no sheet, no integration endpoint |
| C10 | Non-functional, privacy, compliance | Clear | label 2,5 × 2,5 cm (A5); no personal data on the prints except staff names |
| C11 | Impact on modules and the contract | Clear | Codebase findings; rules replaced in BR1, BR3, BR4 |
| C12 | Terminology | Clear | Terms |
| C13 | Completion signal | Clear | AC1–AC29 |

## Clarifications

### Session 2026-12-16

- Q: Do goods go through Gudang QC, when `main` sends them straight to RM? → A: yes, Gudang QC first, then distributed (user) → BR1
- Q: Where does REJECT go, and what can be handed over? → A: to Gudang Reject QC; only the net quantity goes to RM and FG (user) → BR3, BR12, BR15
- Q: Does the `Penyerahan` list show HOLD lots too? → A: yes, HOLD and RELEASE (user) → BR13, BR14
- Q: Where do the SPK, the BA, the Laporan Kualitas, and the Label QC belong? → A: where they fit the flow (user) → BR7–BR11, S2 BR51–BR53
- Q: How many labels? → A: one per box, with the number from the count, editable (user) → BR10, BR11
- Q: Base branch? → A: `main` (user; S2 DEC27)

Confirmed by the user on 2026-12-16 (proposed as assumptions, A2 and A5 changed):

- A1: "Gudang Reject QC" is the REJECT stock inside Gudang QC, with its own name on the screens. It is not a second warehouse in the
  master data → BR3
- A2: goods that QC has already checked (a lot with an active decision) finish the old way. Goods that are not checked yet use the new
  flow → BR5, BR22
- A3: the SPK shows the data and the empty columns of BR7, with signature boxes for the person who checks and Kepala QC. The lot code is
  its number → BR7
- A4: the Laporan Kualitas has the signature boxes QC and Kepala QC → BR9
- A5: the label also shows the lot code, and its date is the decision date. The size is 2,5 × 2,5 cm → BR10
- A6: a returned loan is GOOD again without a new check → BR12
- A7: the warehouse comes from the shipment. `Terima Fisik` asks for it only when it is missing or refused (user 2026-12-17). The `Penyerahan` cannot change it → BR16
- A8: QC hands over in one step; the receiver signs the print → BR17, BR18. Replaced on 2026-12-17: the warehouse receives the goods in the system (final-decision BR37)
- A9: only Kepala QC reverses a `Penyerahan`, once. Corrections wait for that reversal → BR19, BR20

### Session 2026-12-16 (design)

- Q: A lot that must move at the release, but its goods are partly used? → A: it keeps the old flow (user) → BR22
- Q: A Kertas Tester lot whose paired FG changed since the receipt, at the release? → A: it keeps the old flow and is on the list (user) → BR22
- Q: List mode of `Penyerahan`, with its history? → A: paged (user)
- Q: Where does QC enter the quantities of a `Penyerahan`? → A: in a dialog (user). It deviates from DS-F04, as the count and the decision do
- Q: What prints the label? → A: a label printer, one label per print page (user) → BR10
- The user agrees that REJECT goods have no exit for now, that "Unduh" opens the print window, and that this feature goes live together with
  the quality slice of S2. The user says that Gudang QC already exists as a warehouse: the development database confirms it.

### Original request

User, 2026-12-16 (Indonesian, as written):

> pada hitung kuantity atau qualitas nanti ada SPK nah ini nanti bisa diunduh. setelah hitung kuantiti hitung kualitas, * ada kolom kalo
> ada reject —> kolomnya alasan reject * barang yang reject langsung masuk ke gudang reject * kalo barang udh reject langsung masuk ke
> gudang reject —> masuk ke gudang reject qc * if ngelebihin jumlah reject ada rekomendasi hold —> langsung keluar BA karena hold * ada
> kolom permintaan qc untuk sampel atau permintaan prodev * uji kuantiti dan kualitas tidak satu po tapi per item. outputnya jika status
> hold —> unduh dokumen BA, status release —> unduh laporan kualitas dan unduh Label QC (tanggal, status, nama item). penyerahan RM, ada
> semua list item yang sudah di cek dengan statusnya hold dan release. kalo release bisa diserahkan —> masuk ke gudang RM. kalo hold ada
> upload berita acara. QC hanya bisa menyerahkan ke dua gudang (RM dan FG) yang disetor adalah hasil total yang sudah dikurangi dll.

| Part of the request | Rules |
|---|---|
| SPK | BR7, BR8 |
| Reject reason | exists in S2: one reason and photo per baris cacat (S2 BR36, BR41) |
| REJECT to Gudang Reject QC | BR3 |
| HOLD above the reject limit, with its BA | S2 BR37, BR39, BR51–BR53 |
| Sample for QC or Prodev | S2 BR54–BR56 |
| Count and quality per item | exists in S2: one lot at a time (S2 DEC22) |
| Laporan Kualitas, Label QC | BR9–BR11 |
| `Penyerahan` with HOLD and RELEASE | BR12–BR18 |

## Ready

Ready: 2026-12-16, Kujangga (SA), with 22 rules, 25 examples, and no open assumption. The user confirmed A1–A9 and S2 A12–A15 one by one ("oke buat
seperti itu"). The design is in `ui.md`, `api.md`, `data.md`, and
`flow.md`. The DESIGN review approved it on 2026-12-16. Next: the [plan](../../../plans/2026-12-16-qc-lot-quality-release.md)
of this module and the quality slice of S2.
The design review added AC26–AC29, and the case of a changed paired FG to BR22. The user confirmed this case on 2026-12-16.

## Open questions

- Does production hold GOOD stock in a QC warehouse from before 2026-12-10? The removal plan asked for this check before its deploy. Default: the
  release step lists such lots; a lot without a destination cannot use `Penyerahan` — owner: user, blocks: the deploy only
