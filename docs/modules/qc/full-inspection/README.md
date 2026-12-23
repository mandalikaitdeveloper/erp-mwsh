# QC full inspection: Sortir 100% and Hitung 100%

Status: designed again for `main` (user, 2026-12-22). BR1–BR20, A10, and the plan are approved in the start bundle (user, 2026-12-22); planned
Docs: [ui](ui.md) · [api](api.md) · [data](data.md) · [flow](flow.md) · Plan: [main](../../../plans/2026-12-22-qc-full-inspection-main.md) · Replaced plan: [staging](../../../plans/2026-12-22-qc-full-inspection.md)
Owner modules: backend `apps/api/src/modules/application/qc/incoming/`, contract `packages/shared/src/qc/incoming/`, frontend `apps/web/src/features/qc/incoming/`
Base path: `/api/app/qc`

## Purpose

A lot with an issue gets one more way on in both checks: "Sortir 100%" in Cek Kualitas and "Hitung 100%" in Cek Kuantitas.
QC then checks every unit or opens every box, and ERP keeps a Berita Acara and the result.

## Problem and impact

- Problem: "Hold" does not say what happens to the lot. The sorting result hides inside the Release of Kepala QC.
- Problem: a full count cannot be recorded. The server refuses more opened boxes than the formula gives.
- Who: QC staff who sort, Kepala QC who releases, Purchasing who claims from the supplier.
- Outcome: the instruction, its BA, the result, and the person of each step are on the lot.
- Problem: "Cek ulang" takes a new sample of a lot that failed. Run: 20 of 80, then 0 of 80, gives GOOD 1.000 without a reason.
- Problem: the issues of a "Cek ulang" below Re leave the result. Run: 5 of 80, then 0 of 80, gives GOOD 1.000.
- Success signal: AC1–AC48 pass.
- Affected: module `qc/incoming` (both checks, their history and prints), `@erp/shared` `qc/incoming` and `qc/issue`,
  module `qc/issue` (issues from HOLD, returns, and reversals), the Purchasing reject follow-up of the PO detail, one migration.
- Non-goals: supplier charge-back, a new sample after the sort, a change of the BA template, a rule that the checker and the
  releaser differ, a Hold notification to Purchasing, defect classes, and switching rules (tightened, reduced, skip-lot).

## Codebase findings

Read on `origin/main` 63743280d, and anchored to it again on 2026-12-22. "Run" marks a result of the real calculation functions.

- Exists: both checks end in Cek ulang, Hold, or Release (`apps/web/src/features/qc/incoming/components/lot-outcome-field.tsx:13`).
- Exists: lines of a check that reuses the sample of a HOLD have the source `SORTING`
  (`apps/api/src/modules/application/qc/incoming/incoming.decision.service.ts:311`). Run: a HOLD with 9 and a sort with 91 on a
  lot of 1.000 give GOOD 900 and REJECT 100. The calculation needs no change.
- Exists: Purchasing shows the sample lines and the sorted lines of a REJECT
  (`apps/api/src/modules/application/purchase/internal/reject-followup.shared.ts:99`).
- Gap: a Release that reuses the sample of a HOLD needs `qc:incoming:release` (`apps/api/src/modules/application/qc/incoming/incoming.decision.service.ts:270`) and a reason
  (`packages/shared/src/qc/incoming/decision-calculation.ts:168-172`), also with a sorting result. QC staff cannot save it.
- Gap: "Cek lagi" says "Pakai bila barang sudah disortir"
  (`apps/web/src/features/qc/incoming/components/incoming-decision-dialog.tsx:141`), but it takes a new sample and replaces
  the HOLD. Run: 9 found and 2 in the new sample give REJECT 2. The 9 are lost.
- Gap: the count refuses all boxes. Run: 40 boxes, 40 opened → "Jumlah box dibuka harus 8" (`packages/shared/src/qc/incoming/count-calculation.ts:233`, `findCountBoxIssues`).
- Gap: a count after a HOLD with the same quantity needs the release key
  (`apps/api/src/modules/application/qc/incoming/internal/incoming-count-posting.shared.ts:127`). A full
  count that confirms the shortage would be refused for QC staff.
- Constraint: only a HOLD count has a BA number (CHECK `qc_counts_outcome_check`,
  `apps/api/prisma/migrations/20261217090100_qc_check_outcome/migration.sql:30`), so the new choice stays a HOLD.
- Constraint: a count of a `KG` lot takes at most 500 weights (`packages/shared/src/qc/incoming/incoming-count.schema.ts:12`).
- Reuse: the BA has an empty line "Tindakan Perbaikan" in section IV (`apps/web/src/features/qc/incoming/prints/lot-document.ts:64`).
- Run: a lot of 1 to 3 boxes already opens every box (`packages/shared/src/qc/incoming/count-calculation.ts:89`).
- Exists: a correction of a quality check needs `qc:incoming:correct` and a reason, and the newest check goes first
  (`apps/api/src/modules/application/qc/incoming/internal/incoming-decision-correction.shared.ts:35`). A count correction needs `qc:incoming:count` and `receive`
  (`apps/api/src/modules/application/qc/incoming/incoming.service.ts:449-454`). Both are the way out of a wrong entry.
- Gap: a count of 0 while a quality HOLD is open breaks the CHECK `qc_lots_quality_status_check`
  (`apps/api/prisma/migrations/20261221152205_qc_special_test/migration.sql:147`), because the lot keeps the status HOLD without a quantity. Found by reading, not run.
- Exists: a Cek ulang needs no reason (`packages/shared/src/qc/incoming/decision-calculation.ts:168-172`), and the service then stores none
  (`incoming.decision.service.ts:299-300`).
- Exists: `activeDecisions` leaves out every Cek ulang (`packages/shared/src/qc/incoming/decision-calculation.ts:95`), so its
  issues never reach REJECT.
- Exists: the next quality check copies the issue lines of the last Cek ulang into its form
  (`apps/web/src/features/qc/incoming/incoming-decision-forms.ts:206`, `startingCheck`; final-decision BR32). With BR19 this copy would count
  one unit twice. A corrected Cek ulang starts no form (the same function).
- Exists: the Purchasing follow-up leaves out the lines of a Cek ulang. It reads the lines as they were at each decision, also for a VOIDED row, and
  the photo link uses the same lines (`reject-followup.shared.ts:69-72`, `:99-117`).
- Gap: a Goods Issue from HOLD and the reversal of a loan return check only the free HOLD
  (`apps/api/src/modules/application/qc/internal/goods-issue.shared.ts:43`, `:175-198`; `apps/api/src/modules/application/qc/issue/issue.service.ts:633-639`).
  They can take the units that BR19 sets apart.
- Gap: a count reversal without a replacement does not pass `postCount` (`incoming-count-posting.shared.ts:348-370`), so it needs its own check.
- Exists: three forms share the draft store: count, quality, and final (`apps/web/src/features/qc/use.qc-draft.ts:8`). The key has the account, the
  form, and the lot, but not the check. So a draft of Cek 1 opens in Cek 2.
- Exists: a PO line has no unit of its own (`apps/api/prisma/schema.prisma:1976`, `PurchaseOrderItem`), so a lot has one unit. On `staging`
  a PO line has `unit_id`.
- Affected callers of BR19. Those marked * read only the active decisions, so they need the whole history of the lot:
  the plans of a chosen version * (`incoming.decision.service.ts:133-140`), the plan of the detail * (`incoming-decision-view.shared.ts:103-109`),
  the plan of the save * (`incoming-decision-rules.shared.ts:228`), the final decision * (`incoming.final-decision.service.ts:94-102`), and the
  Laporan Kualitas * (`apps/web/src/features/qc/incoming/prints/quality-report-print.ts:76-80`, `:121-123`).
- Affected callers of BR20: the restore of a draft (`apps/web/src/features/qc/incoming/use.incoming-decision-form.ts:158-160`) and `acceptPlans`
  (`:385-429`), which keeps the entries when the form takes a new version of the lot.
- Follow-up, older than this change: the correction of a decision and the reversal of a loan return use `useQCMutation`
  (`apps/web/src/features/qc/incoming/qc-mutation.ts:47`), which has no uncertain state (FS12).
- Affected: branch `feature/qc-ba-template` changes the same BA.
- Practice: a lot that is not accepted may be scrapped, sorted, reworked, re-evaluated, or held. The responsible authority decides.
  All parties are notified at once. ISO 2859-1:1999 §7.2 and §7.6, read in the identical IS 2500 (Part 1):2000
  (https://archive.org/download/gov.in.is.2500.1.2000/is.2500.1.2000_djvu.txt). The 2026 edition keeps the
  headings §7.2 and §7.6, and its list of main changes does not name them (publisher sample,
  https://cdn.standards.iteh.ai/samples/iso/iso-2859-1-2026/82891cb8edcf41d28d2b3ad02502ce20/iso-2859-1-2026.pdf). Its clause text was not read.
- Practice: containment includes 100% inspection and sorting (8D step D3), for example "2 defects found out of 100"
  (https://elsmar.com/8D/tsld116.htm, search extract).
- Practice: one manual 100% inspection finds about 80–87% of the defects (https://www.aleanjourney.com/?p=7770, search extract).

## Actors and permissions

No new permission key. Each action also needs the PO category `read` key. A count, a full count, and a count correction post stock, so they
also need the category `receive` key, as today (`incoming.count.service.ts`, `incoming.service.ts` → `correct`).

| Actor | Can | Permission key |
|---|---|---|
| QC staff | Choose "Sortir 100%" and save the sort result | `qc:incoming:decide` |
| QC staff | Choose "Hitung 100%", save the full count, and correct a count that waits for no full count (BR18) | `qc:incoming:count` + category `receive` |
| Kepala QC | Move a lot on Hold to a sort or a full count; release or reject; with the count keys, correct a held count whose full count waits (BR18) | `qc:incoming:release` |
| Corrector | Correct the newest quality check or sort result with a reason | `qc:incoming:correct` |

## Business rules

"User" is the approval of 2026-12-22 of the five design points, the two fixes, and the checked quantity.

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | A check with an issue offers one more choice: "Sortir 100%" in Cek Kualitas, "Hitung 100%" in Cek Kuantitas | user | service, form | planned |
| BR2 | The choice holds the lot as a Hold does: a BA number, no stock movement by the choice, and the photo rule of a quality Hold. Special tests of the check post no Goods Issue (special-test BR27, BR31) | user; final-decision BR7, BR13, BR50 | service, DB constraint, form | planned |
| BR3 | "Sortir 100%" needs a typed reason when the recommendation is "Terima", as a Hold does | final-decision BR12 | service, form | planned |
| BR4 | The choice does not show, and is refused, when the check already covered every unit or every box. The same test applies to a move. Quality: the HOLD took its own visual sample with a plan, and that sample is smaller than the undecided quantity minus the issues of an earlier "Cek ulang" (BR19). Special tests do not count, because they check another characteristic. Quantity: a box is still closed, and A3 | run: 1–3 boxes; a lot without a plan | service, form | planned |
| BR5 | The step shows "Menunggu sortir" or "Menunggu hitung 100%", with "Unduh BA" and "Isi Hasil" | user | page | planned |
| BR6 | The sort result covers the whole rest: the undecided quantity minus the issue already found. QC types the checked quantity, and it must equal that rest | user; ISO 2859-1 §7.6 | service, form | planned |
| BR7 | The issue of the sort adds to the issue of the sample. 0 is valid. Each issue line has a quantity and a reason | user; final-decision BR10, BR11 | service, form | planned |
| BR8 | The full count opens every box. Its result replaces the held count, and it ends the quantity check | user; final-decision BR32 | service, form | planned |
| BR9 | The keys of the check are enough to save a result, also when a full count confirms the held quantity. A result needs no release reason | user | service, form | planned |
| BR10 | While a result waits, "Cek lagi" is refused. Kepala QC keeps Release with a reason, and "Tolak seluruh lot" for quality | user; run | service, form | planned |
| BR11 | After the result, the lot waits for Kepala QC in Keputusan Akhir, as today | user; final-decision BR36 | service | planned |
| BR12 | The BA names the action in "Tindakan Perbaikan". The move, the result, and a correction never change the action, the held quantity, or the findings of the BA (A7). A text that QC typed for "Tindakan Perbaikan" (form-templates) prints in place of the action. The result is on the Laporan Kualitas or Laporan Kuantitas | user; ISO 9001 §8.7.2 (secondary source); final-decision BR49 | service, print | planned |
| BR13 | Kepala QC can move a lot on Hold to a sort or a full count. Its BA stays as it was, and the history shows the account and the time | user | service, page | planned |
| BR14 | Warning and reason for a destructive test at its Re. Replaced by special-test BR31 | user 2026-12-23 | – | removed (docs/plans/2026-12-22-qc-no-destructive-test.md) |
| BR15 | "Cek ulang" of Cek Kualitas needs a typed reason. It is refused when the visual test or a special test is at or above its Re | user; ISO 2859-1 §7.6 | service, form | planned |
| BR16 | "Cek lagi" after a quality Hold is for goods that the supplier replaced or repaired. It needs a typed reason, and the history shows it | user; ISO 2859-1 §7.6 | service, form | planned |
| BR17 | A check that exists keeps its result, reason, and BA | S13 | service, DB constraint | planned |
| BR18 | While "Hitung 100%" waits for its result, a correction of its held count also needs the release key, with or without a replacement. It applies to a choice of staff and to a move by Kepala QC. The correction of a finished full count and of a plain Hold stays as today | user 2026-12-22; S14 | service, page | planned |
| BR19 | The issues of a "Cek ulang" of Cek Kualitas stay in REJECT. QC sets those units apart, and the next check samples the rest. The issues of all checks add up. The issues of every special test count (special-test BR26, BR31). The next form starts without issue lines. A "Cek ulang" that a corrector reversed does not count. "Cek lagi" replaces the Hold and every "Cek ulang" before it, because the supplier replaced or repaired the goods. "Cek ulang" of Cek Kuantitas stays as it is (A2) | user 2026-12-22 ("ya"); replaces final-decision BR32 for Cek Kualitas | shared calculation, service, form, print | planned |
| BR20 | The forms Cek Kuantitas, Cek Kualitas, and Keputusan Akhir open after the draft of the lot is read. Until then a form takes no entry and writes no draft. The entries of a quality form belong to one check. When the lot has another newest check, a stored draft is not restored, an open form starts empty, and the form says so | user 2026-12-22 ("ya"); web review r4 F2 | form | planned |

## Acceptance criteria

The lot has 1.000 pcs in 40 boxes of 25, and a supplier batch. Its sample is 80, with Ac 7 and Re 8. "Staff" has no release key. The finished
count is 1.000 unless a row says another number. No Goods Issue or final sample exists unless a row names one.

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1, BR2 | Given 9 issues with photos, when staff save "Sortir 100%", then the lot has a KUA number, 1.000 stays HOLD, and no stock moves | Cek Kualitas | API test, FE UI test |
| AC2 | BR1, BR2 | Given a count of 998, when staff save "Hitung 100%", then the lot has a KTS number, 1.000 stays HOLD, and no stock moves | Cek Kuantitas | API test, FE UI test |
| AC3 | BR2 | Given an issue line without a photo, when staff save "Sortir 100%", then the save is refused at that line | Cek Kualitas | API test |
| AC4 | BR3 | Given 3 issues and no reason, when staff save "Sortir 100%", then the save is refused at the reason | Cek Kualitas | API test, FE UI test |
| AC5 | BR4 | Given a lot of 3 boxes with a shortage, then "Hitung 100%" does not show, and a request with it is refused | Cek Kuantitas | API test, FE UI test |
| AC6 | BR5 | Given AC1, then the step shows "Menunggu sortir", "Unduh BA", and "Isi Hasil" | Incoming detail | FE UI test |
| AC7 | BR6, BR7, BR9 | Given AC1 and a finished count, when staff save 991 checked and 91 issues, then the result is saved, and Keputusan Akhir proposes GOOD 900 and REJECT 100 | Cek Kualitas | shared test, API test |
| AC8 | BR6 | Given AC7 with 990 checked, then the save is refused at the checked quantity, which names 991 | Cek Kualitas | API test, FE UI test |
| AC9 | BR7 | Given AC7 with 0 issues, then Keputusan Akhir proposes GOOD 991 and REJECT 9. With 992 issues, the save is refused | Cek Kualitas | shared test, API test |
| AC10 | BR8 | Given AC2, when staff open 40 boxes and find 995, then the shortage is 5, not 7 | Cek Kuantitas | API test |
| AC11 | BR8 | Given AC2, when a request has 8 opened boxes, then it is refused | Cek Kuantitas | API test |
| AC12 | BR9 | Given AC2, when staff save a full count of 998, then it is saved without the release key and without a reason | Cek Kuantitas | API test |
| AC13 | BR10 | Given AC1, then "Cek lagi" does not show, and a request with a new sample is refused | Cek Kualitas | API test, FE UI test |
| AC14 | BR11 | Given AC7, then no stock moved, and the lot shows "Menunggu keputusan rilis" | Incoming detail | API test |
| AC15 | BR12 | Given AC7, then the BA shows 9 issues and "Sortir 100%". After Kepala QC releases the lot, the Laporan Kualitas shows 9 and 91 | Print | FE print test |
| AC16 | BR13 | Given a lot on Hold, when Kepala QC moves it to a sort, then its BA number and BA text stay. Staff get 403 | Tindak Lanjut Hold | API test |
| AC17 | BR14 | "Sortir 100%" without a reason after a destructive test at its Re. Replaced by special-test AC55 | – | removed (docs/plans/2026-12-22-qc-no-destructive-test.md) |
| AC18 | BR15 | Given 8 issues, then "Cek ulang" is off, and a request with it is refused. With 7 issues and a reason it is saved | Cek Kualitas | API test, FE UI test |
| AC19 | BR15 | Given 3 issues and "Cek ulang" without a reason, then the save is refused at the reason | Cek Kualitas | API test |
| AC20 | BR16 | Given a quality Hold, when staff save "Cek lagi" without a reason, then it is refused. With "Diganti supplier" the history shows it | Tindak Lanjut Hold | API test, FE UI test |
| AC21 | BR17 | Given a lot from before this change with a Cek ulang of 20 issues without a reason, then a HOLD with a BA, and a released count of 1.000, then the detail and Riwayat open as before, and the BA and Laporan Kuantitas print as before | Riwayat, print | API test, FE print test |
| AC22 | BR6, BR7 | Given 20 issues of 80 and a sort of 980 with 150 issues, then Keputusan Akhir proposes GOOD 830 and REJECT 170 | Cek Kualitas | shared test |
| AC23 | BR6 (A5) | Given a `COUNT` or `LEGACY` Incoming, a Goods Issue that took undecided units, and a saved sort result, when a user with `qc:issue:reverse` reverses that Goods Issue, then it is refused | Goods Issue detail | API test, FE UI test |
| AC24 | BR2, BR6 | Given 1.000 counted, 3 visual issues, and 1 issue in a special test of 13 with Re 1, when staff save "Sortir 100%", then no Goods Issue posts, the BA holds 1.000, and the rest to sort is 996. A result of 996 posts nothing (special-test AC55) | Cek Kualitas | shared test, API test, FE UI test |
| AC25 | BR10 | Given AC2, when staff send a count of 998 with 8 opened boxes and no full count, then it is refused. Kepala QC can save it as a Release with a reason | Cek Kuantitas | API test |
| AC26 | BR8 | Given a full count of 995, when staff correct it with a new full count of 996, then the quantity check stays finished and the shortage is 4. A correction with 8 opened boxes changes nothing, also with the release key and a reason | Cek Kuantitas | API test |
| AC27 | BR17 (A4) | Given AC7, when a corrector reverses the sort result, then the step shows "Menunggu sortir" again with the same BA | Incoming detail | API test, FE UI test |
| AC28 | BR6 (A1) | Given AC7, when staff correct the count, with or without a new count, then it is refused | Cek Kuantitas | API test |
| AC29 | BR4 | Given an open Hold whose HOLD has no own sample, or a `KG` lot of 501 boxes on Hold, then the move does not show, and a request is refused | Tindak Lanjut Hold | API test, FE UI test |
| AC30 | BR6 (A6) | Given 9 issues, "Sortir 100%", and then a count of 9, then "Isi Hasil" shows that nothing is left to sort, and Kepala QC decides without a result | Cek Kualitas | API test, FE UI test |
| AC31 | BR15, BR16 | Given a quality Hold, when staff save a new check that ends in "Cek ulang", then both reasons are required, and Riwayat shows each with its own label | Cek Kualitas, Riwayat | API test, FE UI test |
| AC32 | A6 | Given a lot on Hold in Cek Kualitas without a count, when staff count 0, then it is refused with a clear message and nothing is stored. Without that Hold and without an issue of BR19, a count of 0 is saved as today | Cek Kuantitas | API test |
| AC33 | BR17 | Given a plain Hold, then "Cek lagi" that ended in "Sortir 100%", when a corrector reverses the newer HOLD, then the lot is on the plain Hold again without "Menunggu sortir" | Incoming detail | shared test, API test |
| AC34 | A6 | Given "Sortir 100%", a Release by Kepala QC without a result, and then a count of 0, when a corrector reverses that Release, then it is refused and the history stays. After the count is corrected to 998, the same correction is saved | Incoming detail | API test |
| AC35 | BR18 | Given AC2, or a plain count Hold that Kepala QC moved to "Hitung 100%", when staff correct the held count, with or without a new count, then the page does not offer it, a request gets 403, and nothing changes. Kepala QC with the category `receive` key can correct it | Incoming detail | API test, FE UI test |
| AC36 | BR19 | Given 5 issues and "Cek ulang" with a reason, when Cek 2 finds 0 and ends in Release, then Keputusan Akhir proposes GOOD 995 and REJECT 5 | Cek Kualitas, Keputusan Akhir | shared test, API test, FE UI test |
| AC37 | BR19 | Given AC36 before Cek 2, then the form of Cek 2 has no issue line, shows "5 issue dari cek sebelumnya tetap dihitung", and its plan uses the lot quantity 995 | Cek Kualitas | API test, FE UI test |
| AC38 | BR19, BR6 | Given 5 issues and "Cek ulang", when Cek 2 finds 9 and QC saves "Sortir 100%", then the rest to sort is 986 | Cek Kualitas | shared test, API test, FE UI test |
| AC39 | BR19, BR16 | Given 5 issues and "Cek ulang", then a Hold with 9, when "Cek lagi" with "Diganti supplier" finds 2 and ends in Release, then Keputusan Akhir proposes GOOD 998 and REJECT 2 | Cek Kualitas | shared test, API test |
| AC40 | BR19 | Given 5 issues and "Cek ulang", when a corrector reverses that check, then its 5 issues do not count, and the next form starts empty, as today. Given "Cek ulang" with 5 and then with 3, when the second is reversed, then only the 5 count, and the form is empty | Cek Kualitas | shared test, API test, FE UI test |
| AC41 | BR19, BR17 | Given a "Cek ulang" of 20 issues from before this change, when the lot opens, then REJECT stays without the 20 | Incoming detail | shared test, API test |
| AC42 | BR19 | Given AC36 on a COUNT incoming, with a photo at the 5 issues, after the final decision, then the Purchasing follow-up and the Laporan Kualitas list the 5 issues with their reasons, and Purchasing can open their photos | PO detail, print | API test, FE print test |
| AC43 | BR19 | Given a lot without a plan and a rest of 10, when QC saves "Cek ulang" with 10 issues, then it is refused, because nothing is left to check | Cek Kualitas | shared test, API test |
| AC44 | BR19 | Given a "Cek ulang" of 5 issues on a lot without a finished count, when staff count 5 or less, then it is refused with "Koreksi Cek ulang dulu", and nothing is stored. A count reversal without a valid replacement that would leave 5 or less gets the same message. The correction of a quality check that would leave 5 or less is refused with "Sisa lot harus lebih dari <n> untuk issue Cek ulang. Periksa Goods Issue dan Cek Kuantitas lot ini". Given a low count, when the count is corrected to a higher number, then the same quality correction is saved. Given a loan of 995 from HOLD, when 1 unit returns, then the same quality correction is saved. Given a wrong permanent issue of 995 from HOLD, when it is reversed with "Balik Pengeluaran", then the same quality correction is saved. Given a right one, the correction stays refused, because the units are gone. Each refusal leaves the history as it was | Cek Kuantitas, Incoming detail | API test |
| AC45 | BR20 | Given a stored draft whose read is not finished, then each of the three forms shows its loading state and takes no entry. A close or a change of lot at that moment leaves the draft as it was. After the read, the draft shows, and "Mulai dari awal" removes it. When the read fails, the form opens empty with a message | Cek Kualitas, Cek Kuantitas, Keputusan Akhir | FE logic test, FE UI test |
| AC46 | BR19 (A10) | Given a counted lot of 1.000 on a COUNT incoming and a "Cek ulang" of 5, when a user issues 995 from HOLD, then it is refused. 994 is saved. The reversal of a loan return follows the same limit. After a final decision that posted the 5 to REJECT, the limit is gone | Goods Issue | API test |
| AC47 | BR20, BR19 | Given a draft with 5 issues on device A, when device B saves them as "Cek ulang" and device A opens Cek 2, then the form is empty and shows "Isian dari cek sebelumnya tidak dipakai." The same happens when the form of device A stays open, its save gets 409, and it takes the new version. It also happens when a corrector reversed that "Cek ulang" before device A reads the lot again | Cek Kualitas | FE logic test, FE UI test |
| AC48 | BR4, BR19 | Given 5 issues and "Cek ulang", when Cek 2 examines all 995 units, then "Sortir 100%" does not show, and the choice and the move are refused | Cek Kualitas, Tindak Lanjut Hold | shared test, API test, FE UI test |

QA scope: report needed: black box AC1–AC48 and AB1–AB12, white box BR1–BR20.

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | New sample after a failure | A direct request with Cek ulang and 20 issues | 422, nothing is stored | BR15 | API test | planned |
| AB2 | Sort without the work | A request with a checked quantity below the rest | 422 | BR6 | API test | planned |
| AB3 | Double submit | The same result twice, or two users at once | One result; the replay returns it, the other gets 409 `STALE_VERSION` | S11, D14 | API test | planned |
| AB4 | Other category | A user without the PO category key sends a choice or a result | Refused as the checks of today; nothing is stored | S05 | API test | planned |
| AB5 | Move without the key | Staff move a lot on Hold to a sort | 403 | BR13 | API test | planned |
| AB6 | Result without the choice | A sort result for a lot on a plain Hold, by staff | 403, as a Release after a Hold today | BR9 | API test | planned |
| AB7 | Correction as a way around | Staff correct a sort to get "Cek ulang" back | 403 without `qc:incoming:correct`; with it, the reason and the old BA stay in the history | BR17 | API test | planned |
| AB8 | Units put back after the sort | After the sort, reverse a Goods Issue that took undecided units, or return a loan of an older lot, so unsorted units become GOOD | 409, nothing moves | BR6 (A5) | API test | planned |
| AB9 | Changed request, same key | Send an ordinary Hold, then the same key with "Sortir 100%" or "Hitung 100%" | 409 `IDEMPOTENCY_CONFLICT`; a true resend of an older request returns its first result | S11, H06 | API test | planned |
| AB10 | Mixed request | A result together with a new sample, or a full count together with Hold | 422, nothing is stored | BR9, BR10 | API test | planned |
| AB11 | Order avoided by a correction | Staff reverse the HOLD of "Hitung 100%" and send an ordinary Release of 998 as its replacement | 403, nothing is stored | BR18 | API test | planned |
| AB12 | Issues dropped by repeated checks | Three times "Cek ulang" with 7, 6, and 5 issues, then a check with 0 | REJECT is 18 | BR19 | API test | planned |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | user 2026-12-22; run |
| C2 | Actors, permissions, scope | Clear | user; `permissions.ts`; no organization isolation is claimed |
| C3 | Scope and non-goals | Clear | user |
| C4 | Rules and examples | Clear | BR1–BR20, AC1–AC48 |
| C5 | Data, lifecycle, delete strategy | Clear | S13: checks are never edited or deleted |
| C6 | States and transitions | Clear | BR5, BR10, BR11; A1 |
| C7 | UX flow and list mode | Clear | the existing dialogs; no new list |
| C8 | Edge, failure, and abuse cases | Clear | AB1–AB12; A1–A10 |
| C9 | Integrations and background work | Clear | photos in S3 as today; no job |
| C10 | Non-functional, privacy, compliance | Clear | 5 photos per test; 500 weights; ISO sources above |
| C11 | Impact on modules and the contract | Clear | Codebase findings |
| C12 | Terminology | Clear | user approved both names |
| C13 | Completion signal | Clear | AC1–AC48 |

## Clarifications

### Session 2026-12-22

- Q: What is the request? → A: a choice "sortir 100%" in both checks when there is a nonconformity, with a BA as a Hold (user)
- Q: The names? → A: "Sortir 100%" for quality, "Hitung 100%" for quantity (user)
- Q: Who saves the result? → A: QC staff, without the release key (user)
- Q: When is the BA made? → A: once, at the choice; the result is on the report (user)
- Q: A lot already on Hold? → A: Kepala QC moves it; the old BA stays (user)
- Q: A failed destructive test? → A: the sort is allowed with a warning and a reason (user)
- Q: Do the two fixes and the checked quantity belong to this feature? → A: yes (user)
- Q: Where does the push go? → A: it waits for the go-ahead of the user. PR #1027 was merged, so the work needs a new PR (user; GitHub)
- ASSUMPTION A1: the sort result waits for the finished quantity check, because the checked quantity needs a final base. The choice
  itself does not wait. A count correction is refused while a sort result is active
- ASSUMPTION A2: "Cek ulang" of Cek Kuantitas stays as it is. A count has no Ac / Re, and a second count is no new sample test
- ASSUMPTION A3: "Hitung 100%" is not offered for a `KG` lot above 500 boxes (`QC_COUNT_MAX_WEIGHTS`)
- ASSUMPTION A4: a result has no Cek ulang and no Hold. A wrong result goes through a correction
- Q: Go on to the design and the plan, with #1027 and #1037 as they are on `main` or will be on `staging`? → A: yes (user)
- A5, confirmed by the user on 2026-12-22 (found in the design, widened by the DESIGN review): while a sort result is active, no Goods Issue reversal and no loan
  return of an older lot puts units back into the undecided quantity. Those units were never sorted, and the final decision would count
  them as GOOD. The correction of the final decision stays allowed, because it returns units that were sorted. The order is: correct the
  final decision when there is one, correct the sort result, then reverse or return
- A6, confirmed by the user on 2026-12-22 (DESIGN review r1 F13): when a count leaves nothing to sort, no sort result is possible. Kepala QC decides without a result.
  Every count of 0 is refused while a quality Hold is open, because the BA of that Hold names goods that exist. This includes an ordinary
  count, a full count, a replacement, and a Release by Kepala QC. Correct the quality Hold first. In the same way, a correction that would
  open a quality Hold again on a lot with nothing undecided is refused. Correct the count first
- A7, confirmed by the user on 2026-12-22: this feature only adds the action to the BA of today. The held quantity and the findings stay as they
  print today. The BA content, and the question if a BA is frozen, belong to the user's work in another workspace
- Q: Which release path? → A: directly to `staging`, no separate PR into `main` (user)
- Q: Who builds and reviews? → A: this session coordinates, Claude Opus builds both tracks, Codex reviews, cap 5, no GitHub issues, stop before push (user)
- Q: Can staff end "Hitung 100%" with a correction of the held count (BE-SEC-02 of the security review)? → A: no. While its result waits, that
  correction also needs the release key (user, BR18). The first design allowed it
- Q: "Tindakan Perbaikan" when QC also types a text in the form-templates feature? → A: the typed text replaces the action. Without a typed text, the
  action prints (user). The branch that lands second builds it
- Q: A5, A6, A7? → A: A5 and A6 as written. A7: the user changes the BA content in another workspace, so this feature keeps the BA of today and
  adds only the action (user)

### Session 2026-12-22, second round

- Q: Which base? → A: `main` first (user: "masuk main duluan"). This replaces the answer "directly to `staging`". A back-merge brings the change to
  `staging` later
- Q: Do the issues of a "Cek ulang" stay in REJECT? → A: yes (user, BR19)
- Q: Is "Sortir 100%" refused when the unit of the PO line differs from the unit of the item? → A: yes (user). On `main` the case does not exist,
  because a PO line has no unit. The back-merge to `staging` adds the refusal of the choice and of the move
- Q: Does the form open after its draft is read? → A: yes (user, BR20)
- A8, confirmed by the user on 2026-12-22: the marker of BR19 is the stored reason. Before this change the application dropped the reason of a "Cek ulang", so an older one
  has none and does not count (BR17). No column and no data migration is needed
- A9, confirmed by the user on 2026-12-22: the plan of the check after a "Cek ulang" uses the units that are left without
  the issues set apart ([data.md](data.md#issues-of-a-cek-ulang-br19)). Without this, a full inspection of a small lot would ask for more units than are left
- ASSUMPTION A10 (DESIGN review r1 F1 and F2, for the start bundle): the units of BR19 stay in the lot. While they wait, a Goods Issue from HOLD, the
  reversal of a loan return, a count, and a correction must leave more undecided units than these issues

### Session 2026-12-23

- Q: Must the box total of a full count equal the total of the held count (BE-SEC-01)? → A: no, the server accepts another total (user). The first count can be
  wrong, both counts stay in the history, and Kepala QC decides at the end

## Ready

Ready: 2026-12-22, user (asked for the design and the plan after BR1–BR18 and A1–A4 were shown). The user answered A5–A7 on the same day.
Ready again: 2026-12-22, user ("ya" to the three decisions). The user confirmed A8 and A9 on the same day. The user confirmed A10 in the start bundle on 2026-12-22.

SA hand-off note: every BR has an AC, every rule that refuses has a negative AC or AB, and every Elements row names its data. No open
question for ARC. Next: ARC (Kujangga).

## SOP decisions

| Topic | Decision | Rule |
|---|---|---|
| Delete strategy | `qc_full_inspections` is never changed or deleted | D11, S13 |
| Invariants | CHECKs and triggers I1–I7 of [data.md](data.md#data-rules). The two required reasons (BR15, BR16) are service rules, as the reason of a Release is today | D13 |
| Concurrency | the PO, Incoming, and lot locks of today | D14 |
| Permission | no new key; the move uses `qc:incoming:release`; the count keeps the category `receive` key | S01, S05 |
| Server values | the rest to sort, the opened boxes, the BA number | S10 |
| Idempotency | the move has its own scope and key | S11 |
| Contract | additive fields; two new required reasons and one new enum value, shipped with the web app | H06 |
| Background work | none | – |

## Open questions

None.
