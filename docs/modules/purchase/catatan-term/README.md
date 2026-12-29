# Purchase — "Catatan" replaces "Alasan"

> **Since the Estimasi Pembelian job** (`docs/plans/2026-12-29-ppic-purchase-estimate.md`): the Kandidat WO page, its endpoints, the six candidate keys, and the old sign routes are removed. The unfinished legacy units move to the new flow at the release ([purchase-estimate README BR11–BR15](../../forecast/purchase-estimate/README.md)). Text in this module folder about them is history.

Status: implemented (`docs/plans/2026-11-23-purchase-catatan-term.md`) · UI delta: [ui.md](ui.md)
Owner modules: backend `apps/api/src/modules/application/purchase/`, contract `packages/shared/src/purchase/`, frontend `apps/web/src/features/purchase/`
Base path: `/api/app/purchase`
Branch: `bugfix/po-list-infinite-autoload` (Standard escalation on the same branch, user decision 2026-11-23)

## Purpose

Purchase screens and Purchase error messages call every free-text reason field "Alasan". The user wants the
term "Catatan" across the whole Purchase module. Only text changes; behavior, data, and the wire shape stay.

## Problem and impact

- Problem: the user prefers "Catatan" for the free-text explanation that Purchase actions ask for (user, 2026-11-23:
  "Ganti Alasan jadi \"Catatan\" coba check lainnya untuk Alasan ganti \"Catatan\"").
- Who: every Purchase user who drafts, amends, approves, cancels, receives, reverses, tracks, or pays a PO.
- Outcome: one term, "Catatan", on Purchase screens, print output, and Purchase error messages.
- Success signal: no Purchase screen, print, Purchase API message, or non-frozen Purchase schema message shows "Alasan" (QA black box and the AC11 grep; the frozen `compat-*` copies stay as they are).
- Non-goals: other modules (QC, Warehouse, Forecast, Inventory, Prodev, Outlet, auth); field keys, API fields,
  database columns, stored values; the frozen compatibility schemas (`compat-*`).
- Affected modules and data: `purchase` (po, receipt, tracking, settings, candidates). No data change.

## Codebase findings

- Exists: "Alasan" in 43 lines of `apps/web/src/features/purchase/**` (24 files), for example
  `po/components/actions/cancel-dialog.tsx` (3), `po/receipt/components/reversal-dialog.tsx` (4),
  `po/components/form/po-line-editor.tsx` (4: "Alasan Kuantitas Manual", "Alasan qty beda WO",
  "Alasan Override Harga", "Alasan Override"), `po/po-incomplete.ts` (4), `po/components/form/po-draft-diff.ts` (4),
  `po/components/po-print.ts:71` (`Alasan:` before a line's `manual_reason`), `po/components/form/po-draft-diff.ts:31-47` (`Alasan qty`, `Alasan harga`), `tracking/tracking-form.schema.ts` (2).
- Exists: API messages `apps/api/src/modules/application/purchase/po/po.service.ts:1590` ("Alasan pembatalan wajib
  diisi") and `purchase/tracking/tracking.service.ts:446,489,578,681` ("Alasan wajib diisi untuk …").
- Exists: contract messages `packages/shared/src/purchase/po/settings.schema.ts:16`, `po/term-document/term-document.schema.ts:17`,
  `po/amend/amend.schema.ts:46`, `po/reject-followup/reject-followup.schema.ts:22`. The wire shape does not change;
  only the `message` strings change. `compat-pre-discount/*.frozen.ts` stay frozen.
- Affected tests: 108 lines in 23 files under `apps/web/src/test/purchase/`; API tests that assert the messages, for
  example `apps/api/src/test/purchase/po/po.service.test.ts`, `receipt/receipt.routes.test.ts`,
  `po/po.reject-followup.test.ts`, `po/settings/approval-policy.routes.test.ts`, `po/po.correction-idempotency.test.ts`.
- Affected docs: 9 lines in `docs/modules/purchase/{wo-single-approval,tracking,flow-simplify,receipt-flow}/ui.md`
  and `wo-single-approval/README.md:170`.
- Collision: screens that already show another "Catatan" field: PO editor (PO notes), deletion audit
  (`po-deletion-audit-page.tsx`: "Alasan penghapusan" and "Catatan penghapusan"), request correction
  (`request-correction-rows.tsx`: "Catatan item", "Catatan"), tracking production (`tracking-production-dialog.tsx`:
  "Catatan kendala supplier"), PO print (`po-print.ts:55` prints the PO notes as "Catatan"), approval history
  (`po-approval-history.tsx:52`: "Catatan / Alasan:").
- Cross-module display: "Alasan QC" in the Purchase receipt screen shows a reason that the QC module records.
- Not found: "Alasan" in Prisma schema, migrations, or stored enum values for Purchase.
- Practice: one term has one meaning, and the feature `labels.ts` holds UI terms
  (`.agents/skills/frontend-design/references/ux-writing.md:9`). Required fields keep the required marker and a
  "wajib diisi" message (`docs/DESIGN.md` → DS-W wording; existing pattern "Qty Pesan wajib diisi").
- Recommendation: change text only, at each owner layer (FE label/placeholder/message, FE form schema, API service
  message, shared schema message), and add context to every renamed label on a screen that already has "Catatan".

## Actors and permissions

No change. Every action keeps its permission key and scope.

## Scope

In scope:
- Labels, placeholders, helper text, validation messages, history and audit labels, and print text in
  `apps/web/src/features/purchase/**` and `apps/web/src/app/(application)/purchase/**`.
- Purchase API error messages (`po.service.ts`, `tracking.service.ts`).
- Message strings of the non-frozen Purchase schemas in `packages/shared/src/purchase/**`.
- Tests that assert those texts, and the Purchase module docs that quote them.

Out of scope:
- Other modules and their screens (user decision 2026-11-23: scope "Purchase penuh").
- Field keys (`reason`, `manual_reason`, `override_reason`, …), API fields, database columns, stored values.
- `packages/shared/src/purchase/po/compat-*/*.frozen.ts` (frozen compatibility copies).

## Business rules

| ID | Rule | Source |
|---|---|---|
| BR1 | Every Purchase UI text that names a free-text reason uses "Catatan" in place of "Alasan": label, placeholder, helper, validation message, history label, and print text. | User, 2026-11-23 |
| BR2 | On a screen that already shows another "Catatan" text, the renamed label keeps its context ("Catatan umum", "Catatan koreksi", "Catatan kuantitas manual", "Catatan override harga"), and the existing text keeps "Catatan". When a renamed label would equal another text on the screen that names different content, that other text changes to name its own content (the deletion history card title becomes "Riwayat penghapusan"). A text that points to the same field, such as a submit checklist row or an error that names the field, keeps the field's own name. | User, 2026-11-23 ("Catatan + konteks"; "Judul → Riwayat penghapusan") |
| BR3 | A field that was required stays required, with the same rule and limit; only its text changes ("Catatan … wajib diisi"). | User, 2026-11-23 ("Ya, semua jadi Catatan"); no behavior change requested |
| BR4 | Purchase API error messages and the non-frozen Purchase schema messages in `@erp/shared` use "Catatan". | User, 2026-11-23 (scope "Purchase penuh") |
| BR5 | Field keys, API fields, database columns, and stored values do not change. | Non-goal; contract shape stays (H06) |
| BR6 | A QC reason that a Purchase screen shows is labelled "Catatan QC". | User, 2026-11-23 |
| BR7 | Screens and messages outside the Purchase module keep their current text. | User, 2026-11-23 (scope) |
| BR8 | Every free-text reason field of the PO request schemas in `@erp/shared` carries Indonesian messages for a missing value, empty input, and too-long input: "Catatan … wajib diisi" for a field the server requires, "Catatan … tidak boleh kosong" for an optional field that rejects an empty string, and "Catatan … maksimal 500 karakter". | User, 2026-11-23 ("Ya, beri pesan Indonesia"); finding: `packages/shared/src/purchase/po/po.schema.ts:111,115,182,265,318` have no message, so the API answers with the English Zod default |

## Acceptance criteria

| ID | BR | Example (Given / When / Then) | Proof |
|---|---|---|---|
| AC1 | BR1, BR3 | Given an ORDERED PO, when the user opens "Batalkan PO" and submits with an empty text, then the field is labelled "Catatan pembatalan" and the error reads "Catatan pembatalan wajib diisi"; the PO stays ORDERED. | FE UI test + QA BB |
| AC2 | BR4, BR3 | Given the cancel service is called with a blank `reason` (defense in depth behind the route schema), when it runs, then it throws `ValidationError` "Catatan pembatalan wajib diisi" and the PO stays unchanged. | API service test |
| AC3 | BR4 | Given an amend request with `reason: ""`, when the shared schema parses it, then the issue message is "Catatan amend wajib diisi". | shared test |
| AC4 | BR4 | Given a tracking correction without a reason, when the service runs, then the message starts with "Catatan wajib diisi untuk". | API test |
| AC5 | BR1, BR2 | Given a PO line whose quantity differs from the WO open quantity, when the editor shows the explanation field, then it is labelled "Catatan qty beda WO", and the PO header field keeps "Catatan". | FE UI test + QA BB |
| AC6 | BR1, BR2 | Given a deleted draft with a deletion text, when the deleted drafts page and its detail open, then the card title reads "Riwayat penghapusan", the column reads "Catatan penghapusan", and the detail reads "Catatan: <text>". | FE UI test |
| AC7 | BR1, BR2 | Given a PO line with a manual quantity text "Stok kosong", when the PO prints, then the line shows "Catatan qty: Stok kosong" and the PO notes keep the label "Catatan". | FE logic test |
| AC8 | BR6 | Given a receipt with a QC reject reason, when the Purchase receipt screen opens, then the column reads "Catatan QC". | FE UI test + QA BB |
| AC9 | BR5 (negative) | Given the cancel dialog submits "Rusak", when the request is sent, then the body still carries `reason: "Rusak"`. | FE service test (existing) |
| AC10 | BR7 (negative) | Given the QC incoming screen, when a reason error shows, then it still reads "Alasan …". | grep: no change outside Purchase |
| AC11 | BR1 (completion) | Given the branch, when a case-insensitive `rg -n -i "alasan"` runs over the Purchase source, the non-frozen shared Purchase schemas, and the Purchase API services, then it finds no match. | grep in QA |
| AC12 | BR8, BR3 | Given a cancel request without `reason`, or with `reason: ""`, when the route validates it, then the API answers 400 `VALIDATION_ERROR` ("Validasi gagal") whose `details` carry "Catatan pembatalan wajib diisi" (no English text; the cancel route requires `reason` and passes 400 at `apps/api/src/modules/application/purchase/po/po.route.ts:78-98`); given `reason` with 501 characters, then "Catatan pembatalan maksimal 500 karakter". | shared test + API route test |

## Abuse cases

N/A: text only; no input, permission, or data path changes (BR5).

## SOP decisions

| Rule | Decision |
|---|---|
| H06 contract | Message strings change; no field, type, or enum changes. FE and API keep compiling against the same types. |
| DS-W wording | Indonesian, sentence case, one term per meaning per screen (BR2). |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | User 2026-11-23 |
| C2 | Actors, permissions, scope | N/A | No permission or scope change |
| C3 | Scope and non-goals | Clear | User 2026-11-23 (Purchase penuh) |
| C4 | Rules and examples | Clear | BR1–BR8, AC1–AC12 |
| C5 | Data, lifecycle, delete strategy | N/A | No data change (BR5) |
| C6 | States and transitions | N/A | No state change |
| C7 | UX flow and list mode | Clear | Text only; screens listed in findings |
| C8 | Edge, failure, abuse | Clear | Collision screens (BR2), cross-module display (BR6) |
| C9 | Integrations and background work | N/A | No sheet, S3, queue, or integration text found with "Alasan" in Purchase |
| C10 | Non-functional, privacy, compliance | N/A | Audit content unchanged; labels only |
| C11 | Impact on modules and contract | Clear | Findings: FE, API, shared message strings, tests, docs |
| C12 | Terminology | Clear | "Catatan" approved by the user 2026-11-23 |
| C13 | Completion signal | Clear | AC1–AC11, AC11 grep |

## Clarifications

### Session 2026-11-23

- Q: How wide is the change? → A: Purchase penuh (FE + Purchase API messages + Purchase `@erp/shared` messages).
- Q: Do required fields also become "Catatan"? → A: Yes, all become "Catatan".
- Q: Which branch? → A: The same branch (`bugfix/po-list-infinite-autoload`), escalated to Standard.
- Q: Label on a screen that already has "Catatan"? → A: "Catatan + konteks"; the existing field stays "Catatan"; when equal, the existing one becomes "Catatan tambahan".
- Q: Label of the QC reason on Purchase screens? → A: "Catatan QC".
- Q (PLAN review r1 finding): reason fields of the PO request schemas have no message, so the API answers in English. Fix it here? → A: Yes, Indonesian messages (BR8, AC12).
- Clarification (fe CODE review r1, 2026-11-23): the first inventory searched "Alasan" case-sensitively and missed 8 lowercase UI texts and 6 internal API messages; ui.md → "Lowercase texts" adds them, and AC11 now searches case-insensitively. No rule changes.
- Clarification (PLAN review r2): the cancel route makes `reason` required (`po.route.ts:78-82`), so a missing `reason` stops at the route; BR8 covers the missing value, and AC2 tests the service rule directly.
- Clarification (DESIGN review r2): BR2 applies to texts that name different content; a checklist row that names the same field keeps the field's name (same meaning as the user's "Catatan + konteks" choice, which targeted two different fields).
- Q (design, reopened AC6): the deleted drafts card title "Catatan penghapusan" is a heading, not a field; it would equal the renamed column. → A: card title becomes "Riwayat penghapusan"; AC6 and BR2 updated.

## Ready

Ready: 2026-11-23, user (solo). Screens change (text only), so `feature-design` writes the ui.md delta next.

## Open questions

None.
