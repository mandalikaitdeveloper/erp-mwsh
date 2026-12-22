# QC form templates: corrective action in the Berita Acara, and the inspection form

Status: planned ([plan](../../../plans/2026-12-22-qc-form-templates.md))
Owner modules: backend `apps/api/src/modules/application/qc/incoming/`, contract `packages/shared/src/qc/incoming/`, frontend `apps/web/src/features/qc/incoming/`
Base path: `/api/app/qc`
Plans: [2026-12-22-qc-form-templates](../../../plans/2026-12-22-qc-form-templates.md)

## Original request

User, 2026-12-22, with the forms FRM-QC-10, FRM-QC-11, and a filled FRM-QC-02:

- "Template BA di perbaiki terutama pada kolom akar permasalahan, tindakan perbaikan, tindakan pencegahan"
- "Tambahkan template uji dari QC seperti sebelumnya (form pemeriksaan)"

## Problem and impact

- Problem: part IV of the printed Berita Acara (BA) has no "Akar Permasalahan". ERP joins it with "Kesimpulan" in part V, so
  the print differs from form FRM-QC-11.
- Problem: "Tindakan Perbaikan" and "Tindakan Pencegahan" print as empty lines. ERP stores none of the three texts.
- Problem: ERP has no print of form FRM-QC-02 "Pemeriksaan Barang Datang". QC fills it by hand.
- Who: QC staff who write the BA and the inspection form, Kepala QC who signs them, and Purchasing, which uses the BA for a claim.
- Outcome: QC types the three texts in ERP, and the BA prints them in part IV. ERP prints the inspection form from its own data.
- Success signal: the acceptance criteria below pass.
- Non-goals: a company name, logo, form number, revision, or effective date in a print (`AGENTS.md` → Project); a change of the
  Penyerahan print (FRM-QC-10), which exists; a task list with owners and due dates for the corrective action.
- Affected data: a new table with the three texts of each Hold (`data.md`). `qc_decisions`, `qc_counts`, stock, quantities, and BA
  numbers do not change.

## Codebase findings

Read on `origin/staging` `50e233fcc`, and checked again on `92821e287` after the back-merge of #1027 and #1037 (#1049). Development data: not read. CodeGraph: not installed, text search used.

- Exists: `baForm` builds the parts that both BA share (`apps/web/src/features/qc/incoming/prints/lot-document.ts`). Part IV has two
  empty lines. Part V "Akar Masalah dan Kesimpulan" prints the note of the check (user decision 2026-12-19, now replaced).
- Exists: two kinds of BA. A quality Hold is a `QCDecision` (type KUA); a quantity Hold is a `QCCount` (type KTS).
- Exists: a quality Hold has a typed "Catatan" (`qc_decisions.notes`). A quantity Hold has none: the server computes its note from the
  boxes (`packages/shared/src/qc/incoming/count-calculation.ts:204-210`).
- Exists: "Tindak Lanjut Hold" shows a held lot with its BA section, for both checks (`decision-hold-panel.tsx`, `count-hold-panel.tsx`).
- Exists: signed BA files, at most 5 per Hold. A Hold is open while it is the newest active check of its kind
  (`apps/api/src/modules/application/qc/attachment/attachment.service.ts:197`).
- Exists: Laporan Kualitas for a lot with the status RELEASE or HOLD (`lot-documents-menu.tsx`). A lot that is rejected as a whole has
  the status REJECT and gets no Laporan Kualitas in this menu.
- Not found: an endpoint that changes a text of a saved Hold. A saved check never changes; QC corrects it with a reason.
- Not found: a print of FRM-QC-02. The removed SPK (final-decision BR25) was a work sheet before the check, not a result.
- Exists since the back-merge: up to 3 special tests per quality check (`decisions[].special_tests[]`), each with its name, stored plan,
  and Jumlah cacat. They fill "Uji Khusus" of FRM-QC-02. A later decision that reuses the sample has none of its own: its
  `sample_decision_slug` names the check that holds them ([special-test api.md](../special-test/api.md), BR16, BR20).
- Exists since the back-merge: the BA has one table per special test and a row for the destroyed units (`ba-hold-print.ts`). `baForm`
  did not change. The lot status already leaves the destroyed units out (special-test BR22).
- Check of the sample: the filled form shows 3 opened boxes of 6. ERP needs ⌈√6⌉ + 1 = 4, or more when
  more than 4 boxes have a finding. It refuses another number, also with a reason (`count-calculation.ts:89`, `:237`; final-decision AB10). An older count can have fewer boxes with its
  stored reason. The form prints the opened boxes that ERP stored.
- Practice: a correction handles the found nonconformity; a corrective action removes its cause, so it needs the cause first
  (ISO 9001:2015 clause 10.2, as summarized at <https://www.thecoresolution.com/clause-10-2-iso-90012015-explained>; secondary source).
- Practice: SAP records the defect first. Causes and corrective tasks are added to the notification later, also from the 8D answer of
  the supplier (<https://learning.sap.com/courses/applying-sap-s-4hana-quality-management/processing-supplier-complaints_a5a14b29-2ad8-4f02-bb56-68e21b835901>).

FRM-QC-02 fields and their ERP source:

| Form field | ERP source |
|---|---|
| Tanggal Kedatangan, Tanggal Pemeriksaan, No PO | `received_on`, `occurred_on` of the quality check, `po.po_number` |
| Jumlah Barang, "52.000 (6 box)" | received quantity and physical boxes of the lot |
| Sampling kuantiti, "3 box" | opened boxes of the quantity check |
| Sampling kualiti, "- ; 315" | n unit of each special test; n unit of the visual test |
| Kode Barang, Nama Barang | item of the lot |
| Jumlah, Uji Khusus, Uji Fisik/Visual, Status | results of both checks and the lot status. Each test shows its Level, Qty, Ac, and Re |
| Catatan | note of the quality check |
| Dibuat oleh, Disetujui oleh, Diverifikasi oleh | empty signature boxes; the form prints no role |

Weak points (told to the user):

- W1: the root cause is often unknown when QC holds a lot. Fields only in the Hold form would stay empty.
- W2: a text that changes after the signature makes the ERP print differ from the signed BA.
- W3: the inspection form and Laporan Kualitas hold almost the same data, so two documents can confuse the reader.
- W4: work on `staging` before the back-merge of #1027 and #1037 causes conflicts for the colleague who does it. Closed: the back-merge landed on 2026-12-22 (#1049), before any code of this change.

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| QC staff, Kepala QC | Type the three texts in a quality Hold, and change them later | `qc:incoming:decide` + PO category `read` key | PO categories of the role | planned |
| QC staff, Kepala QC | Type the three texts in a quantity Hold, and change them later | `qc:incoming:count` + PO category `read` and `receive` keys | as above | planned |
| QC reader | Read the texts and their history; print the BA and the inspection form | `qc:incoming:read` + PO category `read` key | as above | planned |

No new key. The role matrix is in `ui.md`.

## Scope

In scope:
- The three texts of a Hold: request fields, two change endpoints, history, screen, and BA print.
- The print "Pemeriksaan Barang Datang" of one lot, built from the Incoming detail.
- The label "Catatan" of Cek Kualitas.

Out of scope:
- The non-goals of Problem and impact.
- The inspection form in the "Laporan" menu of `Penyerahan`. No request asks for it.
- The label "Catatan (opsional)" of Keputusan Akhir. The user's answer covers Cek Kualitas only.

## Business rules

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | Part IV of a BA prints Akar Permasalahan, Tindakan Perbaikan, and Tindakan Pencegahan, each on its own line. An empty text prints as an empty ruled line | FRM-QC-11; user 2026-12-22 | print | planned |
| BR2 | QC types the three texts in ERP. All three are optional | user 2026-12-22 ("diketik di erp") | contract, service, form | planned |
| BR3 | The labels of the three fields have no "opsional" text | user 2026-12-22 ("hilangkan tulisan opsional di labelnya") | form | planned |
| BR4 | Part V is "Kesimpulan" and prints the Catatan of the quality check. Without one it prints two empty ruled lines | user 2026-12-22 | print | planned |
| BR5 | The inspection form shows the final result of a lot. A lot on Hold has a BA, not an inspection form | user 2026-12-22; the status legend of FRM-QC-02 has only Release and Reject | print, page | planned |
| BR6 | The three texts exist for a quality Hold and for a quantity Hold | user 2026-12-22 (round 1) | contract, service, form | planned |
| BR7 | QC can type the three texts in the Hold form, and can add or change them later in "Tindak Lanjut Hold" | user 2026-12-22 (round 1); SAP quality notification | service, form | planned |
| BR8 | The three texts are locked while the Hold has an active signed BA file. QC deletes that file first to change them, while the Hold is open | user 2026-12-22 (round 1) | service, form | planned |
| BR9 | The three texts are locked after the Hold ended, also when they are empty. A correction that opens the Hold again also opens its texts, while no signed BA file is active | user 2026-12-22 (round 1; the reopened Hold: DESIGN review) | service, form | planned |
| BR10 | Part V "Kesimpulan" of a quantity BA prints the note that the server computes from the boxes | user 2026-12-22 (round 1) | print | planned |
| BR11 | The inspection form is a new print. Laporan Kualitas and Laporan Kuantitas stay as they are | user 2026-12-22 (round 1) | print, page | planned |
| BR12 | The inspection form of a lot prints after its final result: a saved Keputusan Akhir (status RELEASE, or REJECT when the whole lot is ISSUE), or "Tolak seluruh lot" (status REJECT). Before that, and while the lot is on Hold, the menu does not offer it | user 2026-12-22 (round 2) | page, print | planned |
| BR13 | One inspection form covers one lot | user 2026-12-22 (round 2); the filled FRM-QC-02 | print | planned |
| BR14 | "✓" means passed (Release) and "x" means not OK (Reject), as the legend of the form says. Status follows the final result of the lot | user 2026-12-22 (round 2); FRM-QC-02 | print | planned |
| BR15 | Jumlah, Uji Khusus, and Uji Fisik/Visual follow the outcome of their check. A Release prints "✓", also a Release with a typed reason at or above Re | user 2026-12-22 (round 2: "centang itu dinyatakan lolos uji(release)"); the case at or above Re: A1; the mark follows the test and not the final quantities: user 2026-12-22, DESIGN review | print | planned |
| BR16 | A test that QC did not do prints "-" in its result, Level, Qty, Ac, and Re | the filled FRM-QC-02 (Uji Khusus) | print | planned |
| BR17 | After a correction of the final result, the form is not offered until the lot has a new final result | follows BR12 | page | planned |
| BR18 | A change of the three texts needs the keys of the signed BA upload: `qc:incoming:decide` for a quality Hold, `qc:incoming:count` with the PO category `receive` key for a quantity Hold. The answer is the Incoming, so the PO category `read` key is needed too | `attachment.service.ts` `authorizeOwner`; A3, user 2026-12-22 | route, service | planned |
| BR19 | Each change of the three texts is stored with the account, the time, and the old and new text. The lot history shows the 20 newest changes of the lot | S02; final-decision BR45 | service, page | planned |
| BR20 | Each text has at most 2.000 characters, as the Catatan of the check | `StockNotesSchema`; A4, user 2026-12-22 | contract | planned |
| BR21 | The note field of Cek Kualitas has the label "Catatan", without "opsional". It stays optional | user 2026-12-22 (design) | form | planned |

## Acceptance criteria

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1, BR2 | Given an open quality Hold with the three texts "Segel box rusak", "Sortir ulang", and "Ganti lakban", when QC prints the BA, then part IV shows each text beside its label | Incoming | FE logic test + QA black box |
| AC2 | BR1, BR2 | Given a Hold where only Tindakan Perbaikan is filled, when QC prints the BA, then Akar Permasalahan and Tindakan Pencegahan print as empty ruled lines | Incoming | FE logic test |
| AC3 | BR2 | Given a Hold form with the three texts empty, when QC saves, then the Hold is saved | Incoming | API test |
| AC4 | BR3 | Given the Hold form, then the labels are exactly "Akar Permasalahan", "Tindakan Perbaikan", and "Tindakan Pencegahan" | Incoming | FE UI test |
| AC5 | BR4 | Given a quality Hold with the Catatan "Menunggu supplier", when QC prints the BA, then part V "Kesimpulan" shows it. Without a Catatan, part V shows two empty ruled lines | Incoming | FE logic test |
| AC6 | BR6, BR10 | Given a quantity Hold with a computed box note, when QC prints the BA, then part IV shows the three texts and part V shows that note | Incoming | API test + FE logic test |
| AC7 | BR7 | Given an open Hold saved without the texts, when QC fills them in "Tindak Lanjut Hold" and saves, then the next BA print shows them, and the BA number and held quantity are unchanged | Incoming | API test + FE UI test |
| AC8 | BR8 | Given an open Hold with one signed BA file, when a change of the texts is sent, then it is refused and nothing changes. After QC deletes the file, the same change works | Incoming | API test + FE UI test |
| AC9 | BR9 | Given a Hold that ended with a Release, when a change of its texts is sent, then it is refused | Incoming | API test |
| AC10 | BR11 | Given a released lot with an inspection form, then its Laporan Kualitas and Laporan Kuantitas still print as before. A lot that was rejected as a whole has its Laporan Kuantitas and no Laporan Kualitas, as before | Incoming | FE UI test |
| AC11 | BR5, BR12 | Given a lot with both checks on Release and no Keputusan Akhir, then the menu has no inspection form. After Keputusan Akhir is saved, it has one | Incoming | FE UI test |
| AC12 | BR5, BR12 | Given a lot on Hold, then the menu has the BA and no inspection form | Incoming | FE UI test |
| AC13 | BR12, BR14 | Given a lot that "Tolak seluruh lot" rejected, when QC prints the form, then Status shows "x" | Incoming | FE logic test |
| AC14 | BR13 | Given an Incoming with two released lots, when QC prints the form of one, then only that lot, its quantity, and its sampling numbers are on it | Incoming | FE logic test |
| AC15 | BR15 | Given a visual test of 315 units with Ac 21, Re 22, and 25 issues that was released with a reason, when QC prints the form, then Uji Fisik/Visual and Status show "✓" | Incoming | FE logic test |
| AC16 | BR16 | Given a lot without a special test, when QC prints the form, then Uji Khusus shows "-" for the result, Level, Qty, Ac, and Re | Incoming | FE logic test |
| AC17 | BR17 | Given a released lot with the form, when its Keputusan Akhir is corrected, then the menu no longer offers the form | Incoming | FE UI test |
| AC18 | BR18 | Given an account without `qc:incoming:decide`, when it sends a change of the texts of a quality Hold, then the answer is 403 and nothing changes | - | API test |
| AC19 | BR19 | Given a text changed from "A" to "B", then the lot history shows both, the account, and the time | Incoming | API test + FE UI test |
| AC20 | BR20 | Given a text of 2.001 characters, when QC saves, then it is refused with a message at that field | Incoming | API test + FE UI test |
| AC21 | BR21 | Given Cek Kualitas, then the note field has the label "Catatan", and a check without a note is saved | Incoming | FE UI test |
| AC22 | BR12, BR17 | Given an older lot with GOOD 600 and an undecided rest of 400, then the menu has no inspection form, also after a correction of a part of the lot | Incoming | FE UI test |
| AC23 | BR15, BR16 | Given a released KG lot without a sampling plan, when QC prints the form, then Uji Fisik/Visual shows "✓", and its Level, Qty, Ac, and Re show "-" | Incoming | FE logic test |
| AC24 | BR15 | Given a released lot with GOOD 80 and ISSUE 20, when QC prints the form, then Jumlah, Uji Fisik/Visual, and Status show "✓" | Incoming | FE logic test |
| AC25 | BR7 | Given two accounts that opened the panel, when A saved Akar Permasalahan and B then saves Tindakan Pencegahan, then B gets the new Akar Permasalahan in the panel, keeps the own text, and saves again without losing A's text | Incoming | API test + FE UI test |
| AC26 | BR8 | Given an open "Unggah BA" of Incoming or of Penyerahan, and a change of the texts by another account, when QC sends the file, then the upload is refused, and the message asks for a new print of the BA | Incoming, Penyerahan | FE logic test |
| AC27 | BR19 | Given a lot with a quality Hold and a quantity Hold whose texts changed in turn more than 20 times, then the lot history shows the 20 newest changes, each with its right old text | Incoming | API test |
| AC28 | BR14, BR15 | Given a check that was released with a reason, and a Keputusan Akhir that makes the whole lot ISSUE, when QC prints the form, then Uji Fisik/Visual shows "✓" and Status shows "x" | Incoming | FE logic test |
| AC29 | BR8, BR9 | Given a Hold that a Release ended, when a correction of that Release makes the Hold the newest active check again, then a change of its texts works again. With an active signed BA file, or when the correction saved a new count, the change is refused | Incoming | API test |
| AC30 | BR14 | Given an older lot with GOOD 600 from an earlier decision, and a final decision that rejects the rest of 400, when QC prints the form, then Status shows "✓" | Incoming | FE logic test |

QA scope: report needed: black box AC1–AC30, white box BR1–BR21.

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Locked text | A direct request changes the texts of a Hold with a signed BA, or of an ended Hold | Refused, nothing changes | BR8, BR9 | API test | planned |
| AB2 | Race with the signature or a correction | A text change runs at the same time as a signed BA upload, or as a correction of the Hold or of the receive | One order wins; no text changes after the file is active or the Hold ended | BR8, BR9, D14 | API test, parallel | planned |
| AB3 | Stale screen | Two accounts change the texts from the same version | The second is refused and must reload | D14 | API test | planned |
| AB4 | Cross-scope write | An account without the PO category key, or a Hold slug of another Incoming | 403 or 404 as the BA upload answers; nothing changes | BR18, S05 | API test | planned |
| AB5 | Markup in a text | A text holds `<script>` | The print shows it as plain text | FS03 | FE logic test | planned |
| AB6 | Double submit | The same change is sent twice, also in parallel or after a lost answer | One revision; the second answer is the first result. The same key with other texts, for another Hold, or for another Incoming gets 409. Another account has its own key space. A replay after the account lost its key gets 403 | S11, S05 | API test | planned |

## SOP decisions

| Topic | Decision | Rule |
|---|---|---|
| Place of the texts | An append-only table of revisions. The saved check never changes | S13, D11, D13 |
| Change endpoint | One endpoint per kind of Hold, because the permission keys differ and each route names its own key. The owner must belong to the Incoming of the path | S01, S05 |
| Check under the lock | Newest active check, no correction of the Hold or of its receive, no active signed BA file, and lot version are read under the Incoming and lot locks, which the BA upload also takes | D14, D12 |
| Wrong state | 400 `QC_STATE_INVALID` for an ended Hold, as the other QC commands. The signed file lock is a 409 | D12; deviation kept from final-decision |
| Key and first answer | On the audit event of the change, in the same transaction. Scope, hash, and replay order: `flow.md` | S11, S02 |
| Lost answer | The panel uses the shared outcome states, as "Unggah BA" (`ui.md` → States) | FS10, FS12 |
| Migration | Forward-only after the first revision, because the rows are the history of BR19 | D11, S17 |
| Contract | Optional fields only. A request without `hold_action` keeps its hash | H06, H01 |
| History size | The 20 newest changes per lot, in one query | S22, D09 |
| Inspection form | A web print from the detail response. No endpoint, so no new read right | S05 |
| Print text | Every value is escaped, also the three texts | FS03 |
| Print page | A4 portrait, as the paper form, the BA, and the arrival document. DS-P01 names landscape for table reports | DS-P01; existing `orientation` option |
| Print table header | An optional group label per column in the shared document print. A print without it does not change | `AGENTS.md` → Coding guidelines 3 |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | user 2026-12-22; the forms |
| C2 | Actors, permissions, scope | Clear | BR18 (A3) |
| C3 | Scope and non-goals | Clear | Problem and impact; round 1 |
| C4 | Rules and examples | Clear | BR1–BR21, AC1–AC30 |
| C5 | Data, lifecycle, delete strategy | Clear | BR7–BR9, BR19; no delete |
| C6 | States and transitions | Clear | BR8, BR9, BR12, BR17 |
| C7 | UX flow and list mode | Clear | BR7, BR12; no new list |
| C8 | Edge, failure, and abuse cases | Clear | AB1–AB6 |
| C9 | Integrations and background work | N/A | no job, sheet, or integration endpoint changes |
| C10 | Non-functional, privacy, compliance | Clear | BR19, BR20; no stock or money |
| C11 | Impact on modules and the contract | Clear | Codebase findings; `incoming.schema.ts` and the Hold requests change |
| C12 | Terminology | Clear | the labels of FRM-QC-11 and FRM-QC-02 |
| C13 | Completion signal | Clear | AC1–AC30, AB1–AB6 |

## Clarifications

### Session 2026-12-22

- Q: How are the three texts of part IV filled? → A: typed in ERP; optional, without "opsional" in the label (user)
- Q: Where does the Catatan of the check print? → A: V. Kesimpulan (user)
- Q: When does FRM-QC-02 print? → A: as a final result, for goods that are not on Hold (user; the form confirms it)
- Q: When can QC fill the three texts? → A: at the Hold and later, in "Tindak Lanjut Hold" (user, round 1)
- Q: Until when can they change? → A: until a signed BA file exists, or the Hold ends (user, round 1)
- Q: Do they apply to the quantity BA? → A: yes; its Kesimpulan stays the computed box note (user, round 1)
- Q: Does FRM-QC-02 replace Laporan Kualitas? → A: no, both stay (user, round 1)
- Q: When does the inspection form print? → A: after the final result; a rejected lot gets one with "x" (user, round 2)
- Q: One form per lot or per arrival? → A: per lot (user, round 2)
- Q: What do "✓" and "x" mean per column? → A: as the legend says: "✓" is passed (Release), "x" is not OK (user, round 2)
- Q: Run shape? → A: pipeline (user, round 2)
- A1: a check released with a reason at or above Re prints "✓" → BR15 (confirmed by the user, 2026-12-22)
- A2: in a lot that was rejected as a whole, a test at or above its Re prints "x". When no test reached its Re, Uji Fisik/Visual prints "x" (confirmed by the user, 2026-12-22)
- A3: the accounts that upload a signed BA also change the three texts → BR18 (confirmed by the user, 2026-12-22)
- A4: each text has at most 2.000 characters → BR20 (confirmed by the user, 2026-12-22)
- A5: the three signature boxes of the form print without a role or a name, as on the paper (confirmed by the user, 2026-12-22)
- Q: Which base branch? → A: `staging`; the build starts after the back-merge of #1027 and #1037 (user)
- Q: Where does QC change the texts of a saved Hold? → A: "Ubah" in the Berita Acara section opens a side panel with its own Simpan (user, design)
- Q: Does "Catatan (opsional)" of Cek Kualitas also lose "opsional"? → A: yes → BR21 (user, design)
- Q: Doc reviewer? → A: codex `gpt-6.3-astra`, effort high (user)
- Q: GitHub issues and milestone? → A: no (user)
- Q: Which mark does Uji Fisik/Visual get when the check was released and Keputusan Akhir makes the whole lot ISSUE? → A: "harusnya otomatis kan mengikuti hasil ujinya?": the mark follows the check, so "✓"; Status shows "x" (user, DESIGN review; A2 stays for "Tolak seluruh lot")
- Q: Can the texts change again when a correction opens the Hold again? → A: yes, while no signed BA file is active → BR9 (user, DESIGN review)
- ASSUMPTION: the legend of the form prints "x = Tidak OK / Tidak Lolos" in place of "(Reject)", because final-decision BR30 forbids that word in QC prints; the start bundle shows it
- ASSUMPTION: after "Cek lagi", a new Hold starts with empty texts, as its Catatan does; the start bundle shows it

## Ready

Ready: 2026-12-22, user (SA: Kujangga) — the Definition of Ready holds (`feature-discovery` step 7).

SA hand-off, 2026-12-22 (SA executor: this session, Claude Opus 5.6): self-review part A done. Open questions for `ARC`: none.
