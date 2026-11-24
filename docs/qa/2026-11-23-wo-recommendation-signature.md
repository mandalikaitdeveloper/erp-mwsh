# QA: Signatures on the Recommendation and the Work Order approval

Date: 2026-11-24 · Branch: `feature/wo-recommendation-signature` · Plan: [2026-11-23-wo-recommendation-signature](../plans/2026-11-23-wo-recommendation-signature.md)
Modules: [forecast/wo-signature](../modules/forecast/wo-signature/README.md)
Head commit: `e9958d1ee` (round 2, MinIO retest, BR20) · Team mode: solo · QA holder: Mikael Aditya N (orchestrator session claude:claude-opus-5-5)
Result: PASS · Sign-off: Mikael Aditya N, 2026-11-24 (QA and user black box)

## Environment

- API: `http://localhost:3000` · Web: `http://localhost:3001` (this worktree, `bun run dev`) · Database: `flamboyan_wosig_qa`, a local copy of the local development database `flamboyan` with every migration of this branch applied (never the production database)
- Accounts per role (QA-only accounts created in `flamboyan_wosig_qa`; Division "QA Sign-off"):
  - planner, planner2: `forecast:rm:read`, `forecast:rm:finalize`, `forecast:rm:workorder-write`, `purchase:po:local:read`
  - approver, approver2: `forecast:rm:read`, `purchase:po:local:read`, `purchase:po:local:candidate-approve`, `purchase:po:local:candidate-correction`
  - prodev: `prodev:read`, `prodev:manage`
  - reader: `forecast:rm:read`
  - lead: act-as grant on the QA Division (AC26, AC27)
- Units: RM FP_LOCAL 11/2026 (39 General WOs; main unit), RM FFO, TESTER, FP_IMPORT 11/2026; Prodev Projection "QA Sign-off P1" and "P2" 12/2026; Discontinue 12/2026 (3 WOs); local candidates 10/2026 (approvals before the release), 11/2026, 1/2027 (DRAFT only)
- Tools: curl/bun scripts against the API; Orca browser 1.4.271 in the split pane; print HTML captured from the print-host channel
- Environment limit: the S3 keys of the development `.env` are invalid (`InvalidAccessKeyId`); `POST /api/app/me/signature` returned 502 `S3_UPLOAD_ERROR`. QA signature rows were inserted in the QA database; their objects do not exist, so presigned URLs are signed but images do not load. The image-loaded path is covered by the automated tests (WB5, WB10), not live. No object was written to S3.

## Black box

API cases ran as accounts of the role named in each step. Screen and print cases ran live in the Orca browser.

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB1 | AC1 | main | planner (signature S1) signs FP_LOCAL 11/2026 with the view fingerprint | 201 VALID, row stores S1 | 201 VALID, `user_signature_id` = S1, 39 WOs | PASS | API |
| BB2 | AC2 | main | planner2 (no signature) signs FFO 11/2026 | 201, no image | 201 VALID, `signature_url` null, row signature id null | PASS | API |
| BB3 | AC3 | boundary | sign TESTER next to signed FP_LOCAL | two active rows | FP_LOCAL and TESTER active | PASS | API |
| BB4 | AC4 | boundary | prodev signs P1 12/2026 | P2 stays UNSIGNED | P1 VALID, P2 UNSIGNED | PASS | API |
| BB5 | AC5 | permission | reader and approver sign an RM unit | 403, no row | 403 FORBIDDEN, 0 rows | PASS | API |
| BB6 | AC6 | permission | planner signs Prodev P1 | 403 | 403 FORBIDDEN | PASS | API |
| BB7 | AC7 | main | planner gets a new active signature after signing | view keeps the first image | view keeps S1 (new upload simulated in DB, S3 blocked) | PASS | API + DB |
| BB8 | AC8 | main | approver deletes the signature after approving | box keeps S3 | `/me/signature` null, box still S3 | PASS | API |
| BB9 | AC9 | negative | planner2 signs a VALID unit | 409, first signer stays | 409 `SIGN_OFF_EXISTS` | PASS | API |
| BB10 | AC10 | race | 2 parallel signs, then 4 rounds of 3 | one 201, rest 409, one row | 201/409(/409) every round, 1 active row | PASS | API |
| BB11 | AC11 | main | planner2 revokes, then signs | UNSIGNED, then VALID | 200 `REVOKED`, then 201 VALID | PASS | API |
| BB12 | AC12 | negative | revoke an unsigned unit | 404 | 404 NOT_FOUND | PASS | API |
| BB13 | AC13 | negative | sign FP_IMPORT 1/2027 (no WO) | 422 | 422 `SIGN_OFF_NO_WORK_ORDER` "Belum ada Work Order untuk ditandatangani" | PASS | API |
| BB14 | AC14 | main | WO 204 quantity 1000 → 1020, then back | STALE, then VALID | STALE (no signer), back → VALID | PASS | API |
| BB15 | AC15 | main | create, reset, correction save, correction delete | each makes the unit STALE | STALE each time | PASS | API |
| BB16 | AC16 | boundary | single and bulk approve in a signed unit | stays VALID, same fingerprint | VALID, fingerprint unchanged | PASS | API (approval part); PO allocation part: `sign-off-allocation.test.ts` → real "Tambah ke PO" path keeps the fingerprint and VALID (`8ccef36c1`) |
| BB17 | AC17 | boundary | change a December WO | November stays VALID | VALID, fingerprint unchanged | PASS | API |
| BB18 | AC18 | main | reader opens RM TESTER 11/2026 | "Belum ditandatangani", no sign button | panel below the table: DIBUAT OLEH "Belum ditandatangani"; no button for reader | PASS | screenshot `ac18-rm-tester-unsigned.png` |
| BB19 | AC19 | main | approver (S3) bulk-approves 5 WOs | each stores S3 | 5 APPROVED change rows with S3 | PASS | API + DB |
| BB20 | AC20 | main | approver2 (no signature) approves | approved, no signature id | APPROVED, id null, name stored | PASS | API |
| BB21 | AC21 | main | approve in an UNSIGNED unit | 200 | 200 | PASS | API |
| BB22 | AC22 | main | APPROVED WO with S3 changed to a new quantity | DRAFT, snapshot null | DRAFT, `approved_signature_id` and `approved_by_name` null | PASS | API |
| BB23 | AC23 | main | approver opens local candidates 10/2026 | old approval: name and time, no image | "DISETUJUI OLEH Tuan Muda Dani 31 Okt 2026", no image, after "Estimasi Pembayaran" | PASS | screenshot `ac23-candidates-local-oct.png` |
| BB24 | AC24 | main | approver opens and prints local candidates 11/2026 | two approver boxes | screen and print: "Disetujui Oleh" QA Sign-off Approver and Approver2; print keeps "Dibuat Oleh" and "Diketahui Oleh" | PASS | print HTML `ac24-candidates-print.html` |
| BB25 | AC25 | boundary | approver prints local candidates 1/2027 (DRAFT only) | no named approver box | screen 0 boxes; print keeps the placeholder "( Direktur / COO )" only | PASS | print HTML excerpt |
| BB26 | AC26 | permission | lead acts as planner and signs, revokes | 403 | 403 `ACT_AS_BLOCKED`, 0 rows | PASS | API (real act-as session) |
| BB27 | AC27 | permission | lead acts as approver and approves (single, bulk) | 403 | 403 `ACT_AS_BLOCKED`, WO stays DRAFT | PASS | API |
| BB28 | AC28 | main | reader prints RM FP_LOCAL 11/2026 | print has the sign-off box | "DIBUAT OLEH QA Sign-off Planner 24 Nov 2026 01.41" plus two "DISETUJUI OLEH"; failed images do not stop the print; partial note present (default visibility VISIBLE) | PASS | screenshot `ac28-rm-fplocal-print.png` |
| BB29 | AC29 | main | sign then revoke TESTER 11/2026 | two activity rows | `#2740 CREATE`, `#2778 DELETE` naming the unit, actor in the email field | PASS | DB |
| BB30 | AC30 | main | — | — | not run live (needs a preferred-supplier change on shared master data); `contentT` → "AC30: a new preferred supplier moves the RM …" | PASS (test) | automated test |
| BB31 | AC31 | main | planner signs a STALE unit | old row REPLACED_STALE, new VALID | as expected, 1 active row | PASS | API |
| BB32 | AC32 | negative | sign with F1 after a change to F2 | 409 stale, nothing stored | 409 `SIGN_OFF_STALE` "Isi rekomendasi berubah. Muat ulang, lalu tanda tangani lagi.", rows 6 → 6 | PASS | API |
| BB33 | AC33 | main | reader opens RM FP_LOCAL 11/2026 | two "Disetujui Oleh" boxes | Planner, Approver, Approver2 boxes; image shows "TTD tidak dapat dimuat" after one retry (S3 limit) | PASS | screenshot `ac33-rm-fplocal-screen.png` |
| BB34 | AC34 | main | prodev prints P1 12/2026; reader prints Discontinue 12/2026 | each print: table and boxes | "Rekomendasi Prodev" 2 rows, "Dibuat Oleh QA Sign-off Prodev"; "Rekomendasi Discontinue" 3 rows, "Dibuat Oleh QA Sign-off Planner"; painted print trigger | PASS | print HTML excerpts; screenshots `ac34-prodev-screen.png`, `ac34-discontinue-screen.png` |
| BB35 | AC35 | main | correction reason "A" → "B", quantity 50 | STALE | STALE | PASS | API |
| BB36 | AB1 | negative | body with `signer_email`, `signature_id`, bad fingerprint | 422, nothing stored | 422 each | PASS | API |
| BB37 | AB2 | negative | replay sign; replay revoke | 409; 404 | 409 `SIGN_OFF_EXISTS`; 404 | PASS | API |
| BB38 | AB4 | permission | reader on approvers; prodev on RM view; no token | 403 no URL; 401 | 403 FORBIDDEN without URL; 401; bad month 400 | PASS | API |

Evidence files (screenshots, print HTML, API logs) are in the QA scratch folder `/tmp/wo-signature/qa/` of this session; the excerpts above hold the facts. No password, token, or cookie is in this report.


## Black box — round 2 (user request: every permission, every failure and validation)

Run 2026-11-24 on the same environment. Account `noperm` (no forecast, prodev, or purchase key) was added.

API (scripted, results in the QA scratch folder `/tmp/wo-signature/qa2/`):

| ID | Area | Cases | Result | Note |
|---|---|---|---|---|
| R2-A | Permission matrix | 14 endpoints × 10 actors (no token, noperm, reader, planner, planner2, approver, prodev, lead as planner, lead as approver, lead as prodev) = 140 cells, plus 20 state checks around the write cells | PASS (160/160) | Order `requirePerm` → `forbidActAs` → `validate`: 401 without token, 403 `FORBIDDEN` without key, 403 `ACT_AS_BLOCKED` on sign, revoke, and approve under act-as; GET under act-as follows the target's keys. No 401/403 body holds a presigned URL, an email, or a fingerprint |
| R2-B1 | Validation | 229 cases: month 0, 13, -1, "abc", 1.5; year 1999, 2101, missing; bad or lowercase group; fingerprint 63, 65, uppercase, non-hex, missing on sign, present on revoke; unknown fields; `{}`; array; form body; non-UUID and unknown Projection id; bad approvers query | PASS (229/229) | 422 `VALIDATION_ERROR` (forecast, prodev), 400 (candidates approvers), 404 unknown Projection, 415 for `text/plain` (global sanitizer); no `recommendation_sign_offs` row changed |
| R2-B2 | Business failures and concurrency | 39 cases: no WO (RM, Discontinue, Prodev, FO-ALK-only unit), valid unit, stale fingerprint, revoke unsigned, revoke stale, sign stale; 5 parallel signs ×3, 3 parallel revokes ×3, sign+revoke pairs ×8, 3 parallel signs on a stale unit ×3 | PASS (38/38, 1 info row) | exactly one winner every round; at most one active row |
| R2-C | Data integrity | 7 checks | PASS (7/7) | no unit with two active rows; ended rows complete; no DRAFT WO with a snapshot; 52/52 activity rows, email in the email field only |

Browser (Orca browser split pane):

| ID | Screen | Account | Expected | Actual | Result |
|---|---|---|---|---|---|
| UI1 | RM | reader | no sign or revoke button on VALID, STALE, UNSIGNED | no button | PASS |
| UI2 | RM | approver | boxes, no button | as expected | PASS |
| UI3 | RM TESTER 11/2026 | planner | dialog title, preview, toast "Rekomendasi ditandatangani", panel VALID | as expected (preview "TTD tidak dapat dimuat": S3 limit Q1) | PASS |
| UI4 | RM FP_LOCAL 12/2026 | planner2 | Alert without signature, link `/me`, name-only sign-off | as expected | PASS |
| UI5 | RM FP_IMPORT 11/2026 | planner2 | STALE text, both buttons | as expected | PASS |
| UI6 | RM FP_IMPORT 11/2026 | planner2 | stale conflict keeps the dialog with Alert and "Muat ulang"; sign after reload | as expected; old row `REPLACED_STALE` (WO change simulated in the QA DB while the dialog was open) | PASS |
| UI7 | RM TESTER 11/2026 | planner | revoke dialog names the signer, destructive button, toast "Tanda tangan dibatalkan" | as expected | PASS |
| UI8 | RM FFO 12/2026 (no WO) | planner2 | toast "Belum ada Work Order untuk ditandatangani" | as expected; the dialog stays open | PASS |
| UI9 | RM | lead as planner | toast "Tanda tangan tidak bisa dilakukan saat act-as", no change | as expected (49 → 49 rows) | PASS |
| UI10 | Prodev P2 12/2026 | prodev | sign and revoke flow | as expected | PASS |
| UI11 | Prodev | planner | no access | dashboard "Anda tidak punya akses" | PASS |
| UI12 | Discontinue 12/2026 | planner, reader | planner: revoke button; reader: none; both: "Cetak / PDF" | as expected | PASS |
| UI13 | RM print | reader | whole unit: no partial note; "Cetak / PDF Terpilih": note | 94 rows no note; 2 rows with note | PASS |
| UI14 | Candidates 11/2026 | approver | "Cetak terpilih": note; boxes | 2 rows, note, three boxes | PASS |
| UI15 | 4 screens | noperm | no panel, no signature data | no access states | PASS |
| UI16 | RM | planner | double click on confirm: one sign-off | 120 ms gap: one request; same-tick synthetic double click: second request answered 409 (Q6) | PASS |
| UI17 | Discontinue | planner | view error: Alert "Tanda tangan tidak dapat dimuat" + "Coba lagi" | as expected (forced 500) | PASS |
| UI18 | RM, Prodev, Discontinue, candidates prints and panels | reader, prodev, approver | three boxes in one row: Dibuat Oleh, Diketahui Oleh (latest WO approver), Disetujui Oleh "( Direktur / COO )" (BR10, BR15 as changed by the user) | RM: Planner, Approver2, ( Direktur / COO ); Prodev and Discontinue: Diketahui "( Head Dept / Manager )" without approver; candidates: Diketahui Approver2. No double parentheses | PASS (after fixes Q7, Q8) |
| R2-MINIO | BR4, BR5, BR11, BR17 | Upload signatures for planner and approver to the local MinIO (`http://127.0.0.1:9100`), approve a WO, sign FP_LOCAL 11/2026 through the UI, open the screen and print the RM and candidates documents | images load: dialog preview, panel "Dibuat Oleh" and "Diketahui Oleh", RM print, candidates screen and print (`naturalWidth` 420); "Disetujui Oleh" stays "( Direktur / COO )" | PASS (after the image source rule change Q10) |
| R2-BR20 | AC36, AC37 (live: local) | approver (purchase keys only) opens and prints local candidates 11/2026 (FP_LOCAL signed by planner) and 10/2026 (FP_LOCAL unsigned) | 11/2026: "Dibuat Oleh" planner with image, "Diketahui Oleh" approver with image, "Disetujui Oleh" ( Direktur / COO ); 10/2026: "Dibuat Oleh" "Belum ditandatangani" | as expected on screen and print (print 11/2026 has 2 images, 10/2026 none). The import scenario of AC37 was not run live: no QA account holds an import key. It is covered by `candidates.approvers.test.ts` → "AC37: an unsigned import unit shows UNSIGNED with no signer and no image" and "AC37: a stale unit shows STALE …"; the live 10/2026 case runs the same unsigned path | PASS (AC36 live; AC37 live for the unsigned path, import by test) |

## Approver signature — end-to-end (user request, 2026-11-24)

Flow: `docs/modules/forecast/wo-signature/flow.md` → "Approver signature (Diketahui Oleh)". The table has one row per case of that flow table. All rows except AS7 ran live in the Orca browser on the QA database. AS7 is proven by the API (R2-A). Storage was the user's local MinIO (`http://127.0.0.1:9100`). Unit: RM FP_LOCAL and local candidates, December 2026, with four DRAFT WOs at the start (270, 274, 275, 276). Signature upload used `POST /api/app/me/signature`, the endpoint of the profile page. The Orca browser has no file chooser automation.

| ID | Flow case | Account | Steps (UI unless stated) | Expected | Actual | Result |
|---|---|---|---|---|---|---|
| AS0 | Approval does not change the content | planner | sign FP_LOCAL 12/2026 before any approval (it was STALE after three new WOs) | sign-off VALID; "Diketahui Oleh" caption "( Head Dept / Manager )" | VALID 12.37; caption shown | PASS |
| AS1 | Approve with an active signature | approver (signature A1) | Kandidat WO local 12/2026 → Detail → "Setujui WO" | toast "Work Order disetujui"; WO 274 APPROVED with `approved_signature_id` = A1 and the name; "Diketahui Oleh" approver with image | as expected (DB: snapshot = active A1; image 420 px) | PASS |
| AS2 | Approve without a signature | approver2 (no signature) | same screen, WO 275 → "Setujui WO" | WO 275 APPROVED; `approved_signature_id` null; `approved_by_name` "QA Sign-off Approver2" | DB: 275 APPROVED, signature id null, name stored; toast "Work Order disetujui" | PASS |
| AS2b | Several approvers in one unit | reader of the screen | after AS1 (approver, earlier) and AS2 (approver2, later) | "Diketahui Oleh" shows only the latest approval: approver2, no image | box "QA Sign-off Approver2, 24 Nov 2026", no image; after AS3 (approver, later) the box switches to approver with image | PASS |
| AS3 | Bulk approve with an active signature | approver | RM Recommendation FP_LOCAL 12/2026 → select 2 rows → "Setujui 2 WO" → "Konfirmasi persetujuan Work Order" | toast "2 disetujui, 0 gagal"; WO 270 and 276 store A1; box shows approver with image; sign-off stays VALID | as expected (sign-off still VALID 12.37 after four approvals) | PASS |
| AS4 | Upload a new signature after approving | approver | upload A2 (profile endpoint) | WO snapshot keeps A1; box image key stays A1 | snapshot key `09894cc8…webp` (A1) before and after; new active `aeeff435…webp`; box shows `09894cc8…` | PASS |
| AS5 | Delete the signature after approving | approver | Profil → "Hapus" → "Hapus tanda tangan?" → "Hapus" | toast "Berhasil menghapus tanda tangan"; 0 active signatures; box still shows the stored image | as expected (image 420 px) | PASS |
| AS6 | WO quantity changed after approval | planner | change WO 270 and 276 to 1,200 (WO save endpoint of the WO dialog) | both DRAFT; `approved_by`, `approved_by_name`, `approved_signature_id` cleared; box falls back to the latest remaining approval | as expected; box shows approver2 (WO 275), no image | PASS |
| AS7 | Approve under act-as | lead acting as approver | start act-as from Manajemen User; open Kandidat WO | approval refused | the act-as session cannot open the PO page ("Akses Pesanan Pembelian (PO) tidak tersedia", act-as scope, behavior before this branch). The API refusal is proven in R2-A: single and bulk approve under a real act-as session → 403 `ACT_AS_BLOCKED`, WO stays DRAFT | PASS (API) |
| AS8 | Approval before the release | approver | Kandidat WO local 10/2026 | name and date, no image | "Tuan Muda Dani, 31 Okt 2026", no image | PASS |
| AS9 | Print | approver | Kandidat WO local 11/2026 → "Cetak / PDF" | "Diketahui Oleh" carries the approver image in the print | print HTML has 2 images (Dibuat, Diketahui), both load (420 px); "Disetujui Oleh" ( Direktur / COO ) | PASS |

Covered elsewhere: the RM Recommendation print with the approver image (R2-MINIO), the "Diketahui Oleh" caption without approvals (UI18, AS0), and the automated tests of WB5, WB11, WB13–WB16.

## Workflow change — live QA (T41, 2026-11-24)

Scope: BR21–BR30 and AC38–AC50 (stage DRAFT → DIAJUKAN → DIRILIS). Environment: as above, plus migration `20261124090000_recommendation_workflow` (`released_at` 2026-11-24 06:46:20). Unit: RM FP_LOCAL December 2026 with WOs 270 and 276 (DRAFT at the start) and 274 and 275 (APPROVED before `released_at`, so legacy). Accounts: planner (maker), approver (local candidate-approve key only), purchaser (new QA account: `forecast:rm:read`, `purchase:po:local:read`, `purchase:po:local:write`). Scripts and raw results: `/tmp/wo-signature/qa3/` (`flow.ts`, `results.json`, screenshots). Steps 1–8 of phases b–d ran as an Orca worker on Claude Haiku (user instruction: cheapest model for live QA); the orchestrator checked each output.

### Black box

| ID | AC | Case | Expected | Actual | Result | Via |
|---|---|---|---|---|---|---|
| WF1 | AC38, AC50 | approver opens local candidates 12/2026, unit DRAFT | DRAFT WOs 270, 276 hidden; legacy 274, 275 listed; unit row "FP Local Desember 2026" DRAFT | listed ids [274, 275]; unit stage DRAFT, `wo_count` 4 | PASS | API |
| WF2 | AC39 | approve WO 270 while the unit is DRAFT | 422 `RECOMMENDATION_NOT_SUBMITTED`, WO stays DRAFT | 422 `RECOMMENDATION_NOT_SUBMITTED`, DRAFT | PASS | API |
| WF3 | BR21 | planner signs the unit | stage DIAJUKAN | 201, DIAJUKAN | PASS | API |
| WF4 | AC40 | planner saves WO 276 quantity while DIAJUKAN | 409 "Rekomendasi sudah diajukan. Batalkan tanda tangan dulu.", quantity unchanged | 409 `RECOMMENDATION_LOCKED`, that message, 1200.00 kept | PASS | API |
| WF5 | AC43 | approver signs "Diketahui" with 3 of 4 approved | 422 `RECOMMENDATION_NOT_ALL_APPROVED`; UI button disabled with "Semua WO harus disetujui dulu" | 422; UI (after fix Q12): "Tandatangani (Diketahui)" disabled + hint | PASS | API + UI |
| WF6 | AC46 | purchaser opens WO 270 (APPROVED, unit DIAJUKAN) | "Tambah ke PO" disabled with "Menunggu rilis (TTD approver)"; API add 422 `RECOMMENDATION_NOT_RELEASED` | both supplier buttons disabled + hint; API 422 | PASS | UI + API |
| WF7 | AC48 | purchaser opens legacy WO 274 (12/2026) and the legacy WOs of 11/2026 | "Tambah ke PO" enabled; `work_order_released` true | enabled, no hint; every 11/2026 legacy WO listed with `work_order_released` true | PASS | UI + API |
| WF8 | AC41 | planner revokes, changes WO 276, signs again | approved WOs stay APPROVED, WO 276 DRAFT | 270 and 274 APPROVED, 276 DRAFT 1300.00, stage DIAJUKAN | PASS | API |
| WF9 | AC47 | approver saves a correction on DRAFT WO 276 while DIAJUKAN; then a correction while DIRILIS | maker sign-off stays VALID; DIRILIS refused | 200, VALID, DIAJUKAN; DIRILIS: 409 `RECOMMENDATION_RELEASED` "Rekomendasi sudah dirilis. Batalkan tanda tangan Diketahui dulu." | PASS | API |
| WF10 | AC43 | approver signs after all 4 WOs are APPROVED | stage DIRILIS; UI button enabled before | UI "Tandatangani (Diketahui)" enabled at 4 of 4; 201, DIRILIS | PASS | UI + API |
| WF11 | AC42 | planner revokes while DIRILIS | 409, stage stays DIRILIS | 409, DIRILIS | PASS | API |
| WF12 | AC46 | purchaser adds WO 270 after the release | "Tambah ke PO" enabled; draft PO with an allocation | both buttons enabled, no hint; 201, allocation 10 | PASS | UI + API |
| WF13 | AC49 | print of the candidates screen after the release | "Diketahui Oleh" shows the approver with a time | boxes: "Dibuat Oleh: QA Sign-off Planner 24 Nov 2026, 16.15", "Diketahui Oleh: QA Sign-off Approver 24 Nov 2026, 16.15", "Disetujui Oleh: ( Direktur / COO )" | PASS | UI print |
| WF14 | AC45 | approver revokes while WO 270 is in a PO draft; then without a PO | 409 `RECOMMENDATION_HAS_PO`; without PO the revoke succeeds → DIAJUKAN | 409, DIRILIS kept; after the QA draft was deleted: `can_revoke` true, UI "Batalkan tanda tangan" → DIAJUKAN | PASS | API + UI |
| WF15 | AC44 | approver (local key only) signs FFO 11/2026 | 403 | 403 | PASS | API |

### White box

| ID | BR | Code | Proof | Result |
|---|---|---|---|---|
| WFW1 | BR21 | `forecast/internal/sign-off/recommendation-stage.shared.ts` (`computeUnitStage`) | `sign-off.workflow.test.ts` (19 tests) | PASS |
| WFW2 | BR22 | `recommendation-gate.shared.ts` (`WRITER_GATE`, `assertWorkOrderUnits`); Prodev `setCorrections` re-read | `sign-off.writer-gates.test.ts` (9), held-lock race in the be fix round | PASS |
| WFW3 | BR23, BR27 | `sign-off.shared.ts`, `sign-off.approver.shared.ts` revoke rules | `sign-off.workflow.test.ts`, `sign-off.approver.routes.test.ts` (19) | PASS |
| WFW4 | BR24 | `purchase/po/candidates/candidates.units.shared.ts` (`classifyOpenWorkOrders`), cap after the filter | `candidates.units.test.ts` (10, 510 hidden rows) | PASS |
| WFW5 | BR25, BR29 | candidates approve and correction gates | `candidates.workflow-gates.test.ts` (10) | PASS |
| WFW6 | BR26 | approver sign, key map, act-as refusal | `sign-off.approver.routes.test.ts` | PASS |
| WFW7 | BR28 | `po.service.ts` `ALLOCATION_GATE` on `createDraft` and `replaceDraft` | `po.allocation-gate.test.ts` (8) | PASS |
| WFW8 | BR30 | legacy per WO from `released_at` | `migration/recommendation-workflow.migration.test.ts`, `findLegacyWorkOrderIds` tests | PASS |
| WFW9 | BR15 | `units[].key` natural key per kind (Q12 fix) | shared schema tests, `candidates.units.test.ts`, web units region test from a server-shaped response | PASS |

### Findings of this round

| ID | Severity | Where | Finding | Status |
|---|---|---|---|---|
| Q12 | high | `units[].key` (API) vs `unit-stage.ts:44`, `candidates-units.tsx:89` (web) | The approver had no "Tandatangani (Diketahui)" in Kandidat WO: the API sent "RM_GROUP:FP_LOCAL:2026-12", the web read "FP_LOCAL" (L274) | fixed `dfcd97646`, `c9fedfdc2`; retested live (WF5) |
| Q13 | low | `candidates-units.tsx` UnitDialog title | The approver dialog title shows the period twice: "Rekomendasi FP Local Desember 2026 Desember 2026" | fixed `4da1c3d37`; retested live: "Tandatangani Rekomendasi FP Local Desember 2026? sebagai Diketahui" |
| Q14 | info | `/purchase/candidates/general-local?month=…` (from `main`) | The old redirect forwards `month` and `year`; the strict PO search rejects them, so the page shows an error | outside this branch; reported |
| Q15 | info | QA harness | The QA login script did not always log out, so step 5 of the Haiku run read the purchaser screen (no approver button); rerun as approver: PASS (WF14) | closed |

## White box

| ID | BR | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB1 | BR1 | `apps/api/src/modules/application/forecast/internal/sign-off/sign-off.shared.ts:30-34` | active row vs none | `sign-off.test.ts` → "AC1: stores the signer, the time, and the id of the active signature"; "AC2: a signer without a signature …" | PASS | |
| WB2 | BR2 | `sign-off.shared.ts:57-64`; migration `:42,45,48`, `:63-67` | RM_GROUP / PRODEV / DISCONTINUE | "AC3: two groups of one month keep their own sign-off"; "AC4: a Prodev sign-off of one Projection …"; migration test "RM_GROUP rejects a second active row …" | PASS | |
| WB3 | BR3 | `forecast/rm/sign-off/sign-off.route.ts:13-14`; `forecast/discontinue/sign-off/sign-off.route.ts:13-14`; `prodev/sign-off/sign-off.route.ts:15-16` | key held vs missing | rm routes "AC5: 403 without forecast:rm:finalize …"; prodev routes "AC6: 403 with forecast:rm:finalize but without prodev:manage …" | PASS | |
| WB4 | BR4 | `sign-off.shared.ts:147-148,166-169` | signature id set vs null; name fallback | "N5: the signer name falls back to the email …"; rm routes "201: the signer comes from the token …" | PASS | |
| WB5 | BR5 | `sign-off.shared.ts:120`, `:93`; migration FK RESTRICT `:54,60` | upload or delete after signing | "AC7: a later upload …"; "BR5: deleting the signature of the signer keeps the stored image"; "AC8: a deleted signature of the approver still shows the stored image" | PASS | |
| WB6 | BR6 | `sign-off.shared.ts:151`, `:152-156`, `:174` | valid / stale / parallel | "AC9 …"; "AC31 …"; "AC10: two parallel signs …" | PASS | |
| WB7 | BR7 | `sign-off.shared.ts:186-190` | ended vs 404 | "revokes a stale sign-off too"; "AC12 and AB2 …" | PASS | |
| WB8 | BR8 | `sign-off.shared.ts:141-143` | 0 WOs vs ≥1 | "AC13 …"; "F2: a unit whose only WO is of an excluded or deleted RM returns 422 …" | PASS | |
| WB9 | BR9 | `forecast/internal/sign-off/sign-off-content.shared.ts:92-102`; `sign-off.shared.ts:112` | fingerprint differs vs equal | "AC14 …"; content test "AC16: an approval does not move the fingerprint"; "AC30 …" | PASS | |
| WB10 | BR10 | `sign-off.shared.ts:108-123`; `apps/web/src/components/signature/signature-panel.tsx:94-112`; `apps/web/src/lib/utils/print-signature.ts:77-88` | VALID / STALE / UNSIGNED | panel tests "UNSIGNED shows …", "STALE shows …"; print test "puts Dibuat Oleh first …" | PASS | |
| WB11 | BR11 | `forecast/rm/internal/rm-work-order.shared.ts:103-106`; `purchase/po/candidates/candidates.service.ts:209-213` | single and bulk; with or without signature | approval-snapshot "AC20 …", "AC19: five WOs each store …" | PASS | |
| WB12 | BR12 | `rm-work-order.shared.ts:94-106` | no sign-off gate | approval-snapshot "AC21 and BR12 …" | PASS | proves an absent check |
| WB13 | BR13 | `forecast/rm/rm-forecast.service.ts:254-261`; migration CHECK `:80-82` | APPROVED demoted to DRAFT | "AC22: clears approved_by, approved_by_name, and approved_signature_id"; migration "rejects a DRAFT Work Order with a signature id or a name" | PASS | |
| WB14 | BR14 | migration `:8-9`; `sign-off.shared.ts:92-93` | null snapshot: name from user, else email | "AC23 and BR14 …" | PASS | screen part: BB23 |
| WB15 | BR15 | `purchase/po/candidates/candidates.approvers.service.ts:15-24`; `sign-off.shared.ts:71-97`; `candidates-approvers.tsx:31-34` | approvers vs none | "AC24: two approvers …"; "AC25: DRAFT WOs give no approver"; card test "AC24: shows one Disetujui Oleh box per approver …" | PASS | |
| WB16 | BR16 | `forbidActAs` on the 6 sign and revoke routes; candidates approve routes `candidates.route.ts:47-49,59,66,73` | act-as vs normal token | rm routes "AC26 and AB5 …"; `forbid-act-as.routes.test.ts` "%s answers 403 ACT_AS_BLOCKED …" | PASS | |
| WB17 | BR17 | `print-signature.ts:74-75,160-175`; `forecast-print.ts:145,207`; `candidates-print.ts:86,245-246` | sign-off present or absent; partial print | "waits for load and the painted frames before print()"; "prints after load through the painted trigger"; Prodev print test | PASS | wait checked as text in tests; live: BB28 printed with failed images |
| WB18 | BR18 | rm controller `:25,33`; discontinue controller `:24,32`; prodev controller `:30,39` | sign / revoke | rm routes "AC12 and AC29 …"; discontinue routes "BR18 …" | PASS | |
| WB19 | BR19 | `sign-off.shared.ts:144-146`; `sign-off-section.tsx:32,60` | seen = server vs differs | "AC32 …"; section test "keeps the dialog open on a stale conflict …" | PASS | |
| WB20 | BR20 | `apps/api/src/modules/application/purchase/po/candidates/candidates.approvers.service.ts:12` (`MAIN_RM_GROUP`), `:29-30` (`viewSignOff` of the main group); `apps/web/src/features/purchase/po/candidates/components/candidates-approvers.tsx`, `candidates-print.ts` (`printSignatureBoxes`) | VALID vs UNSIGNED or STALE; each category → its group | `candidates.approvers.test.ts` → "AC36: a signed FP_LOCAL unit shows the signer, the image, and the time to a reader with only the local read key", "AC37: an unsigned import unit shows UNSIGNED …", "AC37: a stale unit shows STALE …", "each category reads its own group: fragrance is FFO, local is FP_LOCAL, import is FP_IMPORT"; web `candidates-print.test.ts` → "AC36: …", "AC37: an unsigned or stale unit shows Belum ditandatangani in Dibuat Oleh"; `candidates-card.test.tsx` → "AC36: shows Dibuat Oleh …" | PASS | |

Abuse cases: AB1–AB5 each have a route or service test (AB3: held-lock test "the sign takes no WO lock …"); AB6 is an accepted risk without a test (README).

## Security review

| Track | Evidence file | High/medium open | Result |
|---|---|---|---|
| be | `docs/reviews/2026-11-23-wo-recommendation-signature-be-security.md` | 0 | PASS |
| fe | `docs/reviews/2026-11-23-wo-recommendation-signature-fe-security.md` | 0 | PASS |

`check:security` after the main merge: `security-quality: PASS (125 changed files, 2 security scope(s))`.
CODE review (another model family): `codex:gpt-6-luna` (medium). Tracks: fe r1 APPROVED, be r2 APPROVED. Whole branch: r2 APPROVED, record `docs/reviews/2026-11-23-wo-recommendation-signature-code-branch-r2.md`.

## Findings

| ID | Severity | Found in | Description | Owner position | Status |
|---|---|---|---|---|---|
| Q1 | low | Environment | Development S3 keys are invalid (`InvalidAccessKeyId`); the first QA run could not show a loaded image | user (environment) | closed: retested with the local MinIO of the user (R2-MINIO); images load on screen and print |
| Q2 | low | BB16, BB30 | AC30 (preferred-supplier change) and the PO-allocation part of AC16 were not run live; both rely on automated tests. The AC16 allocation test was missing and was added in `8ccef36c1` (QA final review r1 F1) | QA, BE | fixed (test added); AC30 accepted as test-only |
| Q3 | low | `bun audit` after the main merge | 11 advisories (6 high, 5 moderate: brace-expansion, minimatch via archunit, ts-morph, exceljs; csv-parse <7.0.2) come from `main`; this branch changes no dependency file | user | outside this branch; reported |
| Q4 | low | README AB1 | README said 400 for an unknown body field; the code and api.md return 422 | ARC | fixed in `bd58392fe` |
| Q5 | low | R2-B1 | `api.md` does not list the global 415 (sanitizer) and the 400 for malformed JSON | ARC | accepted: global behavior, documented in the global error docs |
| Q6 | low | UI16 | Two synthetic clicks in the same tick send two sign requests; the second gets 409 and an extra error toast. A human double click (≥ 100 ms) sends one | FE | accepted: data stays correct (unique index) |
| Q7 | medium | user, QA round 2 | The signed Recommendation prints dropped the existing "Diketahui Oleh" box | FE | fixed in `238bb5d3d`, then superseded by Q8 |
| Q8 | medium | user, QA round 2 | Box roles were wrong for the business: the user set Dibuat = maker, Diketahui = WO approver, Disetujui = COO (wet signature) on screen and print; the first fix also printed "( ( Direktur / COO ) )" | ARC, FE | rule change in `d2c4ba455`; fixed in `f3a19cb33`, `b0955660e` |
| Q9 | info | R2-B2 | `PUT /forecast/rm/workorder` accepts a WO for the excluded RM `FO-ALK`; behavior before this branch; sign-off ignores it (422) | – | outside this branch; reported to the user |
| Q10 | medium | R2-MINIO | Local development serves S3 over `http`; the image source rule accepted only `https:` or same-origin `http:`, so signature images never showed in dev | FE | rule changed by the user (ui.md → Print, Image source rule); fixed in `0bd8a0e02` (http image only on an http page; still refused on https) |
| Q11 | medium | user, QA round 2 | The candidates screen had no "Dibuat Oleh", and the candidates print showed the printing user, not the Recommendation maker | ARC, BE, FE | rule BR20 added (`601d38034`); fixed in `8abba633d` (API `sign_off`), `5518b898a` (screen and print) |

## Sign-off

- [x] Every BB and WB row is PASS.
- [x] No high or medium finding is open.
- [x] No password, token, cookie, or reset link appears in the evidence.

- [x] Workflow change (T41): WF1–WF15 and WFW1–WFW9 are PASS; Q12 (high) and Q13 (low) fixed and retested live; the CODE review of the QA fix round is APPROVED (codex gpt-6-luna, Orca worker, `17cd13f84`).

QA sign-off: Mikael Aditya N (orchestrator session), 2026-11-24, including the workflow change (T46). Black box sign-off (solo mode): Mikael Aditya N (user), 2026-11-24.
