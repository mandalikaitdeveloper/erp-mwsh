# Forecast — Signatures on the Recommendation and the Work Order approval

> **Since the Estimasi Pembelian job** (`docs/plans/2026-12-29-ppic-purchase-estimate.md`): the Kandidat WO page, its endpoints, the six candidate keys, and the old sign routes are removed. The unfinished legacy units move to the new flow at the release ([purchase-estimate README BR11–BR15](../purchase-estimate/README.md)). Text in this module folder about them is history.

Status: implemented ([2026-11-23-wo-recommendation-signature](../../../plans/2026-11-23-wo-recommendation-signature.md), branch `feature/wo-recommendation-signature`)
Owner modules: backend `apps/api/src/modules/application/forecast/rm/`, `forecast/discontinue/`, `prodev/work-order/`, `purchase/po/candidates/`; contract `packages/shared/src/forecast/`, `packages/shared/src/prodev/`, `packages/shared/src/purchase/po/candidates/`; frontend `apps/web/src/features/forecast/rm/`, `forecast/discontinue/`, `prodev/`, `purchase/po/candidates/`
Base path: `/api/app/forecast/rm/sign-off`, `/api/app/forecast/discontinue/sign-off`, `/api/app/prodev/projections/:id/sign-off`, `/api/app/purchase/po/candidates/<category>/approvers` ([api.md](api.md))
Design: [ui.md](ui.md), [api.md](api.md), [data.md](data.md), [flow.md](flow.md)
Plans: [2026-11-23-wo-recommendation-signature](../../../plans/2026-11-23-wo-recommendation-signature.md)

## Purpose

A user can upload a signature in the profile (`me/signature`), but no document uses it. This
feature puts the stored signature on the Recommendation and on the Work Order approval. The
screen and the print then show the signature of the person who signed the Recommendation and
of each person who approved the Work Orders.

## Problem and impact

- Problem: the Recommendation print and the "Kebutuhan dari WO" print have empty signature
  boxes. The "Dibuat Oleh" box shows the user who prints, not a stored signer
  (`apps/web/src/features/forecast/components/forecast-print.ts:144`,
  `apps/web/src/features/purchase/po/candidates/candidates-print.ts:200-213`). The documents
  are signed by hand after print.
- Who has it: PPIC planners who sign the Recommendation of a month, the approvers of Work
  Orders in Purchasing, and every reader of these documents.
- Outcome: a planner signs the Recommendation of a month and group once. The Work Order
  approval stores the approver's signature. The screen and the print show both, the same for
  every viewer.
- Success signal: a printed Recommendation and a printed "Kebutuhan dari WO" carry the stored
  signatures with names and times, with no hand signature needed.
- Non-goals: a certified electronic signature (TTE tersertifikasi, PP 71/2019); a new
  "Diketahui Oleh" signer; a gate that makes the WO approval wait for the sign-off; a backfill
  of signatures for Work Orders approved before the release; a signature on the PO document.
- Affected: Forecast RM Recommendation (groups FFO, FP_IMPORT, FP_LOCAL, TESTER), Prodev
  Recommendation, Discontinue Work Order, Purchase candidates (fragrance, general-local,
  general-import), and `me/signature` as the source of the image.

## Codebase findings

- Exists: `UserSignature` keeps a history. An upload deactivates the old row and inserts a new
  one; a delete only sets `deactivated_at`. The S3 object stays
  (`apps/api/src/modules/application/me/signature/signature.service.ts:72-84`, `:97-104`;
  `apps/api/prisma/schema.prisma:326-336`). One active row per user (partial unique index).
- Exists: the signature URL is a presigned GET with `S3_PRESIGNED_TTL_SEC`
  (`apps/api/src/lib/s3.ts:34-39`).
- Exists: upload and delete of the own signature refuse act-as with `forbidActAs`
  (`apps/api/src/modules/application/me/signature/signature.route.ts:16`, `:23`).
- Exists: `RMWorkOrder.approved_by` stores the approver's email (VarChar 100), with
  `approved_at` (`apps/api/prisma/schema.prisma:1002`). The bulk approval writes it
  (`apps/api/src/modules/application/purchase/po/candidates/candidates.service.ts:209`). A
  quantity change back to DRAFT clears it (`forecast/rm/rm-forecast.service.ts:258`).
- Exists: WO writers that this feature must hook (at least): `forecast/rm/rm-forecast.service.ts`,
  `forecast/rm/internal/rm-work-order.shared.ts`, `forecast/rm/internal/rm-planning.mutation.shared.ts`,
  `forecast/discontinue/material/material.service.ts`, `prodev/work-order/work-order.service.ts`,
  `purchase/po/candidates/candidates.service.ts`, `purchase/po/approval/approval.service.ts`.
  The design lists every writer with `path:line`.
- Exists: `RMWorkOrderChange` records each WO change with its type (`CREATED`,
  `QUANTITY_UPDATED`, `APPROVED`, `RESET`, `CORRECTION_UPDATED`, `CORRECTION_CLEARED`,
  `PO_ALLOCATED`) (`apps/api/prisma/schema.prisma:35-43`).
- Exists: the Work Order unit per source: General and Discontinue are unique per RM and month;
  Prodev is unique per RM, month, and Projection (`apps/api/prisma/schema.prisma:1023-1025`).
- Exists: print helpers with a signature area: `renderRecommendationPrint` and `render` in
  `apps/web/src/features/forecast/components/forecast-print.ts`, `renderCandidatesPrintHtml`,
  and the document print with `PrintDocumentSignature` (`apps/web/src/lib/utils/print-report.ts:290-352`).
  None shows an image today.
- Exists: the QC handover print data builds its signature positions on the server from stored
  actors (`apps/api/src/modules/application/qc/handover/handover.service.ts:851-887`). Reuse
  this pattern: the server decides who signs, never the client.
- Exists: permission keys `forecast:rm:finalize` and `prodev:manage`
  (`packages/shared/src/rbac/permissions.ts:94`, `:107`).
- Not found: a stored signer of a Recommendation month; any document that shows a
  `UserSignature` image (`grep userSignature apps/api/src` outside `me/signature`, 2026-11-23).
- Practice: an uploaded signature image is an uncertified electronic signature under PP
  71/2019. Its evidential weight is lower than a certified one; the audit trail (actor, time,
  record version) carries the proof
  ([hukumonline](https://www.hukumonline.com/berita/a/cepat-belum-tentu-aman--pentingnya-tanda-tangan-elektronik-tersertifikasi-lt68f4e9ec7ba3f),
  [PP 71/2019](https://peraturan.go.id/files/LN185-PP71.pdf)). [Likely]
- Practice: an approval record binds the signer identity, a UTC timestamp, and the exact
  record version; a signature image is only one part of it
  ([BoldSign audit trail](https://dev.to/boldsign/track-approvals-and-sign-offs-with-a-construction-audit-trail-19fm),
  [Egnyte e-signature compliance](https://www.egnyte.com/guides/governance/esignature-applicatation)). [Likely]
- Recommendation: store a snapshot (signer, time, the `UserSignature` row id) on each sign-off
  and each WO approval. Build the signature blocks on the server. Clear the sign-off on every
  content change of its unit.

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| RM planner | Sign and revoke the RM Recommendation of a month and group | `forecast:rm:finalize` | all | implemented |
| RM planner | Sign and revoke the Discontinue Recommendation of a month | `forecast:rm:finalize` | all | implemented |
| Prodev manager | Sign and revoke the Prodev Recommendation of a Projection and month | `prodev:manage` | all | implemented |
| WO approver | Approve a WO; the approval stores the signature | `purchase:po:<category>:candidate-approve` (existing) | category of the route (existing) | implemented |
| Reader | See the signatures on the screen and the print | the read key of each screen (existing) | existing | implemented |

A system position passes every permission check. Do not use it to show a 403 or a hidden
control.

## Scope

In scope:
- Sign-off and revoke of a Recommendation unit (BR2).
- A signature snapshot on each sign-off and each WO approval (single and bulk).
- Signature blocks on the screen and the print of the four screens, with a new print for the Prodev Recommendation and for Discontinue (BR10, BR15, BR17).

Out of scope:
- A certified electronic signature: needs a PSrE provider; not requested.
- A gate between sign-off and approval (user answer, BR12).
- A backfill for old approvals (user answer, BR14).
- "Diketahui Oleh" signer: not requested; the box keeps today's text.

## Business rules

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | A user "has a signature" when the user has an active `UserSignature` row (`deactivated_at` is null). There is no new setting. | user 2026-11-23 | service | implemented |
| BR2 | A sign-off unit is: RM Recommendation per month, year, and planning group; Prodev Recommendation per Projection, month, and year; Discontinue Recommendation per month and year. | user 2026-11-23 (Prodev month: ASSUMPTION A1) | service + DB unique | implemented |
| BR3 | Sign and revoke need `forecast:rm:finalize` for the RM and Discontinue units, and `prodev:manage` for the Prodev unit. | user 2026-11-23 | route | implemented |
| BR4 | A sign-off stores the signer from the token (user, name, email), the UTC time, and the id of the signer's active `UserSignature` row at that time. A signer without an active signature can sign; the row stores no signature id. | user 2026-11-23 | service | implemented |
| BR5 | A later upload or delete of a signature never changes a stored sign-off or a stored WO approval. The screen and the print show the stored `UserSignature` row. | practice (Codebase findings) | service | implemented |
| BR6 | A unit has at most one active sign-off. A sign on a unit with a valid sign-off returns 409; the signer revokes first, then signs again. A sign on a unit with a stale sign-off (BR9) ends the stale row and stores the new one. | user 2026-11-23 | service + DB unique | implemented |
| BR7 | Revoke ends the active sign-off of a unit, valid or stale. It needs the key of BR3. A revoke of a unit without an active sign-off returns 404. | user 2026-11-23 | service | implemented |
| BR8 | A sign on a unit with no Work Order returns 422 "Belum ada Work Order untuk ditandatangani". | user 2026-11-23 | service | implemented |
| BR9 | A maker sign-off stores a fingerprint of the unit content: the Work Orders of the unit (id, RM, quantity) and, for a Prodev unit, the Prodev corrections of their RMs (quantity and reason). RM recommendation corrections are approver proposals and are not in the fingerprint. Each read computes the fingerprint again. When the two differ, the sign-off is stale: the screen and the print show "Belum ditandatangani — isi berubah setelah ditandatangani" and no signature. A WO approval and a PO allocation do not change the fingerprint. A planning group change of an RM (for example a new preferred supplier) changes the content of both groups. | user 2026-11-23; changed 2026-11-24 (corrections are proposals, BR29) | service (read and sign) | implemented |
| BR10 | The Recommendation screen and print of each unit show, at the bottom, three boxes in this order: "Dibuat Oleh" (the sign-off: name, signature image when stored, sign-off time), "Diketahui Oleh" (the WO approver of the unit, BR15), and "Disetujui Oleh" with the text "( Direktur / CSCO )" and no signer (a wet signature for now). An unsigned or stale unit shows "Belum ditandatangani" in the "Dibuat Oleh" box. Screens: RM Recommendation per group, Prodev Recommendation, Discontinue. | user 2026-11-24 (QA round 2) | API data + UI | implemented |
| BR11 | A WO approval stores the id of the approver's active `UserSignature` row at that time, on the single and the bulk path. An approver without an active signature can approve; the row stores no signature id. | user 2026-11-23 | service | implemented |
| BR12 | A WO approval needs the unit in stage DIAJUKAN (BR21, BR25). | user 2026-11-24 (replaces "never waits for a sign-off") | service | implemented |
| BR13 | A WO back in DRAFT has no approval signature, the same as `approved_by` today. | `forecast/rm/rm-forecast.service.ts:258` | service | implemented |
| BR14 | A WO approved before the release has no signature image. Its box shows the approver name and the approval time. No backfill. | user 2026-11-23 | migration (none) + UI | implemented |
| BR15 | The "Diketahui Oleh" box shows the approver sign-off of the unit (BR26): name, signature image when stored, and time. Without an approver sign-off it shows only the role caption "( Head Dept / Manager )". In the candidates screen and print the box is the approver sign-off of the main RM group of the category (BR20 mapping). The per-WO approval snapshot (BR11) stays as audit data. | user 2026-11-24 (QA round 2, workflow change) | API data + UI | implemented |
| BR16 | Under act-as, sign and revoke return 403. A WO approval under act-as already returns 403 (`forbidActAs`, `purchase/po/candidates/candidates.route.ts:43-64`); this does not change. | user 2026-11-23; code | route (`forbidActAs`) | implemented |
| BR17 | The print shows the same signatures as the screen. The RM Recommendation print and the candidates print get the signature blocks; the Prodev Recommendation and Discontinue get a new print with the shown table and the blocks. The print starts only after every signature image has loaded or failed. | user 2026-11-23 | UI | implemented |
| BR18 | Sign and revoke write the activity log with the unit and the signer. | S02, `AGENTS.md` → Backend rules | controller | implemented |
| BR19 | A sign request carries the fingerprint that the user saw. When the server fingerprint differs, the sign returns 409 "Isi rekomendasi berubah. Muat ulang, lalu tanda tangani lagi." and stores nothing. | design 2026-11-23 (S10, D12) | service | implemented |
| BR20 | The candidates screen and print show in "Dibuat Oleh" the sign-off of the main RM group of the category for the shown month: local → FP_LOCAL, import → FP_IMPORT, fragrance → FFO. A VALID sign-off shows name, signature image when stored, and time; an unsigned or stale unit shows "Belum ditandatangani". Work Orders of other units in the list (TESTER, Prodev, Discontinue) do not change the box. The candidates read key is enough; no forecast key is needed. | user 2026-11-24 (QA round 2) | API data + UI | implemented |
| BR21 | A unit has one stage, computed from its sign-offs: DRAFT (no valid maker sign-off), DIAJUKAN (valid maker sign-off, no approver sign-off), DIRILIS (valid maker sign-off and approver sign-off). A stale maker sign-off counts as DRAFT (ASSUMPTION A8). | user 2026-11-24 | service | implemented |
| BR22 | While a unit is DIAJUKAN or DIRILIS, every Work Order writer of that unit refuses create, quantity change, reset, and delete with 409 "Rekomendasi sudah diajukan. Batalkan tanda tangan dulu.": RM WO save and reset, Prodev WO upsert and discard, Prodev corrections, Discontinue save. | user 2026-11-24 ("Kunci + tarik kembali") | service + every WO writer | implemented |
| BR23 | The maker revoke (DIAJUKAN → DRAFT) is refused with 409 while the unit has an approver sign-off. After a maker revoke, the APPROVED WOs stay APPROVED; a WO whose quantity then changes goes back to DRAFT (BR13). | user 2026-11-24 | service | implemented |
| BR24 | The candidates list and the candidates approvers response (Purchase) show the Work Orders, approvers, names, and signatures of units in stage DIAJUKAN or DIRILIS, and of legacy WOs (BR30), only. For each DRAFT unit that has Work Orders in the shown month and category, the response carries only the unit label, the stage, and the WO count; the screen shows "<unit> belum diajukan pembuat". | user 2026-11-24; design review F2 | API + UI | implemented |
| BR25 | WO approve (single and bulk, from Kandidat WO and RM Recommendation) refuses a Work Order whose unit is not DIAJUKAN with 422 `RECOMMENDATION_NOT_SUBMITTED` (bulk: that row fails with the same code). | user 2026-11-24 | service | implemented |
| BR26 | The approver sign-off ("Diketahui") is allowed when the unit is DIAJUKAN and every Work Order of the unit is APPROVED; otherwise 422 `RECOMMENDATION_NOT_ALL_APPROVED`. It stores the approver and the active signature snapshot (as BR4). Keys: FFO ← `purchase:po:fragrance:candidate-approve`, FP_LOCAL ← local, FP_IMPORT ← import, TESTER ← local or import, Prodev and Discontinue ← any of the three (ASSUMPTION A6). Refused under act-as. The maker of the unit may also sign as approver when the account holds the mapped key: RBAC is the only control, no separation-of-duties rule (decision 2026-11-24, security finding S14). Screens: Kandidat WO and Recommendation. | user 2026-11-24 | route + service | implemented |
| BR27 | The approver revoke (DIRILIS → DIAJUKAN) is refused with 409 while any Work Order of the unit has a PO allocation. Same keys as BR26. | user 2026-11-24 | service | implemented |
| BR28 | Purchase release: adding a Work Order to a PO (candidates "Tambah ke PO", supplier compare draft, PO create from forecast) accepts only Work Orders whose unit is DIRILIS; otherwise 422 `RECOMMENDATION_NOT_RELEASED`. | user 2026-11-24 | service (PO writers) | implemented |
| BR29 | A recommendation correction (Kandidat WO) is allowed while the unit is DIAJUKAN; it is a proposal for the maker and does not make the maker sign-off stale. It is refused when the unit is DRAFT or DIRILIS (ASSUMPTION A7). | user 2026-11-24 | service | implemented |
| BR30 | Legacy cutover, per Work Order: a WO counts as legacy when it was APPROVED before `released_at` (the migration time) or had a PO allocation created before it. A legacy WO is always listed in the candidates and may be allocated to a PO, whatever the stage of its unit. Every other WO of the same unit follows BR21–BR29. A legacy WO whose quantity changes goes back to DRAFT and is no longer legacy. Its boxes show the old texts when its unit has no signatures. | user 2026-11-24 ("Dianggap DIRILIS"); design review F1 | migration + service | implemented |
## Acceptance criteria

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1, BR4 | Given planner A with an active signature S1 and `forecast:rm:finalize`, and FFO November 2026 with 3 WOs, when A signs FFO November 2026, then the sign-off stores A, the time, and S1 | RM Recommendation FFO | service test + QA black box |
| AC2 | BR4 | Given planner B without an active signature, when B signs FP_LOCAL November 2026 with WOs, then the sign-off is stored with no signature id and the block shows B's name without an image | RM Recommendation FP Local | service test + QA black box |
| AC3 | BR2 | Given FFO November 2026 is signed, when A signs TESTER November 2026, then both units have their own sign-off | RM Recommendation | service test |
| AC4 | BR2 | Given Projection P1 and P2 with WOs in December 2026, when the Prodev manager signs P1 December 2026, then P2 December 2026 stays unsigned | Prodev Recommendation | service test |
| AC5 | BR3 | Given a user without `forecast:rm:finalize`, when the user signs an RM unit, then 403 and no sign-off | - | route test |
| AC6 | BR3 | Given a user with `forecast:rm:finalize` but without `prodev:manage`, when the user signs a Prodev unit, then 403 | - | route test |
| AC7 | BR5 | Given FFO November 2026 signed by A with S1, when A uploads S2, then the block still shows S1 | RM Recommendation FFO | service test + QA black box |
| AC8 | BR5 | Given a WO approved by C with S3, when C deletes the signature, then the candidates box still shows S3 | Candidates | service test |
| AC9 | BR6 | Given FFO November 2026 signed by A, when B signs it, then 409 and A stays the signer | - | service test |
| AC10 | BR6 | Given an unsigned unit, when two sign requests arrive in parallel, then one succeeds and the other returns 409 | - | race test |
| AC11 | BR7 | Given FFO November 2026 signed by A, when B (with the key) revokes it, then the unit is unsigned and B can sign it | RM Recommendation FFO | service test + QA black box |
| AC12 | BR7 | Given an unsigned unit, when a user revokes it, then 404 | - | route test |
| AC13 | BR8 | Given FP_IMPORT January 2027 with no WO, when A signs it, then 422 "Belum ada Work Order untuk ditandatangani" | RM Recommendation FP Import | service test |
| AC14 | BR9 | Given FFO November 2026 signed, when a planner changes the quantity of one FFO WO of November 2026 from 100 to 120, then a read shows the unit stale with no signature | RM Recommendation FFO | service test + QA black box |
| AC15 | BR9 | Given FFO November 2026 signed, when a planner creates, resets, or deletes an FFO WO of November 2026, or a correction of one of its RMs is saved or cleared, then a read shows the unit stale (one case per change) | - | service test per change |
| AC16 | BR9 | Given FFO November 2026 signed, when an approver approves an FFO WO of November 2026, or a PO allocates it, then the sign-off stays valid | - | service test |
| AC17 | BR9 | Given FFO November 2026 signed, when a planner changes an FFO WO of December 2026, then November stays valid | - | service test |
| AC18 | BR10 | Given FFO November 2026 unsigned, when a reader opens it, then the block shows "Belum ditandatangani" | RM Recommendation FFO | UI test + QA black box |
| AC19 | BR11 | Given approver C with active signature S3, when C bulk-approves 5 WOs, then each of the 5 WOs stores S3 | Candidates | service test |
| AC20 | BR11 | Given approver D without an active signature, when D approves a WO, then the approval succeeds and stores no signature id | Candidates | service test |
| AC21 | BR12 | Given FFO November 2026 unsigned, when C approves an FFO WO of November 2026, then the approval succeeds | Candidates | service test (existing behavior) |
| AC22 | BR13 | Given a WO approved by C with S3, when a planner changes its quantity and it returns to DRAFT, then it has no approval signature | - | service test |
| AC23 | BR14 | Given a WO approved by C before the migration, when a reader opens the candidates screen, then C's box shows the name and approval time without an image | Candidates | QA black box |
| AC24 | BR15 | Given 4 APPROVED WOs in local November 2026 (C approved 3, D approved 1, D last), when a reader opens or prints the list, then one "Diketahui Oleh" box shows D, and "Disetujui Oleh" shows "( Direktur / CSCO )" | Candidates local | service test + UI test + QA black box |
| AC25 | BR15 | Given only DRAFT WOs in the list, when a reader prints it, then the "Diketahui Oleh" box has no name and "Disetujui Oleh" shows "( Direktur / CSCO )" | Candidates | UI test |
| AC26 | BR16 | Given A acts as planner E, when A signs a unit, then 403 and no sign-off | - | route test |
| AC27 | BR16 | Given A acts as approver E, when A approves a WO, then 403 and the WO stays DRAFT (behavior today) | - | route test (existing) |
| AC28 | BR17 | Given FFO November 2026 signed with S1, when a reader prints it, then the print shows S1 in the "Dibuat Oleh" box | RM Recommendation print | UI test + QA black box |
| AC29 | BR18 | Given A signs and then revokes FFO November 2026, then the activity log has two rows naming the unit and A | - | route test |

| AC30 | BR9 | Given RM X in FP_LOCAL with a November 2026 WO, and FP_LOCAL and FP_IMPORT November 2026 both signed, when the preferred supplier of X changes to an IMPORT supplier, then both units read as stale | RM Recommendation | service test |
| AC35 | BR9 | Given FFO November 2026 signed with a correction of RM X (quantity 50, reason "A"), when the correction reason changes to "B" and the quantity stays 50, then a read shows the unit stale | RM Recommendation FFO | service test |
| AC36 | BR20 | Given FP_LOCAL November 2026 signed by A, when an approver with only purchase keys opens or prints the local candidates of November 2026, then "Dibuat Oleh" shows A with A's signature and time | Candidates local | route test + UI test + QA black box |
| AC37 | BR20 | Given FP_IMPORT November 2026 unsigned (or stale), when a reader opens the import candidates of November 2026, then "Dibuat Oleh" shows "Belum ditandatangani" | Candidates import | service test + UI test |
| AC38 | BR21, BR24 | Given FFO December 2026 with 3 DRAFT WOs and no maker sign-off, when an approver opens the fragrance candidates of December 2026, then the 3 WOs are not listed and the info "FFO Desember 2026 belum diajukan pembuat" shows | Candidates fragrance | route test + QA black box |
| AC39 | BR25 | Given FFO December 2026 in DRAFT, when an approver calls approve for one of its WOs by API, then 422 `RECOMMENDATION_NOT_SUBMITTED` and the WO stays DRAFT | - | route test |
| AC40 | BR22 | Given FFO December 2026 DIAJUKAN, when the planner saves a new quantity for one of its WOs, then 409 "Rekomendasi sudah diajukan. Batalkan tanda tangan dulu." and nothing changes (one case per WO writer) | RM Recommendation | service test per writer |
| AC41 | BR23 | Given FFO December 2026 DIAJUKAN with 2 of 3 WOs APPROVED, when the planner revokes, changes WO 3, and signs again, then WOs 1 and 2 stay APPROVED and WO 3 is DRAFT | RM Recommendation | service test + QA black box |
| AC42 | BR23 | Given FFO December 2026 DIRILIS, when the planner revokes, then 409 and the stage stays DIRILIS | - | service test |
| AC43 | BR26 | Given FFO December 2026 DIAJUKAN with 2 of 3 WOs APPROVED, when the approver signs "Diketahui", then 422 `RECOMMENDATION_NOT_ALL_APPROVED`; after the third approval the sign succeeds and the stage is DIRILIS | Candidates fragrance, RM Recommendation | service test + QA black box |
| AC44 | BR26 | Given an approver with only the local key, when the approver signs FFO, then 403; signing FP_LOCAL is allowed | - | route test |
| AC45 | BR27 | Given FFO December 2026 DIRILIS and one WO in a PO draft, when the approver revokes, then 409; with no PO allocation the revoke succeeds and the stage is DIAJUKAN | - | service test |
| AC46 | BR28 | Given FFO December 2026 DIAJUKAN with all WOs APPROVED but no approver sign-off, when Purchase adds one of its WOs to a PO, then 422 `RECOMMENDATION_NOT_RELEASED`; after the approver sign-off it succeeds | Candidates fragrance | service test + QA black box |
| AC47 | BR29, BR9 | Given FFO December 2026 DIAJUKAN, when the approver saves a correction, then the maker sign-off stays VALID; in DIRILIS the correction is refused | Candidates fragrance | service test |
| AC48 | BR30 | Given November 2026 units with APPROVED WOs before the release, when Purchase opens the candidates, then those WOs are listed and can be added to a PO without signatures | Candidates | migration test + QA black box |
| AC49 | BR15 | Given FFO December 2026 DIRILIS with approver sign-off by C, when a reader opens or prints the Recommendation or the candidates, then "Diketahui Oleh" shows C with C's signature and time | RM Recommendation, Candidates | UI test + QA black box |
| AC50 | BR24 | Given FFO December 2026 DRAFT with a WO approved before the release by D (legacy) and a new DRAFT WO, when Purchase opens the fragrance candidates of December 2026, then the legacy WO is listed and D is in `approvers[]`; the DRAFT WO and any approver of a non-legacy WO of that unit are not in the response | Candidates fragrance | route test |
| AC31 | BR6 | Given FFO November 2026 with a stale sign-off of A, when B signs with the current fingerprint, then A's row ends and B's sign-off is valid | RM Recommendation FFO | service test |
| AC32 | BR19 | Given B loaded FFO November 2026 with fingerprint F1, and a planner then changes a WO (F2), when B signs with F1, then 409 and no sign-off is stored | - | service test |
| AC33 | BR10, BR15 | Given FFO November 2026 signed by A as maker and by C as approver (DIRILIS), when a reader opens or prints the RM Recommendation FFO, then the boxes are "Dibuat Oleh" A, "Diketahui Oleh" C (approver sign-off), "Disetujui Oleh" "( Direktur / CSCO )" | RM Recommendation FFO | UI test + QA black box |
| AC34 | BR17 | Given Projection P1 December 2026 signed by the Prodev manager, and Discontinue December 2026 signed by A, when a reader prints each screen, then each print shows the table and its "Dibuat Oleh" and "Disetujui Oleh" boxes | Prodev Recommendation, Discontinue | UI test + QA black box |

QA scope: report needed: black box AC1–AC50, white box BR1–BR30.

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Forged signer | The body names another user or a `signature_id` | The server ignores client identity; strict schema returns 422 `VALIDATION_ERROR` for unknown fields (validator default, api.md); signer comes from the token | BR4, S10 | route test | implemented |
| AB2 | Double submit | The same sign request twice or in parallel | One sign-off; the second returns 409 | BR6, S11 | race test | implemented |
| AB3 | Sign then edit race | A WO edit commits while a sign request runs on the same unit | The sign compares the fingerprint the user saw (BR19) and stores the fingerprint it read. A later read computes it again, so a sign-off of old content always reads as stale | BR9, BR19 | service test | implemented |
| AB4 | Cross-scope read | A user without the read key of the screen requests the signature data | 403; no presigned URL leaves the server | S05 | route test | implemented |
| AB5 | Signature under act-as | A superior signs or approves as a subordinate to place the subordinate's signature | Sign 403; approval stores no image | BR16 | route + service test | implemented |
| AB6 | Image reuse | A reader copies a presigned URL | The URL expires after `S3_PRESIGNED_TTL_SEC`; the URL is not stored in the print data beyond the response | S05 | accepted risk (documented) | implemented |
| AB7 | Gate bypass by API | Approve, correct, or add to PO a WO of a DRAFT or not-released unit by calling the endpoint directly | 422 `RECOMMENDATION_NOT_SUBMITTED` / `RECOMMENDATION_NOT_RELEASED`; nothing changes | BR25, BR28, S10 | route tests | implemented |
| AB8 | Edit after submit by API | PUT a WO quantity, reset, Prodev upsert or discard, Discontinue save on a DIAJUKAN or DIRILIS unit | 409; nothing changes | BR22 | service test per writer | implemented |
| AB9 | Recall vs approver sign race | The maker revokes while the approver signs "Diketahui" on the same unit | One wins; never DIRILIS without a valid maker sign-off, never a maker revoke under an approver sign-off | BR23, BR26, D12–D14 | held-lock race test | implemented |
| AB10 | Approver sign under act-as or without the mapped key | Sign "Diketahui" as another account, or for a group of another category | 403 (`ACT_AS_BLOCKED` or `FORBIDDEN`) | BR26, BR16 | route tests | implemented |
| AB11 | Release race | Purchase adds a WO to a PO while the approver revokes the release | One wins; never a PO allocation on a unit that is not DIRILIS | BR27, BR28, D14 | held-lock race test | implemented |
## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| D11 | `recommendation_sign_offs` is never deleted; a revoke or a replace ends the row ([data.md](data.md#delete-strategy-d11)). `user_signatures` rows in use are `Restrict` | The audit trail is the proof of the signature (Practice) |
| D12–D14 | No new lock. A stale sign-off is computed from a fingerprint on read ([flow.md](flow.md#unit-content-and-fingerprint)); the partial unique index and a guarded update decide parallel signs | No WO writer changes, and a planning group change is also caught (user decision 2026-11-23) |
| D13 | One active row per unit: three partial unique indexes and a scope-shape CHECK ([data.md](data.md#data-rules)) | The service check alone loses a race (AC10) |
| S11 | No `idempotency_key` on sign and revoke; a replay gets 409 `SIGN_OFF_EXISTS` or 404 | A sign posts no stock, money, or document number; the unique index makes it idempotent |
| S05 | A reader with the read key of a screen sees its signature images (ASSUMPTION A3); presigned URLs expire after `S3_PRESIGNED_TTL_SEC` | The same key already shows the names and the WO data |
| H06 | Additive only: new endpoints, new schemas, new enums; no field on an existing response | The existing strict responses stay readable by a deployed web build |
| H06 (workflow change) | Breaking for a deployed web build: the bulk approve code enum gains `RECOMMENDATION_NOT_SUBMITTED`, and an old web build that parses the strict enum fails on it. Deploy the API and the web together (as `docs/modules/purchase/wo-single-approval` BR15). The candidates list keeps its shape and only returns fewer rows; an old web build still works with it | The gate needs a reason code per bulk row; one deploy avoids a mixed version |
| D14 (workflow change) | Global lock order: `SUPPLIER_CATEGORY` (first statement where taken) → recommendation unit locks (ascending key) → the existing order of `docs/modules/purchase/wo-single-approval/README.md` D14 (PO → RM → warehouse → FG → period → WO). A writer reads the unit keys of its WOs without a lock, takes the unit locks, then its row locks, then checks the stage. Sign and revoke take the unit lock exclusive first | Keeps one acyclic order; the stage read after the lock is stable |
| J02 | Direct calls, no job | Each read is one set-based query per unit |
| A02, A01 (declared provider edges, 2026-12-08, [ADR 0030](../../../architecture/0030-cross-feature-imports-two-lanes.md)) | The sign-off gate stays in `forecast/internal/sign-off/` and `forecast/rm/internal/rm-work-order.shared.ts`. Three edges are declared on the S1 allow list: E1 `prodev/` → `forecast/internal/sign-off/` (9 imports: `prodev/recommendation/recommendation.service.ts`, `prodev/sign-off/sign-off.service.ts`, `prodev/work-order/work-order.service.ts`); E2 `purchase/po/` → `forecast/internal/sign-off/` (8 imports: `candidates.approvers.service.ts`, `candidates.service.ts`, `candidates.units.shared.ts`, `po.service.ts`); E3 `purchase/po/candidates/` → `forecast/rm/internal/rm-work-order.shared.ts` (1 import, `candidates.service.ts`). These edges are the recorded decision for the `internal/` folders `forecast/internal` and `forecast/rm/internal` | One sign-off domain serves the Recommendation, the Work Order approval, and the PO candidates. A lift to `src/lib/` would move 29 files and 4,268 lines (and 33 files and 4,601 lines for the work-order helper), including the RM planning scope code. The approve runs in the candidates transaction, so the call cannot split (user, Ready stop QA1 and QA2, 2026-12-08) |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | user request 2026-11-23; Problem and impact |
| C2 | Actors, permissions, scope | Clear | user answers 2026-11-23 (BR3, BR16); `permissions.ts:94`, `:107` |
| C3 | Scope and non-goals | Clear | user answers 2026-11-23 |
| C4 | Rules and examples | Clear | BR1–BR18, AC1–AC29 |
| C5 | Data, lifecycle, delete strategy | Clear | BR4–BR7, BR13, D11; table shape in design |
| C6 | States and transitions | Clear | unsigned → signed → unsigned (revoke or WO change); BR6, BR7, BR9 |
| C7 | UX flow and list mode | Clear | screens and blocks per screen (BR10, BR15, BR17); layout goes to `ui.md` in design. No new list screen, so no list mode question |
| C8 | Edge, failure, and abuse cases | Clear | AB1–AB6, AC10, BR8 |
| C9 | Integrations and background work | Clear | S3 presigned GET only; no job. A missing S3 object shows the name without image (design) |
| C10 | Non-functional, privacy, compliance | Clear | PP 71/2019 practice; AB6 accepted risk; BR18 |
| C11 | Impact on modules and the contract | Clear | Codebase findings: four screens, WO writers, `@erp/shared` response fields (H06 additive) |
| C12 | Terminology | Clear | "Sign-off" = "Tanda tangan Rekomendasi"; "Work Order", "Recommendation", "Projection" from `docs/product-context.md` |
| C13 | Completion signal | Clear | AC1–AC29 |

## Clarifications

### Session 2026-11-23

- Q: Whose signature is at the bottom of the Recommendation? → A: a sign-off per month and group, stored (user)
- Q: What does "Signature's === true" mean? → A: the user has an active signature in the profile (user)
- Q: Approver without a signature? → A: the approval proceeds; the box shows name and time (user)
- Q: Several approvers in one list? → A: one "Disetujui Oleh" box per approver (user). Superseded on 2026-11-24 by the QA round 2 session below: one "Diketahui Oleh" box with the latest approver (BR15, A5).
- Q: Who may sign? → A: `forecast:rm:finalize` (user); for Prodev: `prodev:manage` (user)
- Q: A WO change after the sign-off? → A: the sign-off ends automatically (user)
- Q: WOs approved before the release? → A: name only, no backfill (user)
- Q: Screens? → A: RM Recommendation, Candidates (Purchase), Prodev Recommendation, Discontinue (user)
- Q: Unit for Prodev and Discontinue? → A: Prodev per Projection, Discontinue per month (user)
- Q: Must the approval wait for the sign-off? → A: no (user)
- Q: Sign without a signature? → A: allowed, name only (user)
- Q: Does an approval end the sign-off? → A: no (user)
- Q: Act-as? → A: sign 403; approval stores no image, box shows "via act-as" (user)
- Q: Revoke and replace? → A: manual revoke, then sign again; sign on a signed unit 409 (user)
- Q: Sign a unit with no WO? → A: 422 (user)

### Session 2026-11-23 (design)

- Q: How does a sign-off end when the content changes? → A: fingerprint of the unit content, compared at each read; BR9 rewritten, the user-visible result is the same (user)
- Q: The Prodev Recommendation and Discontinue have no print. Signature on print? → A: build a new print for both (user)
- Q: "Disetujui Oleh" boxes on the Recommendation screens too? → A: yes, on RM, Prodev, and Discontinue (user)
- Q: How do signature images reach the screen and the print? → A: presigned URL, as in the profile (user)
- Fact: a WO approval under act-as already returns 403 (`candidates.route.ts:43-64`); BR16 and AC27 follow the code.

### Session 2026-11-23 (discovery, continued)

- ASSUMPTION A1: the Prodev unit is per Projection and per month, because a Prodev WO is unique per RM, month, and Projection (`schema.prisma:1025`). → applies unless the user says otherwise; the start bundle shows it.
- ASSUMPTION A2: the time in a "Disetujui Oleh" box is the latest approval time of that approver in the shown list. → applies; the start bundle shows it.
- ASSUMPTION A3: every reader with the read key of a screen sees the signature images of that screen. → applies; the start bundle shows it.
- ASSUMPTION A4: a Prodev sign-off needs only `prodev:manage` and a Work Order in the unit, in any Projection status. → applies; the start bundle shows it.

### Session 2026-11-24 (QA round 2, user)

- Q: Why do two "Disetujui Oleh" boxes appear on the RM print? → A: the boxes map to roles: "Dibuat Oleh" = the maker (sign-off), "Diketahui Oleh" = the WO approver, "Disetujui Oleh" = the COO or two levels above the maker, a wet signature for now. Screen and print. BR10 and BR15 rewritten; AC24, AC25, AC33 updated. (user)
- Q: Several approvers in one unit? → A: in practice only one person approves (user).
- ASSUMPTION A5: the system does not enforce one approver per unit (any holder of `candidate-approve` can approve). When a unit has more than one, "Diketahui Oleh" shows the approver of the latest approval; the others stay in the WO history. → applies. Superseded on 2026-11-24 by the workflow change: "Diketahui Oleh" is the approver sign-off of the unit (BR15, BR26).

### Session 2026-11-24 (workflow change, user)

- Q: Order of work? → A: the planner fills all WOs (DRAFT); approver and Purchase cannot see a unit until its maker signs; per Recommendation group (FFO can go first); then the approver checks (correction or approve); when all WOs are APPROVED and maker and approver have signed, the WOs go to Purchase, which groups them into POs as usual. BR21–BR28. (user)
- Q: Same branch or a new one? → A: same branch (user)
- Q: Which "category"? → A: the Recommendation groups (FFO, FP Import, FP Local, Kertas Tester), Prodev per Projection, Discontinue per month (user)
- Q: Approver signature? → A: a separate "Tandatangani" action by the approver after all WOs are APPROVED (BR26) (user)
- Q: WO change after the maker signs? → A: lock and recall: WOs are locked; the maker revokes, changes, and signs again (BR22, BR23) (user)
- Q: Corrections? → A: proposals; they do not make the maker sign-off stale (BR9 changed, BR29) (user)
- Q: Approvals when the maker recalls? → A: they stay, except a WO whose quantity changes (BR23) (user)
- Q: Data from before the release? → A: counts as DIRILIS (BR30) (user)
- Q: Approver sign key? → A: the candidates approve key of the mapped category (BR26) (user)
- Q: Where does the approver sign? → A: Kandidat WO and Recommendation (user)
- Q: Prodev and Discontinue? → A: same workflow (user)
- Q: What Purchase sees before the maker signs? → A: hidden, with an info line per unit (BR24) (user)
- ASSUMPTION A6: Prodev and Discontinue units hold WOs of several supplier categories; any of the three candidate-approve keys may sign "Diketahui" for them; Kertas Tester takes the local or the import key.
- ASSUMPTION A7: a recommendation correction is refused when the unit is DRAFT or DIRILIS.
- ASSUMPTION A8: a maker sign-off that turns stale (a planning group change) puts the unit back to DRAFT: hidden from the approver and Purchase until the maker signs again.
- Q: "Dibuat Oleh" on the candidates screen and print? → A: the sign-off of the main RM group of the category (local → FP Local, import → FP Import, fragrance → FFO); unsigned or stale → "Belum ditandatangani". BR20, AC36, AC37 added. (user)

### Session 2026-12-04 (caption change, user)

- Q: Which role does the "Disetujui Oleh" caption name? → A: the CSCO, not the COO. The caption is now "( Direktur / CSCO )" on every signature area, and the PO print column is "Sign of CSCO". BR10, AC24, AC25, AC33 updated. (user)

## Ready

Ready: 2026-11-23, user (re-opened 2026-11-24 for the workflow change; Ready again 2026-11-24, user) — the Definition of Ready holds (`feature-discovery` step 7). ASSUMPTION A1–A3 accepted with the Ready answer. Next: SA (`ui.md` requirements, `feature-design` step 6 part A).

## Open questions

- None.
