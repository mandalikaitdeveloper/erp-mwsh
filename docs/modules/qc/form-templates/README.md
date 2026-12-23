# QC form templates (Berita Acara texts and the inspection form)

Status: implemented ([docs/plans/2026-12-22-qc-hold-texts-and-inspection-form.md](../../../plans/2026-12-22-qc-hold-texts-and-inspection-form.md))
Owner modules: backend `apps/api/src/modules/application/qc/incoming/`, contract `packages/shared/src/qc/incoming/`, frontend `apps/web/src/features/qc/incoming/`
Base path: `/api/app/qc/incoming`
Plans: [2026-12-22-qc-hold-texts-and-inspection-form](../../../plans/2026-12-22-qc-hold-texts-and-inspection-form.md)
Builds on: [final-decision](../final-decision/README.md) (S4), [lot-inspection](../lot-inspection/README.md) (S2), [special-test](../special-test/README.md). Their rules stay, except the rows of "Rules that this change replaces".

## Purpose

QC holds a lot with a Berita Acara (BA, form FRM-QC-11) and records an inspection on form FRM-QC-02. ERP prints the BA without the
root cause, the corrective action, and the preventive action, and it has no print of FRM-QC-02. This change lets QC type the BA texts
in ERP, puts them in the parts of the paper form, and adds the inspection form as a print of one lot.

## Problem and impact

- Problem: part IV of the BA print has two empty lines, and "Akar Masalah" is joined with "Kesimpulan" in part V. QC writes these texts by
  hand, so ERP does not hold them.
- Problem: QC fills FRM-QC-02 by hand, although ERP holds its data.
- Problem: the marks "√" and "x" of FRM-QC-02 do not show a lot on Hold, a part that failed, or a Release above the limit.
- Who: QC staff (write the texts), Kepala QC (completes them and decides the lot), Purchasing (uses the BA for a supplier claim).
- Outcome: QC types four texts per Hold, the BA prints them, and one click prints the inspection form of a lot.
- Success signal: AC1–AC29 and AB1–AB8 pass.
- Non-goals:
  - Company name, logo, form number, revision, or effective date in a print (user 2026-12-22, "ga dulu"; `AGENTS.md` → Project).
  - A supplier account that types its own answer.
  - An approval step, a due date, or a follow-up task for the corrective action.
  - A change of FRM-QC-01, FRM-QC-10, Laporan Kuantitas, Laporan Kualitas, or Label QC.
  - "Sortir 100%" and "Hitung 100%" (branch `feature/qc-full-sorting`).
- Affected: module `qc` (Hold of both checks, BA section, lot history, prints), `@erp/shared` `qc/incoming`.

## Codebase findings

Read on `origin/main` `63743280d`. Development data: not read. CodeGraph: no index in this worktree, text search used.

- Exists: `baForm` builds the parts that both BA share (`apps/web/src/features/qc/incoming/prints/lot-document.ts:52`). Part IV has two
  empty lines. Part V "Akar Masalah dan Kesimpulan" prints the note of the check.
- Exists: a quality Hold is a `QCDecision` with a typed `notes` (`apps/api/prisma/schema.prisma:3592`). A quantity Hold is a `QCCount`
  (`schema.prisma:3509`). Its note is computed from the boxes (`packages/shared/src/qc/incoming/count-calculation.ts`).
- Exists: `LotBaSection` shows the BA of a Hold in both follow-ups (`components/lot-ba-section.tsx:26`, used by `decision-hold-panel.tsx:46`
  and `count-hold-panel.tsx:36`).
- Exists: the signed BA. An upload needs `qc:incoming:decide` for a quality Hold, or `qc:incoming:count` with the PO category `receive`
  key for a quantity Hold (`attachment.service.ts:120`). An upload still works after the Hold ended.
  It is refused only after a correction (`:191`). A delete works only while the Hold is open (`:197`).
- Exists: `lotSteps` gives the state of both checks and of the final decision
  (`packages/shared/src/qc/incoming/final-decision-calculation.ts:23`).
- Exists: `LotDocumentsMenu` lists the documents of a lot, with `qc:incoming:read` and the PO category `read` key (`use.lot-print.ts:12`).
- Exists: the document print has one header row per table and three signature boxes per row (`apps/web/src/lib/utils/print-report.ts:395`, `:429`).
- Not found: a column, a field, or an endpoint for the four texts; an endpoint that changes a saved Hold; a print of FRM-QC-02.
- Reuse: `storedReplay` and `settleMutation` (`apps/api/src/modules/application/qc/incoming/internal/incoming-lock.shared.ts:127`, `:145`),
  `lockLotsWithIncomings`, `qcRequestHash`, `qcScope`, and `writeAuditEvents` (`qc/internal/qc.shared.ts:194`, `:438`); `useLotCommandRecovery`
  (`use.lot-command-recovery.ts:33`); `baForm` (`prints/lot-document.ts:52`), `renderDocumentPrintHtml` (`print-report.ts:470`);
  `activeDecisions` and `summarizeLotDecisions` (`decision-calculation.ts:95`, `:131`).
- Affected: the upload hook takes the newest loaded lot version at the send (`use.ba-upload.ts:82`), so a refresh behind an open dialog
  hides a change. The page Penyerahan shares the hook and the BA print (`penyerahan/use.penyerahan.ts:36`, `:116`) → BR6.
- Affected: the request log stores JSON bodies, except the paths of `OMIT_BODY` (`apps/api/src/app.ts:77`) → S03.
- Affected: a corrected receipt leaves a quantity Hold not corrected, and the menu "Dokumen" hides (`lot-documents-menu.tsx:34`) → BR8.
- Recommendation: append-only revisions with the command pattern of the supplier batch, one server result for the inspection form, and
  prints on the existing builder. No saved check gets an update path.
- Affected: draft PR #1068 into `staging` built the same feature on the item model. The user had it closed and deleted on 2026-12-22. Its
  code was not merged and is not reused ("buat ulang").
- Affected: [full-inspection](../full-inspection/README.md) prints its action in "Tindakan Perbaikan" of the same BA (BR3).
- Practice: the correction of a nonconforming output (ISO 9001:2015 clause 8.7) is separate from the corrective action that removes its
  cause (clause 10.2). Secondary source: <https://www.isms.online/iso-9001/clause-8-7-control-of-nonconforming-outputs>.
- Practice: the supplier finds the root cause of a nonconformance in its goods, and the buyer verifies the answer. Source:
  <https://www.ebad.com/wp-content/uploads/2020/06/Supplier-Corrective-Action-Form-SCAR-Instructions.pdf>.

Weak points (told to the user):

- W1: the root cause is often unknown at the Hold. A required field would collect guesses → BR2, BR5.
- W2: a text that changes after the signature makes ERP differ from the paper → BR6.
- W3: while a Hold is ended, its signed BA file cannot be deleted, so its lock stays → BR6.
- W4: `staging` differs from `main` in the QC module, so the back-merge of this change needs work there (accepted by the user 2026-12-22).

## Actors and permissions

No new permission key. Every row also needs the PO category `read` key.

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| QC staff, Kepala QC | Type and change the texts of a quality Hold | `qc:incoming:decide` | PO categories of the role | implemented |
| QC staff, Kepala QC | Type and change the texts of a quantity Hold | `qc:incoming:count` + PO category `receive` | PO categories of the role | implemented |
| QC reader | Read the texts and their history; print the BA and the inspection form | `qc:incoming:read` | PO categories of the role | implemented |

## Business rules

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | A Hold has four texts: Akar Permasalahan, Tindakan Perbaikan, Tindakan Pencegahan, and Kesimpulan. They exist for a quality Hold and for a quantity Hold | user 2026-12-22; FRM-QC-11 | contract, service, form | implemented |
| BR2 | All four texts are optional. A Hold is saved and its BA prints without them | user 2026-12-22 ("ya tapi opsional kan?") | contract, service, form | implemented |
| BR3 | Part IV of the BA prints Akar Permasalahan, Tindakan Perbaikan, and Tindakan Pencegahan, each on its own line. An empty Tindakan Perbaikan prints the full inspection that QC chose in the check, "Sortir 100%" or "Hitung 100%"; a move by Kepala QC does not print (full-inspection BR12). Another empty text prints as an empty ruled line | FRM-QC-11; user 2026-12-22 (full-inspection) | print | implemented |
| BR4 | Part V of the BA is "Kesimpulan". It prints the text Kesimpulan. When that is empty, it prints the note of the check, and without a note two empty ruled lines | user 2026-12-22 (round 1) | print | implemented |
| BR5 | QC types and changes the texts in the Berita Acara section after the Hold is saved | user 2026-12-22 ("ya", staff and Kepala QC) | service, form | implemented |
| BR6 | The texts are locked while the Hold has an active signed BA file. The upload form says so before the upload. An upload is refused when the lot changed after the upload form opened | user 2026-12-22 ("oke") | service, form | implemented |
| BR7 | The end of the Hold does not lock the texts. Without an active signed BA file they can change after the lot was decided | user 2026-12-22 (round 1) | service, form | implemented |
| BR8 | The texts of a corrected Hold, or of a Hold whose receipt was corrected, never change. Its BA has the watermark "DIBATALKAN" | the signed BA upload (`isClosedUnderLock`) | service, form | implemented |
| BR9 | A change of the texts needs the keys of the signed BA upload | `attachment.service.ts` `authorizeOwner`; user 2026-12-22 (staff and Kepala QC) | route, service | implemented |
| BR10 | Each change is stored with the account, the time, and the old and new texts. The lot history shows the 20 newest changes | S02; final-decision BR45 | service, page | implemented |
| BR11 | Each text has at most 2.000 characters | `qc_decisions.notes`; ASSUMPTION A1 | contract, DB constraint | implemented |
| BR12 | The inspection form "Pemeriksaan Barang Datang" is a print of one lot in the layout of FRM-QC-02 | user 2026-12-22 (round 1) | print, page | implemented |
| BR13 | The form can print once the lot has one active Cek Kuantitas or Cek Kualitas, also on Hold and before the final decision | user 2026-12-22 ("aman") | page | implemented |
| BR14 | The form prints words and numbers, not "√" and "x". It has no legend line | user 2026-12-22 ("perlu diiterasi lagi"; "aman") | print | implemented |
| BR15 | Jumlah prints "Sesuai", "Kurang <n>", or "Lebih <n>" of the last count against the received quantity. A count on Hold adds "HOLD" | user 2026-12-22 ("aman") | print | implemented |
| BR16 | A test prints "Lolos" when its Jumlah cacat is below its Re, else "Melebihi batas", with the Jumlah cacat, n, Ac, and Re. Uji Khusus prints one line per test with its name | user 2026-12-22 ("aman"); special-test BR9 | print | implemented |
| BR17 | A visual check without a sampling plan prints "Diperiksa" with its Jumlah cacat, without Ac and Re | final-decision; lots in KG have no plan | print | implemented |
| BR18 | A check without an active result prints "Belum diperiksa". A lot whose quality check has no special test prints "-" in Uji Khusus | user 2026-12-22 ("aman"); the filled FRM-QC-02 | print | implemented |
| BR19 | Status prints one value, the first that applies: a decided lot "ISSUE", "RELEASE SEBAGIAN", or "RELEASE"; a released count of 0 "ISSUE" (A6); a check on Hold "HOLD"; both checks done "MENUNGGU KEPUTUSAN RILIS"; else "BELUM SELESAI" | user 2026-12-22 ("aman") | print | implemented |
| BR20 | "RELEASE SEBAGIAN" is a decided lot with Good and with a quality issue, and it prints both quantities. A shortage of the count and the samples do not make it partial | user 2026-12-22 ("aman"); the shortage: ASSUMPTION A2 | print | implemented |
| BR21 | The prints say "ISSUE", never "REJECT" | final-decision BR30 (user 2026-12-17) | print | implemented |
| BR22 | Catatan of the form prints the BA numbers of the active Holds, the typed reason of a Release, and the notes of the checks | user 2026-12-22 ("aman") | print | implemented |
| BR23 | The signature boxes of the form are "Dibuat oleh", "Disetujui oleh", and "Diverifikasi oleh", without a role or a name | FRM-QC-02 | print | implemented |
| BR24 | A correction changes the form: it prints the active checks only. Laporan Kualitas and Laporan Kuantitas do not change | final-decision BR12; ASSUMPTION A3 | print | implemented |

### Rules that this change replaces

| Rule | Change |
|---|---|
| BA layout in [final-decision ui.md](../final-decision/ui.md) → Prints (user 2026-12-19) | Part IV gets Akar Permasalahan and the typed texts. Part V is Kesimpulan only (BR3, BR4) |

## Acceptance criteria

`Pcs` lots, unless the row says otherwise.

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1, BR3 | Given a quality Hold with "Segel box rusak", "Sortir ulang", and "Ganti lakban", when QC prints the BA, then part IV shows the three texts at their labels | `/qc/incoming/$slug` | FE logic test + QA black box |
| AC2 | BR1, BR5 | Given a quantity Hold, when QC saves the four texts, then the next BA print shows them, and the BA number and the held quantity stay | `/qc/incoming/$slug` | API test + FE UI test |
| AC3 | BR2, BR3 | Given a Hold without texts, when QC prints the BA, then it prints with three empty ruled lines in part IV | `/qc/incoming/$slug` | FE logic test |
| AC4 | BR4 | Given a Hold with the note "Menunggu supplier" and an empty Kesimpulan, then part V shows "Menunggu supplier". After QC types "Barang diretur", part V shows only "Barang diretur" | `/qc/incoming/$slug` | FE logic test |
| AC5 | BR4 | Given a Hold without a note and without a Kesimpulan, then part V shows two empty ruled lines | `/qc/incoming/$slug` | FE logic test |
| AC6 | BR6 | Given an open Hold with a signed BA file, when a change of the texts is sent, then it is refused and nothing changes. After QC deletes the file, the change works | `/qc/incoming/$slug` | API test + FE UI test |
| AC7 | BR6 | Given a Hold without a signed file, when QC opens "Unggah BA", then the dialog says that the upload locks the texts | `/qc/incoming/$slug` | FE UI test |
| AC8 | BR7 | Given a Hold that ended with a Release, without a signed BA file, when QC saves Akar Permasalahan, then it is stored, and the lot status and stock stay | `/qc/incoming/$slug` | API test + FE UI test |
| AC9 | BR7, BR6 | Given the Hold of AC8 with a signed BA file, when a change is sent, then it is refused | `/qc/incoming/$slug` | API test |
| AC10 | BR8 | Given a corrected Hold, when a change is sent, then it is refused, and the page offers no change | `/qc/incoming/$slug` | API test + FE UI test |
| AC11 | BR9 | Given an account without `qc:incoming:decide`, when it changes a quality Hold, then the answer is 403 | - | API test |
| AC12 | BR9 | Given an account with `qc:incoming:count` and without the PO category `receive` key, when it changes a quantity Hold, then the answer is 403 | - | API test |
| AC13 | BR10 | Given Akar Permasalahan changed from "A" to "B", then the lot history shows both, the account, and the time | `/qc/incoming/$slug` | API test + FE UI test |
| AC14 | BR11 | Given a text of 2.001 characters, when QC saves, then it is refused with a message at that field. 2.000 characters are saved | `/qc/incoming/$slug` | API test + FE UI test |
| AC15 | BR12 | Given an item with two lots, when QC prints the form of one lot, then only that lot, its batch, and its numbers are on it | `/qc/incoming/$slug` | FE logic test |
| AC16 | BR13, BR18, BR19 | Given a lot with a released count above 0 and no quality check, then the form prints with "Belum diperiksa" for both tests and Status "BELUM SELESAI" | `/qc/incoming/$slug` | FE logic test + FE UI test |
| AC17 | BR13 | Given a received lot without a count and without a quality check, then the menu has no inspection form | `/qc/incoming/$slug` | FE UI test |
| AC18 | BR14, BR16, BR18, BR19 | Given a lot of 52.000 with a count of 52.000, 12 issues in 315 units with Ac 21 / Re 22, no special test, and a final decision, then Jumlah shows "Sesuai", Uji Fisik/Visual shows "Lolos" and 12, Uji Khusus shows "-", and Status shows "RELEASE SEBAGIAN" with Good 51.988 and Issue 12. With 0 issues, Status shows "RELEASE" | `/qc/incoming/$slug` | FE logic test + QA black box |
| AC19 | BR15, BR20 | Given 52.000 received, 51.800 counted, and no quality issue, after the final decision, then Jumlah shows "Kurang 200" and Status shows "RELEASE" | `/qc/incoming/$slug` | FE logic test |
| AC20 | BR19, BR20 | Given 52.000 received and counted, and a final decision with a quality issue of 200, then Status shows "RELEASE SEBAGIAN" with Good 51.800 and Issue 200 | `/qc/incoming/$slug` | FE logic test |
| AC21 | BR16, BR22 | Given 25 issues in 315 units with Re 22, released with the reason "Disetujui marketing", after the final decision, then the test shows "Melebihi batas" and 25, Status shows "RELEASE SEBAGIAN" with Issue 25, and Catatan shows the reason | `/qc/incoming/$slug` | FE logic test |
| AC22 | BR16 | Given the special tests "Uji Bocor" (0 issues, n 13, Ac 0 / Re 1) and "Uji Dimensi" (1 issue, n 13, Ac 0 / Re 1), then Uji Khusus shows two lines: "Lolos" for the first and "Melebihi batas" for the second | `/qc/incoming/$slug` | FE logic test |
| AC23 | BR15, BR19, BR22 | Given a count on Hold with 200 missing, then Jumlah shows "Kurang 200" and "HOLD", Status shows "HOLD", and Catatan shows the BA number | `/qc/incoming/$slug` | FE logic test |
| AC24 | BR19, BR21 | Given both checks released with a count above 0 and no final decision, then Status shows "MENUNGGU KEPUTUSAN RILIS". Given a counted lot on a quality Hold, when Kepala QC chooses "Tolak seluruh lot", then Status shows "ISSUE", and the word "REJECT" is not on the print | `/qc/incoming/$slug` | FE logic test |
| AC25 | BR17 | Given a KG lot without a sampling plan and 0 issues, then Uji Fisik/Visual shows "Diperiksa" and 0, without Ac and Re | `/qc/incoming/$slug` | FE logic test |
| AC26 | BR23, BR24 | Given a lot with a released count, whose only quality check was corrected, then the form shows "Belum diperiksa" for it, three signature boxes without a role, and Laporan Kuantitas prints as before | `/qc/incoming/$slug` | FE logic test |
| AC27 | BR16, BR19 | Given an old lot that was decided without a stored sample, then Uji Fisik/Visual shows "Diperiksa" without numbers, Uji Khusus shows "-", and Status follows its Good and Issue | `/qc/incoming/$slug` | shared test |
| AC28 | BR19 | Given 1.000 received and a released count of 0, then Jumlah shows "Kurang 1.000" and Status shows "ISSUE" without Good and Issue quantities, with or without a quality check | `/qc/incoming/$slug` | shared test |
| AC29 | BR8, BR13 | Given a quantity Hold whose receipt was corrected, then "Dokumen" offers only its BA with "DIBATALKAN", and no change of the texts and no inspection form | `/qc/incoming/$slug` | FE UI test |

QA scope: report needed: black box AC1–AC29, white box BR1–BR24.

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Locked text | A direct request changes the texts of a Hold with a signed BA file, or of a corrected Hold | Refused, nothing changes | BR6, BR8 | API test | implemented |
| AB2 | Race with the signature | A change of the texts runs in parallel with a signed BA upload | One order wins; no text changes after the file is active | BR6, D14 | API test, held lock | implemented |
| AB3 | Stale screen | Two accounts change the texts from the same version | The second is refused and must load again; no text is lost silently | D14 | API test | implemented |
| AB4 | Cross-scope write | An account without the PO category key, or the slug of a Hold of another Incoming | 403 or 404; nothing changes | BR9, S05 | API test | implemented |
| AB5 | Markup in a text | `<script>` in (a) a BA text, (b) a check note or a test name | (a) Both BA prints and the history show it as plain text, and the inspection form does not hold it. (b) The inspection form shows it as plain text | FS03 | FE logic test + FE UI test | implemented |
| AB6 | Double submit | The same change is sent twice, also after a lost answer, a later lock, or a later correction | One change; the second answer is the first result. An account that lost its PO category key gets 403 | S11, S05 | API test | implemented |
| AB7 | Stale signature | The texts change while another account has "Unggah BA" open, and the page refreshes | The upload is refused, no file is stored, and the dialog closes with its files. Files stored before the refusal stay, and the page says how many. A new upload starts from a new opening and a new choice of files. A second change after that opening is refused again | BR6, D14 | API test + FE logic test | implemented |
| AB8 | Text in the logs | A change is sent, accepted, refused, or without a session | No request log and no activity log holds a text | S03, S26 | API test | implemented |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | user 2026-12-22; both paper forms |
| C2 | Actors, permissions, scope | Clear | user 2026-12-22; `attachment.service.ts` |
| C3 | Scope and non-goals | Clear | user 2026-12-22 |
| C4 | Rules and examples | Clear | BR1–BR24, AC1–AC29 |
| C5 | Data, lifecycle, delete strategy | Clear | BR6–BR10; the texts and their history are never deleted |
| C6 | States and transitions | Clear | BR6–BR8, BR19 |
| C7 | UX flow and list mode | Clear | BR5, BR13; no list screen changes |
| C8 | Edge, failure, and abuse cases | Clear | AB1–AB8 |
| C9 | Integrations and background work | N/A | no job, sheet, storage, or integration change |
| C10 | Non-functional, privacy, compliance | Clear | BR10, BR11; no money or stock change |
| C11 | Impact on modules and the contract | Clear | Codebase findings; additive fields in `@erp/shared` `qc/incoming` |
| C12 | Terminology | Clear | labels of FRM-QC-11 and FRM-QC-02; final-decision BR30 |
| C13 | Completion signal | Clear | AC1–AC29, AB1–AB8 |

## Clarifications

### Session 2026-12-22

- Q: Who fills the texts? → A: QC staff and Kepala QC (user)
- Q: Also for a quantity Hold? → A: yes, and optional (user)
- Q: When are the texts locked? → A: after the signed BA is uploaded (user)
- Q: Is FRM-QC-02 part of this work? → A: yes (user)
- Q: Company name and logo in the prints? → A: not now (user)
- Q: Where does Kesimpulan come from? → A: its own field, with the note of the check as the fallback (user)
- Q: Can the texts change after the lot was decided? → A: yes, until the signed BA is uploaded (user)
- Q: One FRM-QC-02 per lot or per arrival? → A: per lot (user)
- Q: "√" and "x" for a partial lot or a Hold? → A: the marks need a new design (user); words and numbers per BR14–BR20 (user, "aman")
- Q: Base and branch? → A: `main`, branch `feature/qc-ba-template`, written new, not ported from #1068 (user)
- Q: Run shape and roster? → A: pipeline; contract, backend, and frontend `claude:claude-opus-5-6`; doc and code reviewer
  `codex:gpt-6.3-astra` effort high, fallback `agy:gemini-4-neon-high`; finish push + draft PR + CI; GitHub tracking yes; all positions
  Kujangga (user)
- ASSUMPTION A1: each text has at most 2.000 characters → BR11
- ASSUMPTION A2: a shortage of the count alone is "RELEASE", not "RELEASE SEBAGIAN" → BR20
- ASSUMPTION A3: Laporan Kualitas and Laporan Kuantitas stay beside the new form → BR24
- ASSUMPTION A4: the Hold form itself gets no new field; QC fills the texts in the Berita Acara section after the save → BR5
- ASSUMPTION A5: Status says "ISSUE" where the proposal said "REJECT", because of final-decision BR30 → BR21
- Q: Status of a lot with a released count of 0 (A6)? → A: "ISSUE" (user, start bundle) → BR19, AC28
- Finding of the DESIGN review: ERP counts each visual defect as Issue, also below Re. So a lot with 12 defects in its sample prints
  "RELEASE SEBAGIAN", not "RELEASE" (BR20 unchanged; AC18 and AC21 corrected). Confirmed by the user in the start bundle

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| H06 | Two new endpoints, three optional response fields, and one optional upload field | stored results replay with the old shape |
| D11, S13 | The texts are append-only revisions, never updated or deleted | history of a posted QC document |
| D12, D14 | The change takes the Incoming and lot locks and raises the lot version, as the signed BA upload | AB2, AB3 |
| S05 | A missing PO category key answers 403, as the signed BA upload | BR9 |
| S11 | Keyed command; a replay returns the first result | AB6 |
| S02, S03 | The activity log names the BA number, not the texts. `OMIT_BODY` gets both PATCH paths | the history holds the texts |
| FA10 | The server computes the result of the inspection form | the client shows a business value, it does not compute one |
| S22 | Only the detail read returns the history (20 rows per lot) and the form result | a stored result stays small |
| A08 | The two lock rules of a Hold move to `qc/internal/` | two services use them |
| J02 | No job | one short transaction |
| DS-O05 | No unsaved-change question; a click outside does not close | ui.md U4 |

## Ready

Ready: 2026-12-22, user (SA: Kujangga) — the Definition of Ready holds, with 24 rules, 26 examples, and the assumptions A1–A5, which the
user saw at the Ready stop.

SA hand-off 2026-12-22: `ui.md` written (Screen flow, Elements, Permission matrix). Self-review part A: passed. Open questions for ARC:
none.

## Open questions

None.
