# Forecast — Signatures on the Recommendation and the Work Order approval

Status: planned ([2026-11-23-wo-recommendation-signature](../../../plans/2026-11-23-wo-recommendation-signature.md))
Owner modules: backend `apps/api/src/modules/application/forecast/rm/`, `forecast/discontinue/`, `prodev/work-order/`, `purchase/po/candidates/`; contract `packages/shared/src/forecast/`, `packages/shared/src/prodev/`, `packages/shared/src/purchase/po/candidates/`; frontend `apps/web/src/features/forecast/rm/`, `forecast/discontinue/`, `prodev/`, `purchase/po/candidates/`
Base path: set in `api.md` (design)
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
| RM planner | Sign and revoke the RM Recommendation of a month and group | `forecast:rm:finalize` | all | planned |
| RM planner | Sign and revoke the Discontinue Recommendation of a month | `forecast:rm:finalize` | all | planned |
| Prodev manager | Sign and revoke the Prodev Recommendation of a Projection and month | `prodev:manage` | all | planned |
| WO approver | Approve a WO; the approval stores the signature | `purchase:po:<category>:candidate-approve` (existing) | category of the route (existing) | planned |
| Reader | See the signatures on the screen and the print | the read key of each screen (existing) | existing | planned |

A system position passes every permission check. Do not use it to show a 403 or a hidden
control.

## Scope

In scope:
- Sign-off and revoke of a Recommendation unit (BR2).
- A signature snapshot on each sign-off and each WO approval (single and bulk).
- Signature blocks on the screen and the print of the four screens (BR10, BR11).

Out of scope:
- A certified electronic signature: needs a PSrE provider; not requested.
- A gate between sign-off and approval (user answer, BR12).
- A backfill for old approvals (user answer, BR9).
- "Diketahui Oleh" signer: not requested; the box keeps today's text.

## Business rules

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | A user "has a signature" when the user has an active `UserSignature` row (`deactivated_at` is null). There is no new setting. | user 2026-11-23 | service | planned |
| BR2 | A sign-off unit is: RM Recommendation per month, year, and planning group; Prodev Recommendation per Projection, month, and year; Discontinue Recommendation per month and year. | user 2026-11-23 (Prodev month: ASSUMPTION A1) | service + DB unique | planned |
| BR3 | Sign and revoke need `forecast:rm:finalize` for the RM and Discontinue units, and `prodev:manage` for the Prodev unit. | user 2026-11-23 | route | planned |
| BR4 | A sign-off stores the signer from the token (user, name, email), the UTC time, and the id of the signer's active `UserSignature` row at that time. A signer without an active signature can sign; the row stores no signature id. | user 2026-11-23 | service | planned |
| BR5 | A later upload or delete of a signature never changes a stored sign-off or a stored WO approval. The screen and the print show the stored `UserSignature` row. | practice (Codebase findings) | service | planned |
| BR6 | A unit has at most one active sign-off. A sign on a signed unit returns 409. The signer revokes first, then signs again. | user 2026-11-23 | service + DB unique | planned |
| BR7 | Revoke ends the active sign-off of a unit. It needs the key of BR3. A revoke of an unsigned unit returns 404. | user 2026-11-23 | service | planned |
| BR8 | A sign on a unit with no Work Order returns 422 "Belum ada Work Order untuk ditandatangani". | user 2026-11-23 | service | planned |
| BR9 | A WO change in a signed unit ends its sign-off in the same transaction: create, quantity change, reset, correction update or clear, and delete. An approval and a PO allocation do not end it. | user 2026-11-23 | service (every WO writer) | planned |
| BR10 | The Recommendation screen and print of each unit show the "Dibuat Oleh" block at the bottom: name, signature image when stored, and sign-off time. An unsigned unit shows "Belum ditandatangani". Screens: RM Recommendation per group, Prodev Recommendation, Discontinue. | user 2026-11-23 | API data + UI | planned |
| BR11 | A WO approval stores the id of the approver's active `UserSignature` row at that time, on the single and the bulk path. An approver without an active signature can approve; the row stores no signature id. | user 2026-11-23 | service | planned |
| BR12 | A WO approval never waits for a sign-off. | user 2026-11-23 | service (no change) | planned |
| BR13 | A WO back in DRAFT has no approval signature, the same as `approved_by` today. | `forecast/rm/rm-forecast.service.ts:258` | service | planned |
| BR14 | A WO approved before the release has no signature image. Its box shows the approver name and the approval time. No backfill. | user 2026-11-23 | migration (none) + UI | planned |
| BR15 | The candidates screen and print show one "Disetujui Oleh" box per distinct approver of the APPROVED Work Orders in the shown list, with name, signature image when stored, and approval time. | user 2026-11-23 (time: ASSUMPTION A2) | API data + UI | planned |
| BR16 | Under act-as, sign and revoke return 403. A WO approval under act-as stores no signature id; its box shows the target name and "via act-as <real actor>". | user 2026-11-23 | route (`forbidActAs`) + service | planned |
| BR17 | The print shows the same signatures as the screen. The print starts only after every signature image has loaded or failed. | user 2026-11-23 ("ketika di print juga langsung ada ttd") | UI | planned |
| BR18 | Sign and revoke write the activity log with the unit and the signer. | S02, `AGENTS.md` → Backend rules | controller | planned |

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
| AC14 | BR9 | Given FFO November 2026 signed, when a planner changes the quantity of one FFO WO of November 2026 from 100 to 120, then the unit is unsigned in the same transaction | RM Recommendation FFO | service test |
| AC15 | BR9 | Given FFO November 2026 signed, when a planner creates, resets, corrects, or deletes an FFO WO of November 2026, then the unit is unsigned (one case per writer) | - | service test per writer |
| AC16 | BR9 | Given FFO November 2026 signed, when an approver approves an FFO WO of November 2026, or a PO allocates it, then the sign-off stays | - | service test |
| AC17 | BR9 | Given FFO November 2026 signed, when a planner changes an FFO WO of December 2026, then November stays signed | - | service test |
| AC18 | BR10 | Given FFO November 2026 unsigned, when a reader opens it, then the block shows "Belum ditandatangani" | RM Recommendation FFO | UI test + QA black box |
| AC19 | BR11 | Given approver C with active signature S3, when C bulk-approves 5 WOs, then each of the 5 WOs stores S3 | Candidates | service test |
| AC20 | BR11 | Given approver D without an active signature, when D approves a WO, then the approval succeeds and stores no signature id | Candidates | service test |
| AC21 | BR12 | Given FFO November 2026 unsigned, when C approves an FFO WO of November 2026, then the approval succeeds | Candidates | service test (existing behavior) |
| AC22 | BR13 | Given a WO approved by C with S3, when a planner changes its quantity and it returns to DRAFT, then it has no approval signature | - | service test |
| AC23 | BR14 | Given a WO approved by C before the migration, when a reader opens the candidates screen, then C's box shows the name and approval time without an image | Candidates | QA black box |
| AC24 | BR15 | Given 4 APPROVED WOs in local November 2026 (C approved 3, D approved 1), when a reader opens or prints the list, then two "Disetujui Oleh" boxes show: C and D | Candidates local | service test + QA black box |
| AC25 | BR15 | Given only DRAFT WOs in the list, when a reader prints it, then no approver box has a name | Candidates | UI test |
| AC26 | BR16 | Given A acts as planner E, when A signs a unit, then 403 and no sign-off | - | route test |
| AC27 | BR16 | Given A acts as approver E with signature S5, when A approves a WO, then the WO stores no signature id and its box shows E and "via act-as A" | Candidates | service test + QA black box |
| AC28 | BR17 | Given FFO November 2026 signed with S1, when a reader prints it, then the print shows S1 in the "Dibuat Oleh" box | RM Recommendation print | UI test + QA black box |
| AC29 | BR18 | Given A signs and then revokes FFO November 2026, then the activity log has two rows naming the unit and A | - | route test |

QA scope: report needed: black box AC1–AC29, white box BR1–BR18.

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Forged signer | The body names another user or a `signature_id` | The server ignores client identity; strict schema returns 400 for unknown fields; signer comes from the token | BR4, S10 | route test | planned |
| AB2 | Double submit | The same sign request twice or in parallel | One sign-off; the second returns 409 | BR6, S11 | race test | planned |
| AB3 | Sign then edit race | A WO edit runs while a sign request runs on the same unit | The final state is never "signed" with content newer than the sign-off: either the edit ends the sign-off, or the sign waits for the edit and signs the new content | BR9, D12–D14 | held-lock race test | planned |
| AB4 | Cross-scope read | A user without the read key of the screen requests the signature data | 403; no presigned URL leaves the server | S05 | route test | planned |
| AB5 | Signature under act-as | A superior signs or approves as a subordinate to place the subordinate's signature | Sign 403; approval stores no image | BR16 | route + service test | planned |
| AB6 | Image reuse | A reader copies a presigned URL | The URL expires after `S3_PRESIGNED_TTL_SEC`; the URL is not stored in the print data beyond the response | S05 | accepted risk (documented) | planned |

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| D11 | A revoked sign-off is kept as history (design picks the shape); never hard-deleted | The audit trail is the proof of the signature (Practice) |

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
- Q: Several approvers in one list? → A: one "Disetujui Oleh" box per approver (user)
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
- ASSUMPTION A1: the Prodev unit is per Projection and per month, because a Prodev WO is unique per RM, month, and Projection (`schema.prisma:1025`). → applies unless the user says otherwise; the start bundle shows it.
- ASSUMPTION A2: the time in a "Disetujui Oleh" box is the latest approval time of that approver in the shown list. → applies; the start bundle shows it.
- ASSUMPTION A3: every reader with the read key of a screen sees the signature images of that screen. → applies; the start bundle shows it.

## Ready

Ready: 2026-11-23, user — the Definition of Ready holds (`feature-discovery` step 7). ASSUMPTION A1–A3 accepted with the Ready answer. Next: SA (`ui.md` requirements, `feature-design` step 6 part A).

## Open questions

- None.
