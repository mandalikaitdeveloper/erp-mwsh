# QC Incoming — count and decision entry, attachment preview

> 2026-12-14: the QC handover (Penyerahan RM) was removed from the code ([plan](../../../../docs/plans/2026-12-14-remove-qc-handover.md)). Text below about the handover is history.

Status: implemented, change 1 and change 2 (Koreksi Hitung, BR12–BR17) ([plan](../../../plans/2026-11-23-qc-count-decision-ux.md); branch `feature/qc-count-decision-ux`; UI: [ui.md](ui.md), API: [api.md](api.md), flow: [flow.md](flow.md))

Since 2026-12-16, [lot-inspection](../lot-inspection/README.md) replaces BR2–BR5, BR8, BR9, BR14, and BR16 with their acceptance criteria and abuse cases:
the count comes from the boxes, ERP no longer refuses a surplus above 10%, and a decision starts with the baris cacat. BR12, BR13, and BR15 of Koreksi Hitung stay.
Owner modules: backend `apps/api/src/modules/application/qc/` (`incoming/`, `attachment/`); contract `packages/shared/src/qc/` (`incoming/`, `attachment/`); frontend `apps/web/src/features/qc/` (`incoming/`, `attachment/`)
Base path: `/api/app/qc`
Plans: [2026-11-23-qc-count-decision-ux](../../../plans/2026-11-23-qc-count-decision-ux.md)

## Purpose

QC staff enter the quantity count and the quality decision of each Incoming lot. Today both
dialogs start empty, a counted lot can be counted again from the same button, and an attachment
opens only through an "Unduh" icon. This change gives each lot a one-click "Sesuai" path, a
shortfall or excess entry with a live final quantity, a GOOD default that follows REJECT, one
way to change a count (Koreksi), and a "Lihat" preview next to "Unduh".

## Problem and impact

- Problem: the count dialog has no quick path. The user ticks "Catat hitung lot ini", then
  "Jumlah fisik sesuai SJ", or types the full actual quantity. The final quantity is not shown
  (`apps/web/src/features/qc/incoming/components/incoming-count-dialog.tsx:40-50`).
- Problem: the decision dialog starts with empty GOOD and REJECT. The user types GOOD by hand
  and computes HOLD − REJECT in the head (`incoming-decision-dialog.tsx:44-45`).
- Problem: `Hitung Kuantitas` stays visible after every lot is counted. A second count posts a
  recount instead of a correction (`incoming-detail.tsx:71`, `incoming.service.ts:942`).
- Problem: the attachment row offers only "Unduh". The user expects to view the file first
  (`attachment-list.tsx:111-125`).
- Who has it: QC staff (count, decision) and every reader of QC attachments.
- Outcome: a count or a decision needs one choice per lot and shows its result before save. A
  count changes only through `Koreksi`. A file opens in a preview without a download.
- Success signal: the UIT cases of this README pass; no new recount event is posted after the
  merge.
- Non-goals: blind receiving (the SJ quantity stays visible); a change to the receive or the
  issue dialogs; a change to the PO coverage formula; a preview for non-QC documents.
- Affected modules and data: `qc` Incoming (count, decision), `qc` attachment (download);
  tables `qc_counts`, `qc_lots`, `qc_attachments` (no `schema.prisma` change; one migration relaxes the CHECK `qc_counts_reason_check`).

## Codebase findings

Exists:
- Count dialog: per lot "Catat hitung lot ini" (default on for an uncounted lot), "Jumlah fisik
  sesuai SJ" (default off), then `Jumlah aktual` and `Alasan selisih`
  (`incoming-count-dialog.tsx:40-50`, `:118-140`).
- The API reference quantity of a count is the item SJ quantity when the item has one lot, else
  the lot received quantity (`apps/api/src/modules/application/qc/incoming/incoming.service.ts:967-980`).
- `matches_sj` is refused for an item with several lots (`incoming.service.ts:977-979`,
  `QC_QUANTITY_MISMATCH`).
- The shared validator requires a reason on every count with `matches_sj = false`
  (`packages/shared/src/qc/incoming/incoming.schema.ts:184-186`).
- The API accepts a count on a counted lot (a recount) and posts the difference
  (`incoming.service.ts:985-988`; `docs/modules/purchase/receipt-flow/data.md:39`;
  tests `apps/api/src/test/qc/incoming/incoming.coverage.test.ts:84`, `:286`).
- A COUNT correction reverses the last active count. When no active count remains, the lot
  returns to uncounted (`counted_at = null`) (`incoming.service.ts:1201`, `:1266`).
- `canCount` checks only that the Incoming is received and has a lot
  (`apps/web/src/features/qc/incoming/components/incoming-detail.tsx:71`).
- Decision dialog: GOOD and REJECT start null. A lot with GOOD or REJECT above 0 is sent
  (`incoming-forms.ts:94-95`). The API refuses GOOD + REJECT above HOLD (`STOCK_INSUFFICIENT`).
- Attachment download: `GET /qc/attachment/:owner_type/:owner_slug/:attachment_slug/download`
  returns a signed URL with `Content-Disposition: inline`
  (`apps/api/src/modules/application/qc/attachment/attachment.service.ts:215-226`). The web list
  opens it in a new tab with an "Unduh" icon (`apps/web/src/features/qc/attachment/components/attachment-list.tsx:63-83`).
- Every attachment owner (INCOMING, ISSUE, HANDOVER) needs its owner key and the Purchase category
  read key of every PO behind it (`attachment.service.ts:63-83`).
- The web QC mutation hook reloads the detail only on a 409 (`apps/web/src/features/qc/incoming/qc-mutation.ts:72-74`);
  `showQCApiError` only sets form errors (`apps/web/src/features/qc/qc-form.ts:62-85`).
- `validate(...)` and `ValidationError` answer 422 `VALIDATION_ERROR` (`apps/api/src/lib/errors.ts:39`).
- One `AttachmentList` serves the owners INCOMING, ISSUE, and HANDOVER.
- Allowed file types: PDF, JPEG, PNG, WebP (`QC_ATTACHMENT_MIME_TYPES`).

Changed by qc/category-scope (2026-12-22): the QC check reads `qc:category:<category>:read`.

Reuse: `buildCountItems`, `buildDecisionItems`, `holdAfterDecision` (`incoming-forms.ts`),
`QCQty`, `qty` (`qc-ui.tsx`), `Dialog`, `CheckboxForm`, `InputForm`, `Button`, `presignUrl`
(`apps/api/src/lib/s3.ts:34`).

Not found: a preview component for files; a query parameter on the download route; a guard
against a count on a counted lot.

Practice:
- Practice: blind receiving hides the expected quantity until the count is entered, so the
  counter is not biased; it costs dock time and is applied by risk. Source: Racklify, "Blind
  receipt", <https://racklify.com/encyclopedia/blind-receipt-eliminating-bias-in-supply-chain-operations/>;
  Oracle Retail Xstore, "Receiving", <https://docs.oracle.com/en/industries/retail/retail-xstore-point-of-service/23.0/rpxsg/receiving.htm>.
  This change keeps the SJ quantity visible but needs an explicit choice per lot (BR1).
- Practice: a failed quality check asks for the failed quantity; the rest passes. Source: Odoo
  17, "Pass - Fail quality check", <https://www.odoo.com/documentation/17.0/applications/inventory_and_mrp/quality/quality_check_types/pass_fail_check.html>.
- Practice: `Content-Disposition: inline` shows the content in the browser; `attachment` saves
  it. Source: MDN, <https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Disposition>.

Recommendation: keep the count and decision contracts; change the entry in the web dialogs;
move the "reason required" rule to the server, where the reference quantity is known; refuse a
recount in the service; add an enum `disposition` query to the download route.

## Actors and permissions

No new permission key. No permission changes.

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| QC staff | Count a lot | `qc:incoming:count` and the Purchase category receive key of the PO | PO category grant | implemented (key) |
| QC staff | Decide a lot | `qc:incoming:decide` and the Purchase category read key of the PO (`incoming.service.ts:1404`) | PO category grant | implemented (key) |
| QC staff | Correct a count (Koreksi Hitung) | `qc:incoming:count` and the Purchase category receive key of the PO (BR15; change 2) | PO category grant | implemented |
| QC staff | Correct a receipt or a decision | `qc:incoming:correct`; a receipt correction also needs the Purchase category reverse key | PO category grant | implemented (key) |
| Reader | View and download a QC attachment | the owner read key (`qc:incoming:read`, `qc:issue:read`, or `qc:handover:read`) and the Purchase category read key of every PO behind the owner (`attachment.service.ts:78-82`) | PO category grant | implemented (key) |

Changed by qc/category-scope (2026-12-22): the QC check reads `qc:category:<category>:read`.

A system position passes every permission check. Do not use it to show a 403 or a hidden
control.

## Scope

In scope:
- The count dialog entry: "Sesuai" or "Ada Selisih" per lot, Kurang or Lebih, the live final
  quantity.
- The reason rule of a count: required only when the actual quantity differs from the
  reference quantity.
- `Hitung Kuantitas` only for uncounted lots; the API refuses a recount.
- The decision dialog entry: "Putuskan lot ini", GOOD = HOLD − REJECT.
- "Lihat" (preview dialog) and "Unduh" (saved file) on every QC attachment row.

Out of scope:
- Blind receiving: the user chose to keep the SJ quantity visible (Clarifications).
- The receive, issue, loan, and handover dialogs.
- Data that already holds several active counts on one lot: it stays; `Koreksi` reverses them
  one by one, last first.
- Preview of non-QC documents (PO term documents, Tracking).

## Business rules

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | In the count dialog each lot starts without a choice. The user picks "Sesuai" or "Ada Selisih" per lot after the physical count. A lot without a choice is not sent | user 2026-11-23; spec §7 (`docs/superpowers/specs/2026-10-16-qc-incoming-design.md:174-176`) | form | implemented |
| BR2 | The reference quantity of a lot is the item SJ quantity when the item has one lot, else the lot received quantity | `incoming.service.ts:967-977` | service, form | replaced by [lot-inspection](../lot-inspection/README.md) BR11 |
| BR3 | "Sesuai" on an item with one lot ("Sesuai SJ") records actual = SJ (`matches_sj`). "Sesuai" on an item with several lots ("Sesuai Diterima") records actual = the lot received quantity | user 2026-11-23 | form | replaced by [lot-inspection](../lot-inspection/README.md) BR1–BR12 |
| BR4 | "Ada Selisih" takes exactly one of Kurang or Lebih, above 0, and a reason. Final quantity = reference − Kurang + Lebih, shown live and sent as the actual quantity. Kurang is at most the reference quantity | user 2026-11-23 | form | replaced by [lot-inspection](../lot-inspection/README.md) BR1–BR12 |
| BR5 | A count needs a reason only when its actual quantity differs from the reference quantity | user 2026-11-23 | service (shared validator drops the rule) | replaced by [lot-inspection](../lot-inspection/README.md) BR12, BR24 |
| BR6 | `Hitung Kuantitas` shows only when a received lot has no active count and no RECEIVE correction. The dialog lists only those lots | user 2026-11-23 | page | implemented |
| BR7 | The API refuses a count on a lot that has an active count (409 `QC_LOT_ALREADY_COUNTED`). A changed count goes through `Koreksi` of the last count (BR12); the lot can be counted again when no active count remains | user 2026-11-23; `incoming.service.ts:1266` | service | implemented |
| BR8 | In the decision dialog each lot has "Putuskan lot ini", off by default. A lot that is off is not sent and stays HOLD | user 2026-11-23 | form | replaced by [lot-inspection](../lot-inspection/README.md) BR36, BR38: one save decides one lot, without the switch |
| BR9 | When "Putuskan lot ini" is on, GOOD starts at HOLD and follows max(HOLD − REJECT, 0) until the user types GOOD. Remaining HOLD = HOLD − GOOD − REJECT is shown live. GOOD + REJECT may not exceed HOLD | user 2026-11-23; API `STOCK_INSUFFICIENT` | form, service | replaced by [lot-inspection](../lot-inspection/README.md) BR36, BR38, BR39, BR42 |
| BR10 | Every QC attachment row (owners INCOMING, ISSUE, HANDOVER) has "Lihat" and "Unduh" for a reader. "Lihat" opens a preview dialog; "Unduh" saves the file | user 2026-11-23 | page | implemented |
| BR12 | `Koreksi` of a count takes the new count result in the same step: "Sesuai SJ" or "Sesuai Diterima", or "Ada Selisih" with Kurang or Lebih (BR2–BR4). The API reverses the last count and records the new count in one transaction; when any part fails, nothing changes | user 2026-11-23 (QA run 2) | service, form | implemented |
| BR13 | The Koreksi Hitung dialog has one required reason, "Alasan koreksi". It is the reason of the correction and, when the new result differs from the reference, the reason of the new count | user 2026-11-23 | form | implemented |
| BR14 | A count (or a Koreksi Hitung) above the PO remainder without an over-receipt reason is refused at the field "Alasan kelebihan terhadap sisa PO" with the message "Alasan kelebihan terhadap sisa PO wajib diisi" (422 `VALIDATION_ERROR`, details path `count_items.<n>.over_receipt_reason`) | user 2026-11-23 (QA finding Q4) | service, form | replaced by [lot-inspection](../lot-inspection/README.md) BR23, BR24 |
| BR15 | A COUNT correction (Koreksi Hitung, with or without a replacement) needs the same keys as a count: `qc:incoming:count` and the Purchase category receive key of the PO. `qc:incoming:correct` is not needed for it. RECEIVE corrections keep `qc:incoming:correct` and the category reverse key; DECISION corrections keep `qc:incoming:correct` | user 2026-11-23 (be security finding F5) | route, service, page | implemented |
| BR16 | When the counts of one PO item go above the PO remainder (inside the tolerance), the over-receipt reason is required only on the excess lots of that item in the request: a lot whose new quantity is above its quantity before this count (`accepted_qty` before a count; the source count's `previous_qty` for a Koreksi Hitung). When no lot of that item is in excess, it is required on the last lot of that item in the request whose coverage change is positive (so the reason is stored with that coverage row) | user 2026-11-23 (QA finding Q5) | service, form | replaced by [lot-inspection](../lot-inspection/README.md) BR24 |
| BR17 | The lot history labels a correction in Indonesian: "Koreksi penerimaan", "Koreksi hitung", "Koreksi keputusan" | user 2026-11-23 (QA finding Q6) | page | implemented |
| BR11 | The download route takes `disposition` = `inline` (default) or `attachment`. The signed URL carries that disposition | user 2026-11-23; MDN | route, service | implemented |

Changed by qc/category-scope (2026-12-22): the QC check reads `qc:category:<category>:read`.

## Acceptance criteria

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1 | Given a received lot (SJ 100, one lot) without a count, when the user opens `Hitung Kuantitas`, then neither "Sesuai SJ" nor "Ada Selisih" is chosen | `/qc/incoming/$slug` | FE logic test + QA black box |
| AC2 | BR1 | Given no lot has a choice, when the user clicks `Simpan Hitung`, then the dialog shows "Pilih Sesuai atau Ada Selisih pada minimal satu lot" and sends no request | `/qc/incoming/$slug` | FE logic test |
| AC3 | BR3 | Given an item with one lot, SJ 100, received 98, when the user clicks "Sesuai SJ" and saves, then the request has `matches_sj: true` and no `actual_qty`, and the lot accepted quantity becomes 100 | `/qc/incoming/$slug` | FE logic test; API test (existing, `incoming.count.test.ts:379`) |
| AC4 | BR3, BR5 | Given an item with lots B1 (received 30) and B2 (received 20), when the user clicks "Sesuai Diterima" on B1 and saves, then the request has `matches_sj: false`, `actual_qty: 30`, no reason, and the API returns 201 with count delta 0 | `/qc/incoming/$slug` | FE logic test; API test |
| AC5 | BR4 | Given SJ 100 on one lot, when the user picks "Ada Selisih", types Kurang 2 and a reason, then "Jumlah akhir 98" shows and the request has `actual_qty: 98` | `/qc/incoming/$slug` | FE logic test |
| AC6 | BR4 | Given SJ 100, when the user types Lebih 3 and a reason, then "Jumlah akhir 103" shows and the request has `actual_qty: 103` | `/qc/incoming/$slug` | FE logic test |
| AC7 | BR4 | Given "Ada Selisih" with Kurang 2 and Lebih 1, when the user saves, then the field shows "Isi Kurang atau Lebih, tidak keduanya" and no request is sent | `/qc/incoming/$slug` | FE logic test |
| AC8 | BR4 | Given SJ 100, when the user types Kurang 101, then the field shows "Kurang maksimal 100" and no request is sent | `/qc/incoming/$slug` | FE logic test |
| AC9 | BR4 | Given "Ada Selisih" with Kurang 0 and Lebih 0 (or both empty), when the user saves, then the field shows "Isi Kurang atau Lebih" and no request is sent | `/qc/incoming/$slug` | FE logic test |
| AC10 | BR5 | Given SJ 100 on one lot, when a client sends `matches_sj: false`, `actual_qty: 98`, and no reason, then the API returns 422 `VALIDATION_ERROR` with the issue "Alasan selisih wajib diisi" on `count_items.0.reason` and nothing changes | - | API test |
| AC11 | BR5 | Given SJ 100 on one lot, when a client sends `matches_sj: false`, `actual_qty: 100`, and no reason, then the API returns 201 with delta 0 | - | API test |
| AC12 | BR6 | Given an Incoming whose only lot is counted, when the user opens the detail, then `Hitung Kuantitas` is not shown | `/qc/incoming/$slug` | FE UI test + QA black box |
| AC13 | BR6 | Given lots B1 (counted) and B2 (not counted), when the user opens `Hitung Kuantitas`, then the dialog lists only B2 | `/qc/incoming/$slug` | FE UI test |
| AC14 | BR7 | Given a counted lot, when a client posts a count for it, then the API returns 409 `QC_LOT_ALREADY_COUNTED` "Lot <kode> sudah dihitung. Koreksi hitung terakhir untuk menghitung ulang.", HOLD and coverage do not change, and the web dialog reloads the detail and drops the lot | `/qc/incoming/$slug` | API test; FE UI test |
| AC15 | BR7 | Given a lot counted once (98 of 100), when the user corrects that count and counts again with Kurang 1, then the button shows again after the correction and the new count posts 99 | `/qc/incoming/$slug` | API test + QA black box |
| AC16 | BR8 | Given lots with HOLD 30 and HOLD 20, when the user turns on "Putuskan lot ini" only for the first and saves, then the request has one decision item and the second lot stays HOLD 20 | `/qc/incoming/$slug` | FE logic test |
| AC17 | BR9 | Given HOLD 98, when the user turns on "Putuskan lot ini", then GOOD shows 98; when the user types REJECT 3, then GOOD shows 95 and remaining HOLD 0; the request has GOOD 95, REJECT 3, and the reason | `/qc/incoming/$slug` | FE logic test |
| AC18 | BR9 | Given HOLD 98 and "Putuskan lot ini" on, when the user types GOOD 50 and then REJECT 3, then GOOD stays 50 and remaining HOLD shows 45 | `/qc/incoming/$slug` | FE logic test |
| AC19 | BR9 | Given HOLD 98, when the user types GOOD 98, REJECT 3, and a reject reason, then remaining HOLD shows −3 in the destructive color and the save shows "Keputusan lot … melebihi saldo HOLD"; given HOLD 98 and GOOD not typed, when the user types REJECT 100, then GOOD shows 0 and remaining HOLD −2 | `/qc/incoming/$slug` | FE logic test; API test (existing) |
| AC20 | BR10, BR11 | Given a PDF attachment, when the user clicks "Lihat", then a dialog shows the PDF and the request has `disposition=inline` (or none); given a PNG, then the dialog shows the image | `/qc/incoming/$slug`, `/qc/issue/$slug`, `/qc/handover/$slug` | FE UI test + QA black box |
| AC21 | BR10, BR11 | Given an attachment, when the user clicks "Unduh", then the request has `disposition=attachment` and the browser saves the file under its original name | same | FE logic test + QA black box |
| AC22 | BR11 | Given a reader, when a client sends `disposition=download`, then the API returns 422 `VALIDATION_ERROR` | - | API test |
| AC23 | BR10 | Given an INCOMING reader without the Purchase category read key, when the user opens the detail, then neither "Lihat" nor "Unduh" shows; a direct download call for any owner type gets 403 | `/qc/incoming/$slug` | FE UI test (existing gate) |

Changed by qc/category-scope (2026-12-22): the QC check reads `qc:category:<category>:read`.

| AC24 | BR12 | Given a lot counted 27 (received 30, no decision), when the user opens `Koreksi` on that count, chooses "Ada Selisih" with Kurang 2 and a reason, and saves, then one request reverses the 27 and records 28; HOLD becomes 28 and the lot stays counted | `/qc/incoming/$slug` | API test + FE UI test + QA black box |
| AC25 | BR12 | Given the same lot, when the user chooses "Sesuai Diterima" in `Koreksi`, then the new count is 30 with delta 0 against the reference | `/qc/incoming/$slug` | API test + FE logic test |
| AC26 | BR12 | Given a Koreksi Hitung whose new count is above the PO remainder without an over-receipt reason, when it is saved, then the API refuses it and neither the reversal nor the new count is recorded (HOLD and coverage unchanged) | `/qc/incoming/$slug` | API test |
| AC27 | BR12 | Given a client that sends a replacement count for another lot than the source count, or with `correction_kind` RECEIVE or DECISION, then the API returns 422 `VALIDATION_ERROR` and nothing changes | - | shared schema test + API test |
| AC28 | BR12 | Given a lot whose count has a decision, issue, loan, or handover, when the user opens `Koreksi` on the count, then the API refuses with the existing downstream message and nothing changes | `/qc/incoming/$slug` | API test (existing guard) |
| AC29 | BR13 | Given the Koreksi Hitung dialog, when the user saves without "Alasan koreksi", then the field shows "Alasan koreksi wajib diisi" and no request is sent; with a difference, the same text is sent as the correction reason and as the count reason | `/qc/incoming/$slug` | FE logic test |
| AC31 | BR15 | Given a user with `qc:incoming:count` and the category receive key but without `qc:incoming:correct`, when the user opens `Koreksi` on a count and saves, then the API answers 201; given a user with `qc:incoming:correct` but without `qc:incoming:count`, then `Koreksi` on a count is hidden and a direct API call gets 403; RECEIVE and DECISION corrections still need `qc:incoming:correct` | `/qc/incoming/$slug` | API test + FE UI test |
| AC32 | BR16 | Given PO item Holy Sweet 50 with B1 received 30 and B2 received 20, when the user counts B1 Sesuai Diterima (30) and B2 Lebih 2 (22) and saves without any over-receipt reason, then the API returns 422 with one detail on B2 only (`count_items.<n>.over_receipt_reason` of B2), and a save with a reason on B2 only returns 201 | `/qc/incoming/$slug` | API test + FE UI test + QA black box |
| AC33 | BR17 | Given a lot with a count correction, when the user opens the detail, then the history line reads "Koreksi hitung …", not "Koreksi COUNT" | `/qc/incoming/$slug` | FE UI test + QA black box |
| AC30 | BR14 | Given PO item Holy Sweet 50, lot B1 counted 30 (remainder 20), and lot B2 received 20, when the user counts B2 with Lebih 2 (22: above the remainder, inside the 10% tolerance) and saves without "Alasan kelebihan terhadap sisa PO", then that field shows "Alasan kelebihan terhadap sisa PO wajib diisi" (API 422, details path `count_items.0.over_receipt_reason`) | `/qc/incoming/$slug` | API test + FE UI test + QA black box |

QA scope: report needed: black box AC1–AC33, white box BR1–BR17.

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Recount around the UI | A client posts a count for a counted lot | 409 `QC_LOT_ALREADY_COUNTED`; no HOLD or coverage change | BR7 | API test | implemented |
| AB2 | Double submit | The same count request sent twice, or in parallel | One effect; the replay returns the same result (existing idempotency) | S11 | existing `incoming.count.test.ts:149` | implemented |
| AB3 | Silent difference | A client sends an actual quantity that differs from the reference without a reason | 422 `VALIDATION_ERROR`; nothing changes | BR5 | API test | implemented |
| AB4 | `matches_sj` on a multi-lot item | A client sends `matches_sj: true` for a lot of an item with several lots | 400 `QC_QUANTITY_MISMATCH` (existing) | BR3 | existing `incoming.count.test.ts:407` | implemented |
| AB5 | Header injection | A client sends a `disposition` value with CR/LF or another word | 422 `VALIDATION_ERROR`; only the enum reaches the header | BR11 | API test | implemented |
| AB7 | Replacement for another lot | A client sends a Koreksi Hitung whose replacement names another lot | 422 `VALIDATION_ERROR`; nothing changes | BR12 | API test | planned |
| AB9 | Changed replacement on a replayed key | A client resends a Koreksi Hitung with the same `idempotency_key` but another replacement quantity | 409 `IDEMPOTENCY_CONFLICT`; the replacement is part of the request hash | S11 | API test | planned |
| AB8 | Half correction | The replacement count fails a guard after the reversal step | One transaction: the reversal is rolled back; HOLD and coverage unchanged | BR12, D14 | API test | planned |
| AB6 | Cross-scope file | A reader without the owner key or a PO category read key requests a download | 403 as today (owner rules, `attachment.service.ts:78-82`) | S09 | existing attachment route tests | implemented |

Changed by qc/category-scope (2026-12-22): the QC check reads `qc:category:<category>:read`.

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| D12 | A lot moves uncounted → counted by a count, and counted → uncounted only by the correction of its last active count. A count on a counted lot is a wrong state: 409 `QC_LOT_ALREADY_COUNTED` (new code; the older QC guards keep their 400 `QC_STATE_INVALID`) | One path to change a count keeps the coverage and HOLD history readable (user 2026-11-23); a 409 lets the web hook reload the detail (`qc-mutation.ts:72-74`) |
| D13 | No database constraint backs "one active count per lot" | "Active" means a count without a correction row in another table; a partial unique index cannot express it, and data written before this change can hold several active counts. The locked check on `counted_at` (D14) enforces it for new data; `counted_at` is set and cleared only inside locked transactions |
| D14 | The recount guard runs after the lot lock inside the count transaction | A sequential recount with fresh versions reaches the guard (test `incoming.coverage.test.ts:84` changes to the new 409). Two parallel first counts still fail on the lot version first (409 `STALE_VERSION`, test `incoming.coverage.test.ts:286` keeps its expectation) |
| D13 (BR5) | The database CHECK `qc_counts_reason_check` is relaxed to `(matches_sj AND actual_qty = expected_qty) OR (NOT matches_sj AND (reason IS NOT NULL OR actual_qty = expected_qty))` | The old CHECK required a reason on every `matches_sj = false` row, which refuses "Sesuai Diterima" (AC4, AC11). The new CHECK backs BR5 in the database; every existing row stays valid (found at T7, user 2026-11-23) |
| S10 | The service decides whether a reason is required, from the reference quantity it already loads | The client cannot know the multi-lot reference for sure; the server owns the invariant |
| FS01 | The hidden `Hitung Kuantitas` button and the uncounted-only dialog are UX; BR7 in the service is the authority | `<Can>` and hidden controls are never authority |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | user request 2026-11-23; Problem and impact |
| C2 | Actors, permissions, scope | Clear | no key change; Actors and permissions |
| C3 | Scope and non-goals | Clear | user answers 2026-11-23 |
| C4 | Rules and examples | Clear | BR1–BR11, AC1–AC23 |
| C5 | Data, lifecycle, delete strategy | N/A | no schema change; counts stay append-only with corrections (S13) |
| C6 | States and transitions | Clear | BR6, BR7; `counted_at` set by a count, cleared by the last correction (`incoming.service.ts:1266`) |
| C7 | UX flow and list mode | Clear | dialogs only; no new list screen |
| C8 | Edge, failure, and abuse cases | Clear | AC7–AC9, AC14, AC19, AB1–AB6 |
| C9 | Integrations and background work | Clear | S3 signed URL only (`attachment.service.ts:224`); no job |
| C10 | Non-functional, privacy, compliance | Clear | audit through the existing count, decision, and correction events; no new data |
| C11 | Impact on modules and the contract | Clear | `@erp/shared` count validator (BR5), download query schema (BR11); `receipt-flow/data.md:39` doc change (BR7) |
| C12 | Terminology | Clear | Sesuai SJ, Sesuai Diterima, Kurang, Lebih, Jumlah akhir, Putuskan lot ini: user 2026-11-23 |
| C13 | Completion signal | Clear | AC1–AC23 |

## Clarifications

### Session 2026-11-23

- Q: Count dialog default? → A: no pre-checked choice; per lot a "Sesuai SJ" button or "Ada Selisih" with Kurang and Lebih, live final quantity (user)
- Q: Decision default? → A: GOOD = HOLD − REJECT, GOOD editable for a partial decision (user)
- Q: `Hitung Kuantitas` after the count? → A: shows only for uncounted lots; the API refuses a recount; a change goes through `Koreksi` (user)
- Q: Attachment view? → A: "Lihat" preview dialog and a separate "Unduh" with a new API disposition parameter (user)
- Q: Decision with several lots, how to keep an uninspected lot out of GOOD? → A: "Putuskan lot ini" per lot, off by default (user)
- Q: "Sesuai" for a lot of a multi-lot item? → A: "Sesuai Diterima" without a reason; a reason is required only when the actual quantity differs from the reference (user)
- Q: Kurang and Lebih both filled? → A: only one is allowed; field message otherwise (user)
- Q: Preview scope? → A: every QC attachment (INCOMING, ISSUE, HANDOVER) (user)
- ASSUMPTION: GOOD follows HOLD − REJECT until the user types GOOD; after that GOOD stays as typed → BR9
- ASSUMPTION: the preview dialog shows a PDF in a frame and an image as an image, and always offers "Buka di Tab Baru" and "Unduh" for a browser that cannot show the file inline
- Q: Control for the per-lot count choice? → A: shadcn `ToggleGroup` (`type="single"`, deselectable) added to `components/ui/` (DS-N04) (user, design)
- Decision (DESIGN r1 F3, D12): the recount refusal uses a new 409 `QC_LOT_ALREADY_COUNTED` with the message of AC14, not the 400 `QC_STATE_INVALID` of the older guards
- Q: Koreksi of a count — reverse only, then count again? → A: one dialog takes the new result; the API reverses and records it atomically (user 2026-11-23, after QA run 2)
- Q: Reasons in the Koreksi Hitung dialog? → A: one required "Alasan koreksi", used as the correction reason and as the count reason of a difference (user)
- Q: QA finding Q4 (over-receipt refusal at the form root, English wording)? → A: fix on this branch: 422 with a details path and an Indonesian message (user)
- Q: Which keys does a Koreksi Hitung need (be security F5)? → A: the same as a count: `qc:incoming:count` + category receive; not `qc:incoming:correct` (user 2026-11-23: "cukup count saja untuk hitung dan koreksi")
- Q: Which lots must carry the over-receipt reason (QA Q5)? → A: only the excess lots of the item; if none is in excess, the last lot of the item in the request (user 2026-11-23)
- Q: "Koreksi COUNT" in the lot history (QA Q6)? → A: Indonesian labels per correction kind (user)
- ASSUMPTION: the API keeps a correction without a replacement valid (additive contract change, H06); the web app always sends a replacement for a COUNT correction
- ASSUMPTION: GOOD while untouched is max(HOLD − REJECT, 0); it never goes below 0

## Ready

Ready: 2026-11-23, user — the Definition of Ready holds (`feature-discovery` step 7). Screens exist: `SA` writes the `ui.md` requirements next.

## Known gaps

- Issue and Handover detail pages show Lihat and Unduh without checking the Purchase category read
  key, because their response DTOs carry no PO category. The API refuses with 403, and the web app
  shows the error message. Pre-existing before this change; closing it needs a contract change
  (fe security finding 1, `docs/reviews/2026-11-23-qc-count-decision-ux-fe-security.md`).

Changed by qc/category-scope (2026-12-22): the QC check reads `qc:category:<category>:read`.

## Open questions

- None.
