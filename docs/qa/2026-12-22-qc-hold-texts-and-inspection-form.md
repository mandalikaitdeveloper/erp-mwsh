# QA: qc-hold-texts-and-inspection-form

Date: 2026-12-23 · Branch: `feature/qc-ba-template` · Plan: [2026-12-22-qc-hold-texts-and-inspection-form](../plans/2026-12-22-qc-hold-texts-and-inspection-form.md)
Modules: [qc/form-templates](../modules/qc/form-templates/README.md)
Head commit: `7df38d89b` (code equal to `e2e462d44`; after it only the Postman collection and docs changed) · Base: `0369fc96a` · Team mode: team · QA holder: Kujangga
Result: PENDING (QA final review) · Sign-off: pending

Scope: black box AC1–AC29, AB1–AB8, and the states of `ui.md`; white box BR1–BR24.

## Environment

- API and web: no running server. The evidence of each row is an automated test on the head commit. "As expected in the tests" means that
  this test passed; nobody did the steps by hand.
- Database: `flamboyan_qcht_contract_test` and its worker clones; test Redis `127.0.0.1:6380`. Never the production database.
- Accounts per role: each route test builds a token with an exact key set. No password, token, or cookie is in this report.
- **Browser check: not run.** It needs a yes of the user, and the user has not answered. The focus and the click path in a real
  browser are therefore not proved.
- Layout on paper: on 2026-12-22 the orchestrator printed five samples to PDF with headless Chrome from the print builders of `fe09de54a`
  (two BA) and `7619454ec` (three inspection forms), with sample data, and read each one. The files were opened for the user, who gave no
  verdict on them. The later change of the signature text has only its automated test.
- Checks on `e2e462d44`:
  - `backend-verify` (bun, prisma, migrate, conventions, arch, typecheck, shared, test, parity): exit 0. API 11,068 pass, 0 fail; shared
    2,785 pass, 0 fail. This run had an empty `PURCHASE_FRAGRANCE_PO_PREFIX` in `.env.test` and a temporary Redis on 6379: two tests
    outside this change need them.
  - `test:migration`: the first run, beside the UI tests, gave exit 1: two set-up steps timed out (`notifications-index-plans`, and
    "Purchase hardening"), in files outside this change. The full rerun alone gave exit 0: 743 pass, 3 skip, 0 fail.
  - `turbo run typecheck` for the API and the web app: exit 0. Web `check`: exit 0 (0 error, 3 warn; arch 11 pass).
  - Web `test:logic`: 5,522 pass, 0 fail. Web `test:ui`: 5,081 pass, 0 fail. Web `build`: exit 0. `verify-greps`: no hit.
  - `check:security` against the fetched `origin/main`: exit 0, PASS (126 changed files, 2 scopes).
  - Not run: `check:audit` (no dependency change).

## Black box

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB1 | AC1 | main | Print the BA of a quality Hold with the three texts | part IV has each text at its label | as expected in the tests | PASS | `apps/web/src/test/qc/incoming/ba-hold-print.test.ts:207` |
| BB2 | AC2 | main | Save the four texts of a quantity Hold, then print the BA | the texts are stored and printed; BA number, held quantity, and stock stay | as expected in the tests | PASS | `apps/api/src/test/qc/incoming/incoming.hold-action.test.ts:39`; `apps/web/src/test/qc/incoming/hold-action-dialog.test.tsx:71`; `apps/web/src/test/qc/incoming/ba-hold-print.test.ts:207`; `apps/web/src/test/qc/incoming/incoming-detail-ba.test.tsx:227` |
| BB3 | AC3 | boundary | Print the BA of a Hold without texts | three empty ruled lines in part IV | as expected in the tests | PASS | `apps/web/src/test/qc/incoming/ba-hold-print.test.ts:219` |
| BB4 | AC4 | main | Print with a note only, then with a Kesimpulan | part V has the note; then only the Kesimpulan | as expected in the tests | PASS | `apps/web/src/test/qc/incoming/ba-hold-print.test.ts:223` |
| BB5 | AC5 | boundary | Print without a note and without a Kesimpulan | two empty ruled lines in part V | as expected in the tests | PASS | `apps/web/src/test/qc/incoming/ba-hold-print.test.ts:219` |
| BB6 | AC6 | negative | Change the texts while a signed file is active; delete the files; change again | refused without a change; then saved | as expected in the tests | PASS | `apps/api/src/test/qc/incoming/incoming.hold-action.test.ts:116`; `apps/web/src/test/qc/incoming/lot-documents-menu.test.tsx:130` |
| BB7 | AC7 | state | Open "Unggah BA" on Incoming and on Penyerahan | the lock warning shows | as expected in the tests | PASS | `apps/web/src/test/qc/incoming/decision-ba-upload-dialog.test.tsx:188`; `apps/web/src/test/qc/penyerahan/penyerahan-ready.test.tsx:235` |
| BB8 | AC8 | main | Change the texts of a Hold that ended with a Release | stored; lot status and stock stay | as expected in the tests | PASS | `apps/api/src/test/qc/incoming/incoming.hold-action.test.ts:103`; `apps/web/src/test/qc/incoming/lot-documents-menu.test.tsx:139` |
| BB9 | AC9 | negative | The same with a signed BA file | refused; the page offers no change | as expected in the tests | PASS | `apps/api/src/test/qc/incoming/incoming.hold-action.test.ts:103`; `apps/web/src/test/qc/incoming/lot-documents-menu.test.tsx:147` |
| BB10 | AC10 | negative | Change the texts of a corrected Hold | refused; the page offers no change | as expected in the tests | PASS | `apps/api/src/test/qc/incoming/incoming.hold-action.test.ts:141`; `apps/web/src/test/qc/incoming/lot-documents-menu.test.tsx:154` |
| BB11 | AC11 | permission | PATCH of a quality Hold without `qc:incoming:decide`; without a token | 403; 401 | as expected in the tests | PASS | `apps/api/src/test/qc/incoming/incoming.hold-action.routes.test.ts:101` |
| BB12 | AC12 | permission | PATCH of a quantity Hold without the PO category `receive` key | 403 | as expected in the tests | PASS | `apps/api/src/test/qc/incoming/incoming.hold-action.routes.test.ts:101`; `apps/api/src/test/qc/incoming/incoming.hold-action.test.ts:244` |
| BB13 | AC13 | main | Change Akar Permasalahan from "A" to "B" and open Riwayat | both texts, the account, and the time | as expected in the tests | PASS | `apps/api/src/test/qc/incoming/incoming.hold-action-read.test.ts:106`; `apps/web/src/test/qc/incoming/incoming-count-history.test.tsx:105` |
| BB14 | AC14 | boundary | Save 2.000 and 2.001 characters | 2.000 saved; 2.001 refused with 422 and a message at the field | as expected in the tests | PASS | `apps/api/src/test/qc/incoming/incoming.hold-action.routes.test.ts:54`; `apps/api/src/test/qc/incoming/incoming.hold-action.routes.test.ts:114`; `apps/web/src/test/qc/incoming/hold-action-dialog.test.tsx:109`; `packages/shared/src/qc/incoming/incoming-hold-action.schema.test.ts:38` |
| BB15 | AC15 | main | Print the form of one of two lots | only that lot, its batch, and its numbers | as expected in the tests | PASS | `apps/web/src/test/qc/incoming/inspection-form-print.test.ts:77` |
| BB16 | AC16 | state | Print with a released count and no quality check | "Belum diperiksa" for both tests; "BELUM SELESAI" | as expected in the tests | PASS | `apps/api/src/test/qc/incoming/incoming.inspection-form.test.ts:94`; `apps/web/src/test/qc/incoming/inspection-form-print.test.ts:98`; `apps/web/src/test/qc/incoming/lot-documents-menu.test.tsx:186` |
| BB17 | AC17 | negative | Open the menu of a received lot without a check | no inspection form | as expected in the tests | PASS | `packages/shared/src/qc/incoming/inspection-form-calculation.test.ts:43`; `apps/web/src/test/qc/incoming/lot-documents-menu.test.tsx:198` |
| BB18 | AC18 | main | Print after the final decision with 12 issues, then with 0 | "Lolos" and 12, "RELEASE SEBAGIAN", Good 51.988, Issue 12; with 0 "RELEASE" | as expected in the tests | PASS | `apps/api/src/test/qc/incoming/incoming.inspection-form.test.ts:142`; `apps/web/src/test/qc/incoming/inspection-form-print.test.ts:141` |
| BB19 | AC19 | main | Print with 51.800 of 52.000 counted | "Kurang 200" and "RELEASE" | as expected in the tests | PASS | `packages/shared/src/qc/incoming/inspection-form-calculation.test.ts:194`; `apps/web/src/test/qc/incoming/inspection-form-print.test.ts:148` |
| BB20 | AC20 | main | Print with a quality issue of 200 | "RELEASE SEBAGIAN", Good 51.800, Issue 200 | as expected in the tests | PASS | `packages/shared/src/qc/incoming/inspection-form-calculation.test.ts:200`; `apps/web/src/test/qc/incoming/inspection-form-print.test.ts:152` |
| BB21 | AC21 | main | Print a release above the limit with a reason | "Melebihi batas", Issue 25, and the reason in Catatan | as expected in the tests | PASS | `apps/api/src/test/qc/incoming/incoming.inspection-form.test.ts:165`; `apps/web/src/test/qc/incoming/inspection-form-print.test.ts:156` |
| BB22 | AC22 | main | Print with two special tests | two lines: "Lolos", then "Melebihi batas" | as expected in the tests | PASS | `apps/api/src/test/qc/incoming/incoming.inspection-form.test.ts:177`; `apps/web/src/test/qc/incoming/inspection-form-print.test.ts:110` |
| BB23 | AC23 | state | Print a count on Hold with 200 missing | "Kurang 200" and "HOLD"; Status "HOLD"; the BA number | as expected in the tests | PASS | `packages/shared/src/qc/incoming/inspection-form-calculation.test.ts:93`; `apps/web/src/test/qc/incoming/inspection-form-print.test.ts:162` |
| BB24 | AC24 | state | Print before the final decision, and after "Tolak seluruh lot" | "MENUNGGU KEPUTUSAN RILIS"; "ISSUE"; no "REJECT" | as expected in the tests | PASS | `apps/api/src/test/qc/incoming/incoming.inspection-form.test.ts:196`; `apps/api/src/test/qc/incoming/incoming.inspection-form.test.ts:154`; `apps/web/src/test/qc/incoming/inspection-form-print.test.ts:168` |
| BB25 | AC25 | boundary | Print a KG lot without a sampling plan and 0 issues | "Diperiksa" and 0, without Ac and Re | as expected in the tests | PASS | `packages/shared/src/qc/incoming/inspection-form-calculation.test.ts:139`; `apps/web/src/test/qc/incoming/inspection-form-print.test.ts:121` |
| BB26 | AC26 | state | Correct the only quality check, then print | "Belum diperiksa"; three boxes without a role; Laporan Kuantitas as before | as expected in the tests | PASS | `apps/api/src/test/qc/incoming/incoming.inspection-form.test.ts:117`; `apps/web/src/test/qc/incoming/inspection-form-print.test.ts:126`; `apps/web/src/test/qc/incoming/inspection-form-print.test.ts:49` |
| BB27 | AC27 | boundary | Print an old lot without a stored sample | "Diperiksa" without numbers; Status follows Good and Issue | as expected in the tests | PASS | `packages/shared/src/qc/incoming/inspection-form-calculation.test.ts:177`; `apps/web/src/test/qc/incoming/inspection-form-print.test.ts:133` |
| BB28 | AC28 | boundary | Print a released count of 0, with and without a quality check | "Kurang 1.000" and "ISSUE" without quantities | as expected in the tests | PASS | `packages/shared/src/qc/incoming/inspection-form-calculation.test.ts:221`; `apps/web/src/test/qc/incoming/inspection-form-print.test.ts:173` |
| BB29 | AC29 | negative | Correct the receipt of a lot with a quantity Hold | only the BA with "DIBATALKAN"; no change and no form | as expected in the tests | PASS | `apps/api/src/test/qc/incoming/incoming.inspection-form.test.ts:128`; `apps/web/src/test/qc/incoming/ba-hold-print.test.ts:229`; `apps/web/src/test/qc/incoming/lot-documents-menu.test.tsx:160`; `apps/web/src/test/qc/incoming/lot-documents-menu.test.tsx:217` |
| BB30 | AB1 | negative | Direct request on a locked or a corrected Hold | refused, nothing changes | as expected in the tests | PASS | `apps/api/src/test/qc/incoming/incoming.hold-action.test.ts:116`; `apps/api/src/test/qc/incoming/incoming.hold-action.test.ts:141` |
| BB31 | AB2 | negative | Texts and signed upload in parallel, both orders | one order wins; no text changes after the file is active | as expected in the tests | PASS | `apps/api/src/test/qc/incoming/incoming.hold-action.race.test.ts:58`; `apps/api/src/test/qc/incoming/incoming.hold-action.race.test.ts:73` |
| BB32 | AB3 | negative | Two accounts save from one version | the second gets 409 and keeps the typed texts | as expected in the tests | PASS | `apps/api/src/test/qc/incoming/incoming.hold-action.routes.test.ts:148`; `apps/web/src/test/qc/incoming/hold-action-dialog.test.tsx:177` |
| BB33 | AB4 | permission | Missing PO category key; the Hold of another Incoming | 403; 404 | as expected in the tests | PASS | `apps/api/src/test/qc/incoming/incoming.hold-action.routes.test.ts:101`; `apps/api/src/test/qc/incoming/incoming.hold-action.routes.test.ts:136` |
| BB34 | AB5 | negative | `<script>` in a BA text, a note, and a test name | prints as plain text | as expected in the tests | PASS | `apps/web/src/test/qc/incoming/ba-hold-print.test.ts:237`; `apps/web/src/test/qc/incoming/inspection-form-print.test.ts:195`; `apps/web/src/test/qc/incoming/inspection-form-print.test.ts:188` |
| BB35 | AB6 | negative | Send one change twice, also after a lock and a correction | one change; the first result again | as expected in the tests | PASS | `apps/api/src/test/qc/incoming/incoming.hold-action.routes.test.ts:163`; `apps/api/src/test/qc/incoming/incoming.hold-action.race.test.ts:104`; `apps/api/src/test/qc/incoming/incoming.hold-action.routes.test.ts:188` |
| BB36 | AB7 | negative | Texts change while "Unggah BA" is open | refused, no file stored; a new opening is needed | as expected in the tests | PASS | `apps/api/src/test/qc/incoming/incoming.hold-action.race.test.ts:118`; `apps/web/src/test/qc/incoming/decision-ba-upload-dialog.test.tsx:194`; `apps/web/src/test/qc/incoming/decision-ba-upload-dialog.test.tsx:223`; `apps/web/src/test/qc/penyerahan/penyerahan-ready.test.tsx:315` |
| BB37 | AB8 | negative | Read the logs after each result of a change | no text in a log | as expected in the tests | PASS | `apps/api/src/test/qc/incoming/incoming.hold-action.routes.test.ts:212`; `apps/api/src/test/qc/incoming/incoming.hold-action.routes.test.ts:54` |
| BB38 | ui.md States | state | Loading, refused, lost, and failed reads of the page after a BA print or a save | the messages of `ui.md` → States; a refused read hides the detail | as expected in the tests | PASS | `apps/web/src/test/qc/incoming/hold-action-dialog.test.tsx:196`; `apps/web/src/test/qc/incoming/incoming-detail-ba.test.tsx:317`; `apps/web/src/test/qc/incoming/incoming-detail-ba.test.tsx:227` |
| BB39 | AB7 | negative | Upload a signed BA from a page of the release before this one: Hold with texts, Hold without texts | 409 with the reload message and no file; stored as before | as expected in the tests | PASS | `apps/api/src/test/qc/attachment/attachment.opening-version.test.ts:40`; `apps/api/src/test/qc/attachment/attachment.opening-version.test.ts:55`; `apps/api/src/test/qc/attachment/attachment.opening-version.test.ts:91` |
| BB40 | AC18, AC24 | state | Print FRM-QC-02 after a final decision whose page refresh is slow, or failed with 503 | the print has the decision | as expected in the tests | PASS | `apps/web/src/test/qc/incoming/incoming-detail-ba.test.tsx:430`; `apps/web/src/test/qc/incoming/incoming-detail-ba.test.tsx:440` |
| BB41 | ui.md States | state | Focus after a refused or unchanged save of the BA texts | on the message or the first invalid field | as expected in the tests | PASS | `apps/web/src/test/qc/incoming/hold-action-dialog.test.tsx:395`; `apps/web/src/test/qc/incoming/hold-action-dialog.test.tsx:409` |

## White box

| ID | BR / AC | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB1 | BR1 | `packages/shared/src/qc/incoming/incoming-hold-action.schema.ts:18`; `apps/api/src/modules/application/qc/incoming/incoming.hold-action.service.ts:48` | quality and quantity Hold; a Release and a Cek ulang are no Hold (404) | `apps/api/src/test/qc/incoming/incoming.hold-action-read.test.ts:47`; `apps/api/src/test/qc/incoming/incoming.hold-action.test.ts:183` | PASS | |
| WB2 | BR2 | `packages/shared/src/qc/incoming/incoming-hold-action.schema.ts:13` | null, blank, and typed text; a missing key | `packages/shared/src/qc/incoming/incoming-hold-action.schema.test.ts:28`; `apps/api/src/test/qc/incoming/incoming.hold-action.routes.test.ts:114` | PASS | |
| WB3 | BR3 | `apps/web/src/features/qc/incoming/prints/lot-document.ts:58` | typed text and empty ruled line per label | `apps/web/src/test/qc/incoming/ba-hold-print.test.ts:207`; `apps/web/src/test/qc/incoming/ba-hold-print.test.ts:219` | PASS | |
| WB4 | BR4 | `apps/web/src/features/qc/incoming/prints/lot-document.ts:66` | Kesimpulan, else the note, else two ruled lines | `apps/web/src/test/qc/incoming/ba-hold-print.test.ts:223`; `apps/web/src/test/qc/incoming/ba-hold-print.test.ts:219` | PASS | |
| WB5 | BR5 | `apps/api/src/modules/application/qc/incoming/incoming.hold-action.service.ts:65` | change after the Hold is saved, both openers | `apps/web/src/test/qc/incoming/hold-action-dialog.test.tsx:89`; `apps/api/src/test/qc/incoming/incoming.hold-action.test.ts:39` | PASS | |
| WB6 | BR6 | `apps/api/src/modules/application/qc/incoming/incoming.hold-action.service.ts:95`; `apps/api/src/modules/application/qc/incoming/incoming.hold-action.service.ts:114` | active file, deleted file, reopened Hold; the upload over a changed lot | `apps/api/src/test/qc/incoming/incoming.hold-action.test.ts:129`; `apps/api/src/test/qc/incoming/incoming.hold-action.race.test.ts:118` | PASS | |
| WB7 | BR7 | `apps/api/src/modules/application/qc/incoming/incoming.hold-action.service.ts:59` | an ended Hold, with and without a file | `apps/api/src/test/qc/incoming/incoming.hold-action.test.ts:103` | PASS | |
| WB8 | BR8 | `apps/api/src/modules/application/qc/incoming/incoming.hold-action.service.ts:93` | corrected Hold, corrected receipt, and both orders of the race | `apps/api/src/test/qc/incoming/incoming.hold-action.test.ts:141`; `apps/api/src/test/qc/incoming/incoming.hold-action.test.ts:154`; `apps/api/src/test/qc/incoming/incoming.hold-action.race.test.ts:83`; `apps/api/src/test/qc/incoming/incoming.hold-action.race.test.ts:93` | PASS | |
| WB9 | BR9 | `apps/api/src/modules/application/qc/incoming/incoming.route.ts:148`; `apps/api/src/modules/application/qc/incoming/incoming.route.ts:156`; `apps/api/src/modules/application/qc/incoming/incoming.hold-action.service.ts:92` | each key missing alone; also on a replay | `apps/api/src/test/qc/incoming/incoming.hold-action.routes.test.ts:101`; `apps/api/src/test/qc/incoming/incoming.hold-action.test.ts:244` | PASS | |
| WB10 | BR10 | `apps/api/src/modules/application/qc/incoming/internal/incoming-hold-action.shared.ts:66` | first revision, 20 per lot over many Holds, an earlier clock | `apps/api/src/test/qc/incoming/incoming.hold-action-read.test.ts:105`; `apps/api/src/test/qc/incoming/incoming.hold-action-read.test.ts:106`; `apps/web/src/test/qc/incoming/incoming-count-history.test.tsx:92` | PASS | |
| WB11 | BR11 | `packages/shared/src/qc/incoming/incoming-hold-action.schema.ts:8` | 2.000 and 2.001 after the trim; NUL | `packages/shared/src/qc/incoming/incoming-hold-action.schema.test.ts:38`; `apps/api/src/test/qc/incoming/incoming.hold-action.routes.test.ts:114` | PASS | |
| WB12 | BR12 | `apps/web/src/features/qc/incoming/prints/inspection-form-print.ts:60` | one lot, six columns | `apps/web/src/test/qc/incoming/inspection-form-print.test.ts:49`; `apps/web/src/test/qc/incoming/inspection-form-print.test.ts:77` | PASS | |
| WB13 | BR13 | `packages/shared/src/qc/incoming/inspection-form-calculation.ts:105`; `packages/shared/src/qc/incoming/inspection-form-calculation.ts:106` | no check, one check, corrected receipt | `packages/shared/src/qc/incoming/inspection-form-calculation.test.ts:43`; `apps/api/src/test/qc/incoming/incoming.inspection-form.test.ts:94`; `packages/shared/src/qc/incoming/inspection-form-calculation.test.ts:47` | PASS | |
| WB14 | BR14 | `apps/web/src/features/qc/incoming/prints/inspection-form-print.ts:14` | every status without a mark or a legend | `apps/web/src/test/qc/incoming/inspection-form-print.test.ts:90` | PASS | |
| WB15 | BR15 | `packages/shared/src/qc/incoming/inspection-form-calculation.ts:34` | match, short, over, Hold, Cek ulang | `packages/shared/src/qc/incoming/inspection-form-calculation.test.ts:76`; `packages/shared/src/qc/incoming/inspection-form-calculation.test.ts:80`; `apps/web/src/test/qc/incoming/inspection-form-print.test.ts:106`; `packages/shared/src/qc/incoming/inspection-form-calculation.test.ts:93` | PASS | |
| WB16 | BR16 | `packages/shared/src/qc/incoming/inspection-form-calculation.ts:43` | below Re, at and above Re, per test | `apps/api/src/test/qc/incoming/incoming.inspection-form.test.ts:142`; `apps/api/src/test/qc/incoming/incoming.inspection-form.test.ts:165`; `apps/api/src/test/qc/incoming/incoming.inspection-form.test.ts:177` | PASS | |
| WB17 | BR17 | `packages/shared/src/qc/incoming/inspection-form-calculation.ts:52` | no plan; no stored sample | `packages/shared/src/qc/incoming/inspection-form-calculation.test.ts:139`; `packages/shared/src/qc/incoming/inspection-form-calculation.test.ts:177` | PASS | |
| WB18 | BR18 | `packages/shared/src/qc/incoming/inspection-form-calculation.ts:48`; `apps/web/src/features/qc/incoming/prints/inspection-form-print.ts:40` | no active check; no special test | `packages/shared/src/qc/incoming/inspection-form-calculation.test.ts:111`; `apps/web/src/test/qc/incoming/inspection-form-print.test.ts:102`; `apps/web/src/test/qc/incoming/inspection-form-print.test.ts:133` | PASS | |
| WB19 | BR19 | `packages/shared/src/qc/incoming/inspection-form-calculation.ts:66` | each row of the table | `packages/shared/src/qc/incoming/inspection-form-calculation.test.ts:186`; `apps/web/src/test/qc/incoming/inspection-form-print.test.ts:140`; `packages/shared/src/qc/incoming/inspection-form-calculation.test.ts:221` | PASS | |
| WB20 | BR20 | `packages/shared/src/qc/incoming/inspection-form-calculation.ts:58`; `apps/web/src/features/qc/incoming/prints/inspection-form-print.ts:44` | quality issue, shortage, samples, warehouse receipt | `apps/api/src/test/qc/incoming/incoming.inspection-form.test.ts:221`; `packages/shared/src/qc/incoming/inspection-form-calculation.test.ts:194` | PASS | |
| WB21 | BR21 | `apps/web/src/features/qc/incoming/prints/inspection-form-print.ts:16` | every status | `apps/web/src/test/qc/incoming/inspection-form-print.test.ts:90`; `apps/api/src/test/qc/incoming/incoming.inspection-form.test.ts:196` | PASS | |
| WB22 | BR22 | `packages/shared/src/qc/incoming/inspection-form-calculation.ts:81`; `apps/web/src/features/qc/incoming/prints/inspection-form-print.ts:54` | numbers, reasons, notes, and none | `packages/shared/src/qc/incoming/inspection-form-calculation.test.ts:243`; `apps/web/src/test/qc/incoming/inspection-form-print.test.ts:179` | PASS | |
| WB23 | BR23 | `apps/web/src/features/qc/incoming/prints/inspection-form-print.ts:83` | three boxes | `apps/web/src/test/qc/incoming/inspection-form-print.test.ts:49` | PASS | |
| WB24 | BR24 | `packages/shared/src/qc/incoming/inspection-form-calculation.ts:107` | corrected count, corrected check, newer sample | `packages/shared/src/qc/incoming/inspection-form-calculation.test.ts:102`; `apps/api/src/test/qc/incoming/incoming.inspection-form.test.ts:207`; `apps/web/src/test/qc/incoming/inspection-form-print.test.ts:126` | PASS | |
| WB25 | BR6, AB7 | `apps/api/src/modules/application/qc/attachment/attachment.service.ts:262` | marker absent or present; texts, cleared texts, or none; replay before the check; another owner type | `apps/api/src/test/qc/attachment/attachment.opening-version.test.ts:40`; `apps/api/src/test/qc/attachment/attachment.opening-version.test.ts:66`; `apps/api/src/test/qc/attachment/attachment.opening-version.test.ts:109` | PASS | the stored object is removed after the refusal |
| WB26 | BR13, BR19 | `apps/web/src/features/qc/incoming/use.ba-hold-print.ts:95` | fresh detail with a form, without a form, and a refused read | `apps/web/src/test/qc/incoming/incoming-detail-ba.test.tsx:430` | PASS | shares the read of the BA print |

## Security review

| Track | Evidence file | High/medium open | Result |
|---|---|---|---|
| be | `docs/reviews/2026-12-22-qc-hold-texts-be-security.md` | 0 | PASS |
| fe | `docs/reviews/2026-12-22-qc-hold-texts-fe-security.md` | 0 | PASS |

CODE review of the whole branch (another model family): round 1 `codex:gpt-6.3-astra`, REVISE at `35bb84997`; round 2
`agy:gemini-4-neon-high`, APPROVED at `e2e462d44`, record `docs/reviews/2026-12-22-qc-hold-texts-code-branch-r2.md`. Codex reached its
usage limit, so the roster fallback did round 2.

## Findings

| ID | Severity | Found in | Description | Owner position | Status |
|---|---|---|---|---|---|
| Q1 | low | BR11 | A BA text at the limit of 2,000 with an emoji is refused with 422; no text is lost | BE | accepted risk (`code-be-r1` F6); shown to the user in the end stop |

## Sign-off

- [x] Every BB and WB row is PASS.
- [x] No high or medium finding is open.
- [x] No password, token, cookie, or reset link appears in the evidence.

QA sign-off: pending.
