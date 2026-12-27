# Purchase — Purchase Payment (slice PU5)

Status: Discovery (round 1 open, 2026-12-27). Not designed, not planned.
Owner modules: TBD in design. Expected: backend `apps/api/src/modules/application/purchase/payment/` (new), the existing
`purchase/po/payment-term/` and `purchase/po/term-document/`, `apps/api/src/lib/notification.ts`, `apps/api/src/worker.ts`;
contract `packages/shared/src/purchase/`; frontend `apps/web/src/features/purchase/payment/` (new).
Base path: TBD in design.
Plans: none yet.
Source: user request 2026-12-27 "Purchase — Scope Revisi dan Pengembangan" (cited as request §n). Slice split: PU5 owns
request items 24 Purchase Payment, 25 Payment Reminder, 26 Invoice Monitoring, 27 Forecast Payment (user 2026-12-27).
PRD row: not written by this launch (the launch may write only this folder); the orchestrator adds it.

## Purpose

Purchasing and Finance see the payment terms (termin) of a PO only inside the PO detail. Nobody sees which terms are due
today, overdue, or due next week across all PO, and nobody is reminded. This slice adds one `Purchase Payment` page
for all PO: dashboard totals, term schedule with a status, invoice monitoring, payment history, a weekly payment
forecast, and bell reminders before and after the due date (request §17, §20.1).

## Problem and impact

- Problem 1: no cross-PO view of terms. A term is visible only in the PO detail card `Termin Pembayaran`. The PO list
  has only a `payment_status` filter (`packages/shared/src/purchase/po/po.schema.ts:315`). Who: Purchasing and Finance.
- Problem 2: no due-date status. A term stores only `UNPAID | PAID` (`apps/api/prisma/schema.prisma:139`). Upcoming,
  due today, and overdue are not shown (request §17.5, §21.1 rows `Due Today`, `Overdue Payment`).
- Problem 3: no reminder. A late payment is found only when somebody opens the PO (request §17.6).
- Problem 4: no invoice monitoring. An invoice is a term file with a free-text title; no invoice number or date exists
  (`schema.prisma:2449-2475`). "Missing Invoice" cannot be computed (request §17.5, §17.7).
- Problem 5: no payment forecast. Finance cannot see the cash need per week (request §17.4).
- Outcome: one page shows the obligations by status and week; the bell reminds the right people at H-7, H-3, H-1, H,
  and after the due date.
- Success signal: for a test set of PO, the cards, the statuses, and the weekly totals equal the hand-computed values
  of the ACs below; each reminder stage gives one notification per recipient.
- Non-goals: term creation and term edit (they stay in the PO form and the amend, slices PU1 and PU3); PO approval;
  tracking; Purchase Request; Accurate (request P12); supplier credit or overpayment (termin-tracking Q4); payment edit
  (termin-tracking BR10); email or push messages.
- Affected data: read of `purchase_order_payment_terms`, `purchase_order_payments`, `purchase_order_payment_term_documents`,
  `purchase_orders`; new invoice data on the term document (Q7); new notification rows for reminders.

## Codebase findings

CodeGraph index created in this worktree (`codegraph init`, 5,278 files). Development data: not read (worker session;
`psql` is not allowed here, `docs/conventions/discovery.md` §1 item 6). The holder count of the recipient keys is not
read (L552); design must count it before the recipients are final.

Exists:
- Terms: `PurchaseOrderPaymentTerm` with `percent_of_total`, `due_date` (DATE), `amount`, `amount_idr`, `status`,
  `planned_amount*`, `paid_amount*`, `sort_order` (`apps/api/prisma/schema.prisma:2375-2402`). Status enum `UNPAID | PAID`
  (`schema.prisma:139`).
- Term rules: at most 20 terms, percentages total exactly 100 % (`packages/shared/src/purchase/po/po.schema.ts:104-110`).
  The term amounts are split from the supplier payable; the last term takes the rounding remainder
  (`apps/api/src/modules/application/purchase/internal/purchase-order.shared.ts:810-830`).
- Basis: `total_amount` = net goods + all added charges; `supplier_payable_amount` = net goods + charges billed by the
  supplier (`purchase-order.shared.ts:282`, `:284`). Charges billed by a third party are in the total only
  (`purchase-order.shared.ts:796-797`). The approval check compares the term sum with the supplier payable
  (`apps/api/src/modules/application/purchase/po/approval/completeness.utils.ts:59-62`).
- Terms are optional at submit and approve since the hotfix of 2026-11-04 (`completeness.utils.ts:34-39`). A draft that the
  Recommendation approve creates has no term (`apps/api/src/modules/application/purchase/po/po.service.ts:1897-1899`).
  So ordered PO without terms can exist: request status `Not Scheduled` is real.
- Payment ledger: `PurchaseOrderPayment` (append-only, cancel with a note, idempotency key, `paid_on`, `amount_idr`; no
  currency column) (`schema.prisma:2413-2447`). Routes `POST /:slug/payments` and `POST /:slug/payments/:payment_slug/cancel`
  behind the category `pay` keys (`apps/api/src/modules/application/purchase/po/payment-term/payment-term.route.ts:11-15`).
  Payable statuses: `MUTABLE_ORDERED_PO_STATUSES` (`payment-term.service.ts:134`). A deferred DB guard refuses a payment
  total above the term total: 409 `PAYMENT_TOTAL_EXCEEDED` (`payment-term.service.ts:30-52`). Rules: termin-tracking BR1–BR13.
- PO currency `SupplierCurrency` = IDR, USD, CNY, EUR, JPY (`schema.prisma:22-28`, `:2137`). Each PO has a locked
  `exchange_rate` and `*_idr` columns on PO, terms, and payments (`schema.prisma:2138-2152`, `:2382`, `:2422`).
- Term documents: types `SUPPLIER_INVOICE | PAYMENT_PROOF | OTHER`, title up to 120 characters, soft delete with a reason
  (`schema.prisma:2449-2475`). Upload, delete, and download routes: category `document` and `read` keys
  (`apps/api/src/modules/application/purchase/po/term-document/term-document.route.ts:24-32`). The document in the payment
  dialog is optional (`apps/web/src/features/purchase/po/components/payment/payment-document-fields.tsx:20`).
- PO category comes from the supplier: FRAGRANCE, IMPORT, or LOCAL (`purchase-order.shared.ts:133-138`). Keys
  `purchase:po:<category>:pay` and `:document` (`packages/shared/src/rbac/permissions.ts:163`, `:175`, `:187-190`). No
  Finance key exists.
- Audit: change types `PAYMENT_TERMS_AMENDED`, `PAYMENT_RECORDED`, `PAYMENT_CANCELLED`, `PAYMENT_TERM_DOCUMENT_ADDED`,
  `PAYMENT_TERM_DOCUMENT_REMOVED` (`schema.prisma:106-112`).
- Bell: `notifyAccounts(tx, { type, po_id, source, category, required_keys, excluded_account_ids })` writes one row per
  active account whose role holds every key (`apps/api/src/lib/notification.ts:29-56`). `Notification` has `po_id` NOT NULL
  and one source column per type; types `PO_PAYMENT_RECORDED`, `QC_COUNT_DIFFERENCE`, `QC_RECEIVE_DIFFERENCE`
  (`schema.prisma:5766-5806`). CHECK `notifications_source_check` names each type
  (`apps/api/prisma/migrations/20261222090100_qc_receive_notification/migration.sql:22-27`). The read filters by the PO
  categories the token reads (`apps/api/src/modules/application/me/notification/notification.service.ts:28-39`).
- The bell shows only for `purchase:tracking:read` holders
  (`apps/web/src/features/me/notification/components/notification-bell.tsx:20-21`).
- Cron precedent: a BullMQ repeatable job with `pattern` and `tz: "Asia/Jakarta"`
  (`apps/api/src/queues/exchange-rate.processor.ts:17-24`). The Jakarta calendar day helper: `jakartaDay`
  (`apps/api/src/lib/business-day.ts:9`).
- Menu: `PO Tracking` and `PO Delivery` need `purchase:tracking:read` plus a PO category read
  (`apps/web/src/components/layout/sidebar.config.ts:372-385`, `apps/web/src/features/purchase/tracking/tracking-access.ts:19`).
- Status precedent: tracking BR21 calls an item `Hampir Selesai` when ETA − today ≤ 7 (termin-tracking README BR21).

Not found:
- A cross-PO payment list, dashboard, forecast, or payment history endpoint or screen.
- A due-date status of a term; a stored or derived "overdue".
- Invoice number, invoice date, or invoice amount.
- A reminder job, a reminder notification type, a term source column on `Notification`.
- A Finance permission key or a payment read key.

Affected:
- `notifications` table, CHECK, and unique keys; `notifyAccounts` (new source kind); bell gate and its test (L625).
- `worker.ts` registration of a new repeatable job.
- Term document upload contract (`term-document.route.ts:24`) when Q7 adds invoice fields.
- PO detail card `Termin Pembayaran` if it shows the new status (request §20.3 `Payment`).

Practice:
- Practice: a payable is overdue when its due date is before the key date; on or after it, it is not yet overdue.
  [SAP Help — Overdue Payables KPI](https://help.sap.com/doc/saphelp_ssb_sfin_300/3.5/en-US/e9/b94353eb83a548e10000000a423f68/content.htm),
  [SAP Help — Overdue Payables configuration](https://help.sap.com/doc/saphelp_ssb_sfin_300/3.5/en-US/fd/47a9536b412109e10000000a441470/content.htm).
- Practice: aging shows overdue and not-due amounts per supplier and per currency.
  [SAP Help — Aging Analysis KPI](https://help.sap.com/doc/saphelp_ssb_sfin_300/3.5/en-US/83/7943539b47e344e10000000a423f68/content.htm),
  [Odoo — Vendor bills (aged payable, group by due date)](https://www.odoo.com/documentation/17.0/applications/finance/accounting/vendor_bills.html).
- Practice: a payment run pays overdue items on the run date; they are not left on their old date.
  [SAP Help — Payment program due date](https://help.sap.com/saphelp_46c/helpdata/en/57/8a7415dc4ad111950d0060b03c6b76/content.htm),
  [SAP Learning — Running the Payment Program](https://learning.sap.com/courses/configuring-additional-settings-in-financial-accounting-in-sap-s-4hana/running-the-payment-program).
- Practice: a cash flow forecast of payables uses open purchase orders, open vendor invoices, and their payment terms.
  [Microsoft Learn — Cash flow forecasting](https://learn.microsoft.com/uk-ua/dynamics365/finance/cash-bank-management/cash-flow-forecasting),
  [Odoo — Forecast future bills to pay](https://www.odoo.com/documentation/14.0/accounting/payables/misc/forecast.html).
- Practice: bill reminders are set relative to the due date, before or after it, with several reminders and chosen
  recipients. [Zoho Books — Reminders](https://www.zoho.com/books/help/settings/reminders.html),
  [Zoho Books — Automatic reminders for bills](https://www.zoho.com/en-ng/books/kb/reminders/auto-rem-for-bills.html).
- Practice: an invoice is matched with the PO and the goods receipt before payment (three-way match).
  [Microsoft Learn — Three-way matching policies](https://learn.microsoft.com/en-us/dynamics365/finance/accounts-payable/three-way-matching-policies),
  [NetSuite — Three-way matching](https://www.netsuite.com/portal/resource/articles/accounting/three-way-matching.shtml).
- Practice: purchasing, recording payables, and releasing payments are separate duties.
  [AGA — Payables fraud tool](https://www.agacgfm.org/Media/FraudTool/Payables.pdf),
  [Cornell — Segregation of Duties](https://finance.cornell.edu/node/904268).
- Practice: a foreign currency transaction is recorded at the rate of the transaction date (PSAK 10, now PSAK 221).
  [Binus — Memahami PSAK 10](https://accounting.binus.ac.id/2022/04/11/memahami-psak-10-tentang-mata-uang-fungsional/),
  [Binus — Penyajian selisih kurs menurut PSAK 10](https://accounting.binus.ac.id/2022/04/11/penyajian-selisih-kurs-menurut-psak-10/).
- Practice: input VAT is credited only with a valid tax invoice (Faktur Pajak) from the seller.
  [DJP — Pengkreditan Pajak Masukan per 1 Januari 2025](https://www.pajak.go.id/id/artikel/pengkreditan-pajak-masukan-1-januari-2025-begini-penjelasannya),
  [DJP — Tindak lanjut Pajak Masukan](https://pajak.go.id/id/coretaxpedia/tindak-lanjut-pajak-masukan).
- Practice: a BullMQ cron scheduler evaluates its pattern in the `tz` time zone.
  [BullMQ — Repeat options](https://docs.bullmq.io/guide/job-schedulers/repeat-options),
  [BullMQ — Job schedulers](https://docs.bullmq.io/guide/job-schedulers/).

Recommendation:
- Derive the term status at read time from today (Asia/Jakarta), `due_date`, `amount`, and `paid_amount`. Do not store it.
  A stored status needs a daily write job and drifts when the amend changes a due date or a payment changes
  `paid_amount` (L624: check later writes before a derived read). Derivation needs no migration for the status.
- Reuse the payment ledger and its rules unchanged. The page opens the existing `Catat Pembayaran` action.
- Reuse `notifyAccounts` with a new type and a term source; run the fan-out in one daily repeatable job.

### Weak points of the request

1. Request §17.2 says "Total PO"; the code splits terms from the supplier payable, which excludes third-party charges
   (`purchase-order.shared.ts:282-284`). The dashboard value and the outstanding differ by those charges → Q3.
2. Request §17.5 mixes a time state (Upcoming, Overdue) with a document state (Missing Invoice) and a payment state
   (Partially Paid). One term can be overdue, partly paid, and without an invoice at once → Q5.
3. Request §17.5 has no status for an unpaid term that is due later than the "Upcoming" window → Q5.
4. Terms are optional at submit and approve (`completeness.utils.ts:34-39`). Making them mandatory is a submit blocker of
   PU1 (item 29), not of this slice. This slice shows such a PO as `Not Scheduled`.
5. Underpayment of a term moves the remainder to the next term (termin-tracking BR6). So `Partially Paid` can stay only on
   the last term (BR7). The request example does not show this.
6. Request §17.6 asks for configurable timing and recipients. A settings screen is new code with no current consumer;
   role assignment already selects recipients by keys (`notification.ts:33-38`) → Q8.
7. Request §17.7 "Currency pembayaran tidak sesuai" cannot happen: a payment has no currency column and is always in the
   PO currency (termin-tracking BR1, `schema.prisma:2413-2447`). It becomes a non-goal.
8. Request §17.7 "Pembayaran melebihi outstanding balance" and "Total nominal termin tidak sesuai" exist already
   (termin-tracking BR3; `completeness.utils.ts:62`). No new rule.
9. The bell is hidden from accounts without `purchase:tracking:read` (`notification-bell.tsx:20-21`). A Finance recipient
   without that key would get rows it cannot see (L625).

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| Purchasing | Read the Purchase Payment page; receive reminders | Q2 (proposed `purchase:payment:read`) + `purchase:po:<category>:read` | PO category | planned (Q2) |
| Finance | Read the page; record and cancel a payment; receive reminders | Q1, Q2 (proposed: Finance role holds `purchase:po:<category>:pay` and the read keys) | PO category | planned (Q1, Q2) |
| Document holder | Upload an invoice with its data | `purchase:po:<category>:document` (existing) | PO category | implemented; invoice fields planned (Q7) |
| System (job) | Create reminder notifications once a day | none (worker) | all payable PO | planned |

A system position passes every permission check. It is not a reminder recipient for that reason alone (notification
README → Clarifications, "Hanya kunci eksplisit").

## Scope

In scope:
- One `Purchase Payment` menu page for all PO (request §20.1): dashboard cards, term schedule list with a derived status,
  outstanding and overdue lists, invoice monitoring, payment history, weekly forecast (request §17.1, §17.3–§17.5).
- Derived term status and the Missing Invoice flag (request §17.5, §21.1 rows `Due Today`, `Overdue Payment`).
- Invoice data on the supplier invoice document (Q7).
- Reminder notifications H-7, H-3, H-1, H, and overdue in the bell (request §17.6).
- Open the existing `Catat Pembayaran` action from the page (termin-tracking BR1–BR10 unchanged).

Out of scope:
- Term creation, term edit, and the submit blocker "Missing Terms" (PU1 item 29; PO form and amend unchanged).
- PO revision after Ordered and its approval (PU3); PO approval levels (PU3); tracking and delivery (PU4); Purchase
  Request (PU6); Accurate (request P12).
- Currency check of a payment (weak point 7). Payment edit. Supplier credit. Email or push.

## Business rules

Draft rules for round 1. Rules that wait for an answer name the question.

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | The page lists the payment terms of PO with status `ORDERED`, `PARTIALLY_RECEIVED`, or `RECEIVED`. A PO in `DRAFT`, `PENDING_APPROVAL`, or `CANCELLED` is not listed. A listed PO without terms shows one row with status `Not Scheduled`. | request §17.5; termin-tracking BR11; `completeness.utils.ts:34-39` | service | planned |
| BR2 | The remaining amount of a term is `amount − paid_amount`, in the PO currency. Its IDR remaining is `amount_idr − paid_amount_idr`. | `schema.prisma:2381-2392` | service | planned |
| BR3 | The term status is derived on each read, never stored. Today is the Asia/Jakarta calendar day. Remaining 0 → `Paid`; else today > due date → `Overdue`; else today = due date → `Due Today`; else due date − today ≤ 7 → `Upcoming`; else the status of Q5. | request §17.5; Practice (SAP overdue by key date); Recommendation | service, shared function | planned (Q5) |
| BR4 | The "Upcoming" window is 7 days. Default from request §17.6 (first reminder at H-7) and termin-tracking BR21 (`Hampir Selesai` at ≤ 7 days). | request §17.6; termin-tracking BR21 | shared function | planned |
| BR5 | The dashboard shows six cards over the filtered PO: Total Purchase Value (Σ value of Q3), Total Paid (Σ active payments), Outstanding (value − paid), Due Today, Upcoming, and Overdue (each Σ remaining of the terms in that status, with the term count). | request §17.3; Q3 | service, UI | planned (Q3) |
| BR6 | Amounts in different currencies are never added. Each card shows one amount per currency. An IDR line follows Q4. | request §17.3; Q4 | service, UI | planned (Q4) |
| BR7 | The forecast splits one month into four periods: days 1–7, 8–14, 15–21, and 22 to the month end. Each period shows the Σ remaining of unpaid terms with a due date in it, per currency, and a total. The default month is the current month. | request §17.4 | service, UI | planned |
| BR8 | In the forecast, a term that is overdue today is shown in one row `Terlambat` above the periods, not in its past period. | Practice (SAP payment run date) | service, UI | planned |
| BR9 | A term has the flag `Missing Invoice` when it has no active `SUPPLIER_INVOICE` document and its status is `Upcoming`, `Due Today`, `Overdue`, or it has a paid amount above 0. | request §17.5, §17.7; Practice (three-way match); Q5, Q6 | service | planned (Q5, Q6) |
| BR10 | A missing invoice does not block a payment. | Q6 (default); `payment-document-fields.tsx:20` | service | planned (Q6) |
| BR11 | A supplier invoice document stores an invoice number and an invoice date, as Q7 decides. | request §17.1 "Invoice Monitoring"; Q7 | contract, service | planned (Q7) |
| BR12 | A daily job at 08:00 Asia/Jakarta creates reminders for unpaid terms of listed PO at H-7, H-3, H-1, and H (due day), and overdue reminders as Q8 decides. A term with remaining 0 gets no reminder. | request §17.6; Practice (Zoho reminders, BullMQ `tz`); Q8 | job | planned (Q8) |
| BR13 | Each reminder is one notification per recipient, term, stage, and due date. A repeated or parallel job run writes no second row. A due date that the amend changes starts the stages again for the new date. | S11; `notification.ts:47-54` | job, DB unique key | planned |
| BR14 | When the job missed a day, the next run sends only the latest reached stage that is not sent for that due date. Earlier missed stages are skipped. | ASSUMPTION A1 | job | planned |
| BR15 | Reminder recipients follow Q8. A recipient sees the bell; the bell gate includes the recipient keys. | Q8; L625; `notification-bell.tsx:20-21` | service, UI | planned (Q8) |
| BR16 | A derived status change writes no activity log row. The logged events stay: terms amended, payment recorded, payment cancelled, document added, document removed. | request §22; `schema.prisma:106-112` | none (existing) | planned |
| BR17 | The page shows only PO of the categories that the token reads. Recording a payment keeps the category `pay` key check. | S05; termin-tracking BR11; Q1, Q2 | route, service | planned (Q1, Q2) |
| BR18 | `Catat Pembayaran` on the page uses the existing endpoint and its rules (termin-tracking BR1–BR10). No payment rule changes. | termin-tracking BR1–BR10 | none (existing) | planned |

## Acceptance criteria

Base example (request §17.2): PO-A, currency IDR, supplier payable Rp100.000.000, terms 30 % due 5 Jan 2027, 40 % due
15 Jan 2027, 30 % due 30 Jan 2027 (amounts Rp30.000.000, Rp40.000.000, Rp30.000.000). One payment Rp30.000.000 on 4 Jan 2027.

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1 | Given PO-B `ORDERED` without terms and PO-C `DRAFT` with terms, when the page loads, then PO-B shows one row `Not Scheduled` and PO-C is not listed | `Purchase Payment` | service test |
| AC2 | BR3, BR4 | Given PO-A and today 15 Jan 2027, when the page loads, then term 1 is `Paid`, term 2 is `Due Today` with remaining Rp40.000.000, and term 3 (15 days left) has the status of Q5 | `Purchase Payment` | shared function test |
| AC3 | BR3, BR4 | Given PO-A and today 23 Jan 2027, when the page loads, then term 2 is `Overdue` (8 days) and term 3 is `Upcoming` (7 days left) | `Purchase Payment` | shared function test |
| AC4 | BR3 | Given PO-A and today 16 Jan 2027, when the page loads, then term 3 (14 days left) is not `Upcoming` | `Purchase Payment` | shared function test |
| AC5 | BR5 | Given PO-A only and today 15 Jan 2027, when the dashboard loads, then Total Purchase Value Rp100.000.000, Total Paid Rp30.000.000, Outstanding Rp70.000.000, Due Today Rp40.000.000 (1 term), Upcoming Rp0, Overdue Rp0 | `Purchase Payment` | service test |
| AC6 | BR6 | Given PO-A (outstanding Rp70.000.000) and PO-D in USD with outstanding USD 5,000.00 at locked rate 16,000, when the dashboard loads, then Outstanding shows "Rp70.000.000" and "USD 5,000.00" as two lines and never one added amount; with Q4 option 1 the IDR line shows Rp150.000.000 | `Purchase Payment` | service test |
| AC7 | BR7 | Given unpaid IDR terms due 3 Jan (Rp150.000.000), 10 Jan (Rp250.000.000), 18 Jan (Rp125.000.000), 25 Jan (Rp200.000.000), 31 Jan (Rp100.000.000) and today 1 Jan 2027, when the forecast for January 2027 loads, then the periods show Rp150.000.000, Rp250.000.000, Rp125.000.000, Rp300.000.000, and total Rp825.000.000 | `Purchase Payment` | service test |
| AC8 | BR8 | Given the AC7 terms, the 3 Jan term still unpaid, and today 9 Jan 2027, when the January forecast loads, then row `Terlambat` shows Rp150.000.000 and period 1–7 shows Rp0 | `Purchase Payment` | service test |
| AC9 | BR9 | Given PO-A term 2 without a `SUPPLIER_INVOICE` document and today 9 Jan 2027 (6 days left), when the page loads, then term 2 has `Missing Invoice`; term 3 (21 days left, no invoice) has no flag | `Purchase Payment` | service test |
| AC10 | BR9 | Given term 2 gets a `SUPPLIER_INVOICE` document and the document is then deleted with a reason, when the page loads, then term 2 has `Missing Invoice` again | `Purchase Payment` | service test |
| AC11 | BR10 | Given term 2 without an invoice, when a payer records Rp40.000.000, then the API answers 201 and term 2 is `Paid` with `Missing Invoice` | PO detail, `Purchase Payment` | route test |
| AC12 | BR12 | Given term 2 (due 15 Jan 2027) unpaid, when the job runs on 8, 12, 14, and 15 Jan 2027, then each run creates one stage (H-7, H-3, H-1, H) per recipient | - | job test |
| AC13 | BR12 | Given term 2 paid in full on 13 Jan 2027, when the job runs on 14 Jan 2027, then no H-1 reminder is created | - | job test |
| AC14 | BR13 | Given the job ran on 12 Jan 2027, when it runs again on the same day, or two runs start together, then the H-3 rows stay one per recipient | - | job test |
| AC15 | BR13 | Given the H-3 reminder of due date 15 Jan 2027 was sent and the amend moves the due date to 25 Jan 2027, when the job runs on 18 Jan 2027, then one H-7 reminder for 25 Jan 2027 is created | - | job test |
| AC16 | BR14 | Given the worker was down on 12 Jan 2027 and term 2 is due 15 Jan 2027, when the job runs on 13 Jan 2027, then it creates the H-3 reminder once; on 14 Jan 2027 it creates H-1 | - | job test |
| AC17 | BR15 | Given a Finance recipient without `purchase:tracking:read`, when a reminder for it exists, then the bell shows and lists the reminder | topbar bell | UI test |
| AC18 | BR17 | Given an account that reads only LOCAL PO, when it opens the page, then no IMPORT or FRAGRANCE term is listed or counted in a card | `Purchase Payment` | route test |
| AC19 | BR18 | Given PO-A with outstanding Rp70.000.000, when a payer records Rp70.000.001 from the page, then the API answers 422 and nothing is stored (termin-tracking BR3) | `Purchase Payment` | route test |
| AC20 | BR16 | Given term 2 changes from `Upcoming` to `Due Today` at midnight, when the PO timeline loads, then no new change row exists | PO detail | service test |

QA scope: report needed: black box AC1–AC20, white box BR1–BR18 (confirmed at design).

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Cross-category read | An account with only LOCAL read requests the list, a card total, or the forecast with an IMPORT filter | IMPORT rows absent; totals exclude them | S05, BR17 | route test | planned |
| AB2 | Reminder of another account | P2 marks P3's reminder read by its slug | 404; P3's `read_at` stays null | S09, notification BR32 | route test | planned |
| AB3 | Double job run | Two workers run the daily job at the same time | One row per recipient, term, stage, and due date | S11, D14, BR13 | job test | planned |
| AB4 | Cross-scope reminder | A recipient loses the IMPORT read after the reminder is written | The reminder is not listed or counted (notification BR32) | S05, S09 | route test | planned |
| AB5 | Tampered invoice data | Client sends an invoice date after today or an invoice number of 0 characters | 422 at that field; nothing is stored | S10, BR11 | route test | planned (Q7) |

## SOP decisions

Draft; design confirms them.

| Rule | Decision | Reason |
|---|---|---|
| D11 | Reminders are never deleted (as notification D11) | One inbox rule for every type |
| J01 | The daily reminder fan-out runs in a BullMQ repeatable job with a Redis `SET NX` lock | Many terms per run; outside a request |
| S11 | No idempotency key on reads; the reminder unique key makes the job idempotent | BR13 |
| H06 | New endpoints only; existing PO and payment responses do not change | Additive |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | request §17; Problem and impact |
| C2 | Actors, permissions, scope | Missing | Q1, Q2, Q8 |
| C3 | Scope and non-goals | Clear | SCOPES.md (user 2026-12-27); Scope |
| C4 | Rules and examples | Partial | BR1–BR18 drafts; Q3–Q8 change BR5, BR6, BR9–BR12, BR15 |
| C5 | Data, lifecycle, delete strategy | Partial | Q7 (invoice data); reminder rows follow notification D11 |
| C6 | States and transitions | Partial | Derived status BR3; Q5 |
| C7 | UX flow and list mode | Missing | List mode per screen is an open decision (`AGENTS.md`); asked at design |
| C8 | Edge, failure, and abuse cases | Partial | AB1–AB5; A1 (missed day); job failure handling at design |
| C9 | Integrations and background work | Partial | BR12–BR14; Q8 |
| C10 | Non-functional, privacy, compliance | Partial | Currency (Q4); Faktur Pajak practice (Q6, Q7); volume not read |
| C11 | Impact on modules and the contract | Clear | Codebase findings → Affected |
| C12 | Terminology | Partial | New UI terms from request §17.5 need approval: Q5 |
| C13 | Completion signal | Partial | AC1–AC20; final after round 1 |

## Clarifications

### Session 2026-12-27 (round 1, open)

Request pending items that touch this slice: P09 → Q1. P07 (PO revision after partial receiving) changes terms
through PU3; this slice follows the current terms (BR13). P01–P06, P08, P10–P12 do not touch this slice.

**Q1 — C2: Siapa yang mencatat pembayaran aktual ke supplier (request P09)?**
Kenapa penting: menentukan key dan role yang boleh `Catat Pembayaran` dan `Batalkan Pembayaran`.
1. Finance mencatat; key `purchase:po:<kategori>:pay` yang sudah ada diberikan ke role Finance, Purchase hanya melihat (rekomendasi) — tanpa key baru, RBAC berbasis role (`permissions.ts:163`); pemisahan tugas pembelian dan pencatatan [AGA Payables, Cornell SoD]
2. Purchase dan Finance sama-sama boleh mencatat (key yang sama di dua role) — paling cepat, tanpa pemisahan tugas
3. Purchase mencatat, Finance menyetujui setiap pembayaran (maker-checker) — kontrol paling kuat, butuh status dan alur baru

**Q2 — C2: Key apa yang membuka halaman Purchase Payment?**
Kenapa penting: halaman memuat total uang dan forecast lintas PO; menentukan siapa yang melihat menu.
1. Key baru `purchase:payment:read` plus key read kategori PO (rekomendasi) — pola sama dengan PO Tracking (`tracking-access.ts:19`, `sidebar.config.ts:372-377`)
2. Cukup key read kategori PO (`purchase:po:<kategori>:read`) — semua pembaca PO melihat data pembayaran
3. Hanya pemegang key `pay` kategori — Purchase tanpa key bayar tidak bisa memonitor

**Q3 — C4: Nilai apa yang dipakai untuk "Total Purchase Value", "Outstanding", dan pengecekan total termin?**
Kenapa penting: request §17.2 menyebut "Total PO", tetapi termin dan pembayaran dihitung dari supplier payable, tanpa biaya pihak ketiga.
1. Supplier payable (barang + biaya yang ditagih supplier) untuk semua kartu dan pengecekan (rekomendasi) — sama dengan basis termin dan BR3 pembayaran (`purchase-order.shared.ts:284`, `completeness.utils.ts:62`)
2. Total PO untuk kartu "Total Purchase Value", supplier payable untuk Outstanding dan termin — kartu cocok dengan total PO, tetapi Value − Paid ≠ Outstanding
3. Total PO untuk semua, termin juga dihitung dari total PO — mengubah aturan approval dan pembayaran yang sudah berjalan

**Q4 — C10: Bagaimana menampilkan total dari PO dengan mata uang berbeda?**
Kenapa penting: request §17.3 meminta tampil terpisah kecuali ada konversi yang disepakati.
1. Satu baris per mata uang, ditambah satu baris "Ekuivalen IDR" dari kurs terkunci tiap PO (rekomendasi) — kolom `*_idr` sudah ada (`schema.prisma:2382`, `:2422`); PSAK 10/221 memakai kurs tanggal transaksi [Binus PSAK 10]
2. Hanya satu baris per mata uang, tanpa total IDR — sesuai teks request, tetapi tidak ada satu angka kebutuhan kas
3. Per mata uang plus ekuivalen IDR dengan kurs hari ini (`ExchangeRateHistory` terbaru) — lebih dekat ke kas aktual, angka berubah tiap hari

**Q5 — C6/C12: Bagaimana bentuk status termin?**
Kenapa penting: request §17.5 tidak punya status untuk termin belum dibayar yang jatuh tempo lebih dari 7 hari lagi, dan satu termin bisa `Overdue`, dibayar sebagian, dan tanpa invoice sekaligus.
1. Satu status waktu: `Not Scheduled`, `Scheduled` (baru), `Upcoming`, `Due Today`, `Overdue`, `Paid`; ditambah dua tanda terpisah `Partially Paid` dan `Missing Invoice` (rekomendasi) — SAP memisahkan overdue dan not due per tanggal kunci [SAP Overdue Payables]; tidak ada informasi yang hilang
2. Satu status tunggal dengan prioritas `Paid` > `Missing Invoice` > `Overdue` > `Due Today` > `Partially Paid` > `Upcoming`; termin di atas 7 hari tanpa status — sama persis dengan daftar request, tetapi status menyembunyikan kondisi lain
3. Status tunggal; semua termin belum jatuh tempo memakai `Upcoming` tanpa batas 7 hari — sederhana, tetapi kartu "Upcoming" memuat semua termin masa depan

**Q6 — C4: Apakah invoice supplier wajib sebelum pembayaran?**
Kenapa penting: request §17.7 menyebut "Invoice belum tersedia apabila diwajibkan"; wajib berarti pembayaran ditolak tanpa invoice.
1. Tidak memblokir; `Missing Invoice` hanya tanda di halaman dan reminder (rekomendasi) — dokumen di dialog bayar saat ini opsional (`payment-document-fields.tsx:20`); DP biasanya dibayar sebelum barang diterima
2. Wajib untuk semua kategori sebelum `Catat Pembayaran` — kontrol three-way match [Microsoft Learn, NetSuite], tetapi DP tanpa invoice tertahan
3. Wajib hanya untuk kategori LOCAL (Faktur Pajak untuk kredit PPN) — sesuai aturan pajak [DJP], IMPORT dan FRAGRANCE tidak diblokir

**Q7 — C5: Data apa yang disimpan untuk invoice supplier?**
Kenapa penting: monitoring invoice butuh nomor dan tanggal; saat ini hanya file dengan judul bebas (`schema.prisma:2461`).
1. Nomor invoice (wajib) dan tanggal invoice (wajib, tidak setelah hari ini) pada dokumen `SUPPLIER_INVOICE` (rekomendasi) — cukup untuk mencari dan mencocokkan invoice; nominal tetap dari termin
2. Nomor, tanggal, dan nominal invoice; tanda selisih bila nominal ≠ sisa termin — mendukung pencocokan nilai, input lebih banyak
3. Tidak ada field baru; `Missing Invoice` = tidak ada file `SUPPLIER_INVOICE` — paling murah, nomor invoice tidak bisa dicari

**Q8 — C2/C9: Siapa penerima reminder, dan seberapa sering reminder overdue dikirim?**
Kenapa penting: request §17.6 meminta waktu dan penerima bisa dikonfigurasi oleh Purchase dan Finance.
1. Jadwal tetap H-7, H-3, H-1, H; overdue pada H+1 lalu setiap 7 hari sampai lunas; penerima = akun aktif yang role-nya punya key halaman (Q2) dan key read kategori PO; konfigurasi lewat penugasan role (rekomendasi) — memakai `notifyAccounts` per key (`notification.ts:33-38`), tanpa layar baru
2. Jadwal sama, tetapi overdue dikirim setiap hari sampai lunas — tidak ada yang terlewat, bell cepat penuh
3. Layar pengaturan: admin memilih hari reminder dan role penerima — sesuai teks "dapat dikonfigurasi" [Zoho Books reminders], butuh tabel dan layar baru

ASSUMPTION A1: when the job missed a day, it sends only the latest reached stage that is not sent (BR14). The start bundle shows it.
ASSUMPTION A2: the job runs every day, weekends included; a due date on a weekend keeps its date (the request names no holiday rule).
ASSUMPTION A3: a PO in `CANCELLED` is not listed and gets no reminder, also with active payments (BR1).

## Dependencies on other slices

- PU1: the "Missing Terms" submit blocker and the PO blockers pattern (item 29); the PO detail tab `Payment` (request §20.3)
  if PU1 restructures the detail. PU5 adds no change to `po.service.ts` or `po.schema.ts` unless design needs a PO field.
- PU2: merge and split of a draft with terms must keep the term rules (`po.schema.ts:104-110`). Recommendation drafts have no
  terms (`po.service.ts:1897-1899`), so most merges carry none.
- PU3: PO revision after Ordered changes terms and due dates (request P07). Reminders follow the current due date (BR13).
  A PO cancel after a payment follows PU3 rules; PU5 lists no cancelled PO (A3).
- PU4: a new `Completed` status (RECEIVED vs Completed, item 23) must join the payable statuses of BR1 and
  `MUTABLE_ORDERED_PO_STATUSES`. The ETA indicator `Overdue` of PU4 and `Overdue Payment` of PU5 are different terms; the UI
  keeps both names apart (request §21.1).
- PU6: a PO from a Purchase Request reaches this page like any ordered PO. No other link.

## Ready

Not ready. Round 1 questions Q1–Q8 are open.

## Open questions

- Q1–Q8 above — owner: user, blocks: BR5, BR6, BR9–BR12, BR15, BR17, and the design.
- List mode of the term list, the payment history, and the invoice monitoring list — owner: user, blocks: `ui.md` (asked at design).
