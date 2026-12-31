# Purchase — Purchase Payment (slice PU5)

Status: Implemented (branch `feature/purchase-payment`, next QA). Ready 2026-12-27 (user); DESIGN review APPROVED r2, PLAN review APPROVED r2; design and plan approved in the start bundle 2026-12-28 (user, mode 1). Plan: [2026-12-28-purchase-payment](../../../plans/2026-12-28-purchase-payment.md).
Owner modules: backend `apps/api/src/modules/application/purchase/payment/` (new: reads, and `reminder/` for the daily
job), the existing `purchase/po/term-document/` (invoice fields, replay), `apps/api/src/lib/notification.ts`
(`notifyAccountsBatch`), `apps/api/src/modules/application/me/notification/` (reminder rows), `apps/api/src/worker.ts`;
contract `packages/shared/src/purchase/payment/` (new), `packages/shared/src/purchase/po/term-document/`,
`packages/shared/src/me/notification/`, `packages/shared/src/rbac/permissions.ts`; frontend
`apps/web/src/features/purchase/payment/` (new), `apps/web/src/features/purchase/po/` (side panel `Tambah Dokumen`,
`Catat Pembayaran` document step), `apps/web/src/features/me/notification/`.
Base path: `/api/app/purchase/payment`. Route: `/purchase/payment`.
Design: [UI](ui.md), [API](api.md), [data](data.md), [flow](flow.md). Neighbor deltas: [notification](../../notification/README.md)
(sections "Delta — payment term reminders (PU5)"), [termin-tracking](../termin-tracking/README.md) (sections "Amendment PU5").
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
  `purchase_orders`; new invoice data on the term document (BR11); new notification rows for reminders.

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

- Practice (month filter, 2026-12-31): payables timing views use the due date. SAP Future Payables groups only by due
  date; Dynamics 365 and Business Central offer due, posting, and document date, and name no default.
  [SAP — Future Payables](https://help.sap.com/saphelp_ssb_sfin_300/helpdata/en/d7/dc4253f4666757e10000000a44538d/content.htm),
  [Microsoft — Vendor aging report](https://learn.microsoft.com/en-us/dynamics365/finance/accounts-payable/vendor-aging-report),
  [Microsoft — Report 322](https://learn.microsoft.com/en-us/dynamics365/business-central/reports/report-322).
- Finding (month filter, local production copy, dump of 2026-12-02): 74 of 176 terms are due in another month than the PO
  date. December 2026 has 9 due terms and no PO; 16 of 107 listed PO have no term.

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
| Purchasing | Read the Purchase Payment page; receive reminders | `purchase:payment:read` (new) + `purchase:po:<category>:read` (Q2) | PO category | implemented |
| Purchasing | Record and cancel a payment | `purchase:po:<category>:pay` (existing, Q1) | PO category | implemented (termin-tracking BR11) |
| Finance | Same as Purchasing, only after an administrator grants the keys to a Finance role in the RBAC editor; no code change (Q1) | the keys above | PO category | not granted now (user Q1: "untuk sekarang purchase dulu saja") |
| Document holder | Upload an invoice with its data | `purchase:po:<category>:document` (existing) | PO category | implemented (invoice fields BR11 included) |
| System (job) | Create reminder notifications once a day | none (worker) | all payable PO | implemented |

A system position passes every permission check. It is not a reminder recipient for that reason alone (notification
README → Clarifications, "Hanya kunci eksplisit").

## Scope

In scope:
- One `Purchase Payment` menu page for all PO (request §20.1): dashboard cards, term schedule list with a derived status,
  outstanding and overdue lists, invoice monitoring, payment history, weekly forecast (request §17.1, §17.3–§17.5).
- Derived term status and the Missing Invoice flag (request §17.5, §21.1 rows `Due Today`, `Overdue Payment`).
- Invoice number and invoice date on the supplier invoice document (BR11).
- Reminder notifications H-7, H-3, H-1, H, and overdue in the bell (request §17.6).
- Open the existing `Catat Pembayaran` action from the page (termin-tracking BR1–BR10 unchanged).

Out of scope:
- Term creation, term edit, and the submit blocker "Missing Terms" (PU1 item 29; PO form and amend unchanged).
- PO revision after Ordered and its approval (PU3); PO approval levels (PU3); tracking and delivery (PU4); Purchase
  Request (PU6); Accurate (request P12).
- Currency check of a payment (weak point 7). Payment edit. Supplier credit. Email or push.

## Business rules

Rules after rounds 1 and 2 (user 2026-12-27). BR, AC, and code use the English status codes; the screen shows the labels of BR24.

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | The page lists the payment terms of PO with status `ORDERED`, `PARTIALLY_RECEIVED`, or `RECEIVED`. A PO in `DRAFT`, `PENDING_APPROVAL`, or `CANCELLED` is not listed. A listed PO without terms shows one row with status `Not Scheduled`. A PO with an old `rm_id` line is not listed ([po-qc-items BR3](../po-qc-items/README.md#business-rules); QA Q2, 2026-12-28). | request §17.5; termin-tracking BR11; `completeness.utils.ts:34-39` | service | implemented |
| BR2 | The remaining amount of a term is `amount − paid_amount`, in the PO currency. Its IDR remaining is `amount_idr − paid_amount_idr`. | `schema.prisma:2381-2392` | service | implemented |
| BR3 | The term status is derived on each read, never stored. Today is the Asia/Jakarta calendar day. Remaining 0 → `Paid`; else today > due date → `Overdue`; else today = due date → `Due Today`; else due date − today ≤ 7 → `Upcoming`; else `Scheduled`. A PO without terms is `Not Scheduled` (BR1). Each term has exactly one of these six statuses. | request §17.5; user Q5 2026-12-27; Practice (SAP overdue by key date); Recommendation | service, shared function | implemented |
| BR4 | The "Upcoming" window is 7 days. Default from request §17.6 (first reminder at H-7) and termin-tracking BR21 (`Hampir Selesai` at ≤ 7 days). | request §17.6; termin-tracking BR21 | shared function | implemented |
| BR5 | The dashboard shows six cards over the PO set of BR22: Total Purchase Value (Σ `supplier_payable_amount`), Total Paid (Σ active payments), Outstanding (value − paid), Due Today, Upcoming, and Overdue (each Σ remaining of the terms in that status, with the term count). The total amount of a PO (with third-party charges) is not used. | request §17.3; user Q3 2026-12-27; `purchase-order.shared.ts:284` | service, UI | implemented |
| BR6 | Amounts in different currencies are never added. Each card shows one amount per currency and one line `Ekuivalen IDR`. The IDR line adds the stored IDR values at the locked rate of each PO: `supplier_payable_amount_idr`, payment `amount_idr`, and term `amount_idr − paid_amount_idr`. It never uses today's rate. | request §17.3; user Q4 2026-12-27; termin-tracking BR8 | service, UI | implemented |
| BR7 | The forecast splits one month into four periods: days 1–7, 8–14, 15–21, and 22 to the month end. Each period shows the Σ remaining of unpaid terms with a due date in it, per currency, with the `Ekuivalen IDR` line of BR6, and a total. The default month is the current month. | request §17.4; user Q4 2026-12-27 | service, UI | implemented |
| BR8 | In the forecast, a term that is overdue today is shown in one row `Lewat Jatuh Tempo` above the periods, not in its past period. | Practice (SAP payment run date) | service, UI | implemented |
| BR9 | A term has the flag `Missing Invoice` when it has no active `SUPPLIER_INVOICE` document and its status is `Upcoming`, `Due Today`, `Overdue`, or it has a paid amount above 0. The flag is separate from the status of BR3. An active `SUPPLIER_INVOICE` document saved before the release without invoice fields still counts as an invoice (A4). | request §17.5, §17.7; user Q5, Q6 2026-12-27; Practice (three-way match) | service | implemented |
| BR10 | A missing invoice does not block a payment. | user Q6 2026-12-27; `payment-document-fields.tsx:20` | service | implemented |
| BR11 | A new `SUPPLIER_INVOICE` document needs an invoice number (required text) and an invoice date (required, not after today in Asia/Jakarta). A save without one of them answers 422 at that field and stores nothing. `PAYMENT_PROOF` and `OTHER` documents get no invoice fields. | request §17.1 "Invoice Monitoring"; user Q7 2026-12-27 | contract, service | implemented |
| BR12 | A daily job at 08:00 Asia/Jakarta creates reminders for unpaid terms of listed PO at H-7, H-3, H-1, and H (due day). Overdue reminders come at H+1 and then every 7 days (H+8, H+15, …) until the remaining is 0. A term with remaining 0 gets no reminder. The schedule is fixed; no settings screen exists. | request §17.6; user Q8 2026-12-27; Practice (Zoho reminders, BullMQ `tz`) | job | implemented |
| BR13 | Each reminder is one notification per recipient, term, stage, and due date. A repeated or parallel job run writes no second row. A due date that the amend changes starts the stages again for the new date. | S11; `notification.ts:47-54` | job, DB unique key | implemented |
| BR14 | When the job missed a day, the next run sends only the latest reached stage that is not sent for that due date. Earlier missed stages are skipped. | ASSUMPTION A1 | job | implemented |
| BR15 | Reminder recipients are the active accounts whose role holds `purchase:payment:read` and the read key of the PO category. A system position alone does not make a recipient. An administrator changes the recipients only by role grants. The bell shows for a holder of `purchase:payment:read` too. | user Q8 2026-12-27; notification BR31; L625; `notification-bell.tsx:20-21` | service, UI | implemented |
| BR16 | A derived status change writes no activity log row. The logged events stay: terms amended, payment recorded, payment cancelled, document added, document removed. | request §22; `schema.prisma:106-112` | none (existing) | implemented |
| BR17 | The page and its reads need `purchase:payment:read` (new key) and show only PO of the categories whose read key the token holds. Without `purchase:payment:read` the reads answer 403 and the menu is hidden. | S05; user Q2 2026-12-27; PO Tracking pattern (`tracking-access.ts:19`) | route, service, UI | implemented |
| BR18 | `Catat Pembayaran` on the page uses the existing endpoint and its rules (termin-tracking BR1–BR10). No payment rule changes. | termin-tracking BR1–BR10 | none (existing) | implemented |
| BR19 | Recording and cancelling a payment keep the existing key `purchase:po:<category>:pay`. No new key and no second approval. Now only Purchase roles hold it. A Finance role can get it later through the RBAC editor without a code change. | request P09; user Q1 2026-12-27 ("untuk sekarang purchase dulu saja") | route, service (existing) | implemented (termin-tracking BR11) |
| BR20 | A term has the flag `Partially Paid` when 0 < `paid_amount` < `amount`. The flag is separate from the status of BR3. | request §17.5; user Q5 2026-12-27; termin-tracking BR6, BR7 | shared function | implemented |
| BR21 | A reminder shows the `Missing Invoice` flag of its term at the time of the job run. | user Q6 2026-12-27 | job, UI | implemented |
| BR22 | The default PO set `Terbuka` holds the listed PO (BR1) with a payment remainder above 0: `supplier_payable_amount` − Σ active payments > 0. A PO `Not Scheduled` is in it. The choice `Semua` adds the listed PO with remainder 0. Filters: PO category, supplier, and currency. The set and the filters apply to the cards, the term list, the payment history, and the invoice monitoring list. The forecast reads only unpaid terms (BR7) and takes the same filters. | user Q9 2026-12-27; Practice (SAP aging: open items at the key date); PO list tab `Terbuka` (`po.schema.ts:301`) | service, UI | implemented |
| BR23 | The term list, the payment history, and the invoice monitoring list load as infinite lists: the next page loads when the user scrolls to the end, without a click. The cards are computed on the server over every filtered row, not over the loaded rows. | user Q10 2026-12-27; termin-tracking BR28; `use-load-more-sentinel.ts:35-47` | service, UI | implemented |
| BR24 | The screen shows Indonesian labels: `Not Scheduled` → "Belum Dijadwalkan", `Scheduled` → "Terjadwal", `Upcoming` → "Segera Jatuh Tempo", `Due Today` → "Jatuh Tempo Hari Ini", `Overdue` → "Lewat Jatuh Tempo", `Paid` → "Lunas"; flags `Partially Paid` → "Dibayar Sebagian", `Missing Invoice` → "Invoice Belum Ada". "Terlambat" stays the ETA label of PO Tracking. | `AGENTS.md` → Language (UI text is Indonesian); `payment-preview.ts:65-66`; termin-tracking BR21 | UI | implemented |
| BR25 | The page has one month filter on the tabs `Termin` and `Monitoring Invoice`: the due month of a term. The default is all months. With a month, both lists show only the terms with a due date in that month. | user 2026-12-31 (Q12, Q13); Practice (due date basis) | service, UI | implemented |
| BR26 | With a due month, all six cards count only the terms with a due date in that month: value = Σ term `amount`, paid = Σ term `paid_amount`, outstanding = value − paid. BR6 and BR22 still apply. Without a month, BR5 applies unchanged. | user 2026-12-31 (Ready); term sum = supplier payable (termin-tracking BR3) | service, UI | implemented |
| BR27 | A PO without terms has no due date, so a due month excludes it. The page says so while a month is on. | BR1, BR25; user 2026-12-31 (Ready) | service, UI | implemented |
| BR28 | On the tab `Riwayat Pembayaran` the month filter is the month of `paid_on`. It filters that list only, never the cards. A payment has no stored link to the terms it pays, so a due month cannot filter it. | `schema.prisma` → `PurchaseOrderPayment`; user 2026-12-31 (Ready) | service, UI | implemented |
| BR29 | The due month and the due range of a forecast period click exclude each other: the later choice clears the earlier one. The tab `Forecast` keeps its own month (BR7). | BR7, BR25; user 2026-12-31 (Ready) | UI | implemented |

## Acceptance criteria

Base example (request §17.2): PO-A, currency IDR, supplier payable Rp100.000.000, terms 30 % due 5 Jan 2027, 40 % due
15 Jan 2027, 30 % due 30 Jan 2027 (amounts Rp30.000.000, Rp40.000.000, Rp30.000.000). One payment Rp30.000.000 on 4 Jan 2027.

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1 | Given PO-B `ORDERED` without terms and PO-C `DRAFT` with terms, when the page loads, then PO-B shows one row `Not Scheduled` and PO-C is not listed | `/purchase/payment` tab `Termin` | service test |
| AC2 | BR3, BR4 | Given PO-A and today 15 Jan 2027, when the page loads, then term 1 is `Paid`, term 2 is `Due Today` with remaining Rp40.000.000, and term 3 (15 days left) is `Scheduled` | tab `Termin` | shared function test |
| AC3 | BR3, BR4 | Given PO-A and today 23 Jan 2027, when the page loads, then term 2 is `Overdue` (8 days) and term 3 is `Upcoming` (7 days left) | tab `Termin` | shared function test |
| AC4 | BR3 | Given PO-A and today 16 Jan 2027, when the page loads, then term 3 (14 days left) is `Scheduled`, not `Upcoming` | tab `Termin` | shared function test |
| AC5 | BR5 | Given PO-A only and today 15 Jan 2027, when the dashboard loads, then Total Purchase Value Rp100.000.000, Total Paid Rp30.000.000, Outstanding Rp70.000.000, Due Today Rp40.000.000 (1 term), Upcoming Rp0, Overdue Rp0 | `/purchase/payment` cards | service test |
| AC6 | BR6 | Given PO-A (outstanding Rp70.000.000) and PO-D in USD with outstanding USD 5,000.00 at locked rate 16,000, when the dashboard loads, then Outstanding shows "Rp70.000.000" and "USD 5,000.00" as two lines and never one added amount, and `Ekuivalen IDR` shows Rp150.000.000 (70.000.000 + 5,000.00 × 16,000) | cards | service test |
| AC7 | BR7 | Given unpaid IDR terms due 3 Jan (Rp150.000.000), 10 Jan (Rp250.000.000), 18 Jan (Rp125.000.000), 25 Jan (Rp200.000.000), 31 Jan (Rp100.000.000) and today 1 Jan 2027, when the forecast for January 2027 loads, then the periods show Rp150.000.000, Rp250.000.000, Rp125.000.000, Rp300.000.000, and total Rp825.000.000 | tab `Forecast` | service test |
| AC8 | BR8 | Given the AC7 terms, the 3 Jan term still unpaid, and today 9 Jan 2027, when the January forecast loads, then row `Lewat Jatuh Tempo` shows Rp150.000.000 and period 1–7 shows Rp0 | tab `Forecast` | service test |
| AC9 | BR9 | Given PO-A term 2 without a `SUPPLIER_INVOICE` document and today 9 Jan 2027 (6 days left), when the page loads, then term 2 has `Missing Invoice`; term 3 (21 days left, no invoice) has no flag | tabs `Termin`, `Monitoring Invoice` | service test |
| AC10 | BR9 | Given term 2 gets a `SUPPLIER_INVOICE` document and the document is then deleted with a reason, when the page loads, then term 2 has `Missing Invoice` again | tab `Monitoring Invoice` | service test |
| AC11 | BR10 | Given term 2 without an invoice, when a payer records Rp40.000.000, then the API answers 201 and term 2 is `Paid` with `Missing Invoice` | dialog `Catat Pembayaran` (from tab `Termin` or PO detail) | route test |
| AC12 | BR12 | Given term 2 (due 15 Jan 2027) unpaid, when the job runs on 8, 12, 14, and 15 Jan 2027, then each run creates one stage (H-7, H-3, H-1, H) per recipient | - | job test |
| AC13 | BR12 | Given term 2 paid in full on 13 Jan 2027, when the job runs on 14 Jan 2027, then no H-1 reminder is created | - | job test |
| AC14 | BR13 | Given the job ran on 12 Jan 2027, when it runs again on the same day, or two runs start together, then the H-3 rows stay one per recipient | - | job test |
| AC15 | BR13 | Given the H-3 reminder of due date 15 Jan 2027 was sent and the amend moves the due date to 25 Jan 2027, when the job runs on 18 Jan 2027, then one H-7 reminder for 25 Jan 2027 is created | - | job test |
| AC16 | BR14 | Given the worker was down on 12 Jan 2027 and term 2 is due 15 Jan 2027, when the job runs on 13 Jan 2027, then it creates the H-3 reminder once; on 14 Jan 2027 it creates H-1 | - | job test |
| AC17 | BR15 | Given an account whose role holds `purchase:payment:read` and `purchase:po:local:read` but not `purchase:tracking:read`, and a reminder for a LOCAL term exists for it, when it opens any page, then the bell shows and lists the reminder | topbar bell | UI test |
| AC18 | BR17 | Given an account with `purchase:payment:read` that reads only LOCAL PO, when it opens the page, then no IMPORT or FRAGRANCE term is listed or counted in a card | cards, tab `Termin` | route test |
| AC19 | BR18 | Given PO-A with outstanding Rp70.000.000, when a payer records Rp70.000.001 from the page, then the API answers 422 and nothing is stored (termin-tracking BR3) | dialog `Catat Pembayaran` from tab `Termin` | route test |
| AC20 | BR16 | Given term 2 changes from `Upcoming` to `Due Today` at midnight, when the PO timeline loads, then no new change row exists | PO detail | service test |
| AC21 | BR12 | Given term 2 (due 15 Jan 2027) stays unpaid, when the job runs every day from 16 Jan to 30 Jan 2027, then overdue reminders exist only for 16 Jan, 23 Jan, and 30 Jan 2027 (H+1, H+8, H+15) | - | job test |
| AC22 | BR12 | Given term 2 overdue since 16 Jan 2027 and paid in full on 20 Jan 2027, when the job runs on 23 Jan 2027, then no overdue reminder is created | - | job test |
| AC23 | BR15 | Given account P4 holds `purchase:payment:read` without `purchase:po:import:read`, and account P5 holds `purchase:po:import:read` without `purchase:payment:read`, when the H-7 reminder of an IMPORT term is created, then neither P4 nor P5 gets it | - | job test |
| AC24 | BR17 | Given an account with `purchase:po:local:read` and without `purchase:payment:read`, when it requests the page reads, then the API answers 403 and the menu `Purchase Payment` is hidden | sidebar menu, `/purchase/payment` page guard | route test, UI test |
| AC25 | BR19 | Given an account with `purchase:payment:read` and `purchase:po:local:read` and without `purchase:po:local:pay`, when it records Rp10.000.000 on a LOCAL PO, then the API answers 403 and nothing is stored; the row button `Catat Pembayaran` is hidden | tab `Termin` | route test |
| AC26 | BR20 | Given PO-A with payments Rp30.000.000 (4 Jan), Rp40.000.000 (15 Jan), and Rp10.000.000 (20 Jan 2027), and today 23 Jan 2027, when the page loads, then term 3 is `Upcoming` with the flag `Partially Paid` and remaining Rp20.000.000; terms 1 and 2 are `Paid` without the flag | tab `Termin` | shared function test |
| AC27 | BR11 | Given a document holder uploads a `SUPPLIER_INVOICE` with number "INV-2027-001" and date 10 Jan 2027 on 12 Jan 2027, when the save runs, then the API answers 201 and the term loses `Missing Invoice` | side panel `Tambah Dokumen` (tab `Monitoring Invoice` or PO detail) | route test |
| AC28 | BR11 | Given the same upload without a number, or with date 13 Jan 2027 on 12 Jan 2027, when the save runs, then the API answers 422 at that field and no file or row is stored | side panel `Tambah Dokumen` | route test |
| AC29 | BR21 | Given term 2 without an invoice, when the H-3 reminder is created on 12 Jan 2027, then the reminder shows `Missing Invoice` | topbar bell | job test, UI test |
| AC30 | BR6 | Given the AC7 terms and one unpaid USD term due 10 Jan 2027 of USD 1,000.00 at locked rate 16,000, when the January forecast loads, then period 8–14 shows Rp250.000.000 and USD 1,000.00 as two lines, and its `Ekuivalen IDR` is Rp266.000.000 | tab `Forecast` | service test |
| AC31 | BR22 | Given PO-A (supplier payable Rp100.000.000, paid Rp30.000.000) and PO-E in IDR fully paid (supplier payable Rp50.000.000, paid Rp50.000.000), and today 15 Jan 2027, when the page loads with `Terbuka`, then Total Purchase Value Rp100.000.000, Total Paid Rp30.000.000, Outstanding Rp70.000.000, and PO-E is not listed | cards, tab `Termin` | service test |
| AC32 | BR22 | Given the AC31 data, when the user chooses `Semua`, then Total Purchase Value Rp150.000.000, Total Paid Rp80.000.000, Outstanding Rp70.000.000, and the PO-E terms are listed as `Paid` | cards, tab `Termin` | service test |
| AC33 | BR22 | Given PO-B `ORDERED` without terms (supplier payable Rp20.000.000, no payment), when the page loads with `Terbuka`, then PO-B is listed as `Not Scheduled` and adds Rp20.000.000 to Total Purchase Value and Outstanding | cards, tab `Termin` | service test |
| AC34 | BR22 | Given PO-A (IDR, outstanding Rp70.000.000) and PO-D (USD, outstanding USD 5,000.00 at locked rate 16,000), when the user filters currency USD, then the cards show only USD 5,000.00 with `Ekuivalen IDR` Rp80.000.000, and no PO-A term is listed | cards, tab `Termin` | service test |
| AC35 | BR23 | Given more terms than one page, when the user scrolls to the end of the term list, then the next page loads without a click and the card values do not change | tab `Termin` (same for `Riwayat Pembayaran`, `Monitoring Invoice`) | UI test |
| AC36 | BR24 | Given term 2 of PO-A is `Overdue` with `Missing Invoice` and today 16 Jan 2027, when the page loads, then the row shows "Lewat Jatuh Tempo" and "Invoice Belum Ada", and never "Terlambat" | tab `Termin` | UI test |
| AC37 | BR25 | Given PO-M dated 20 Oct 2026 with terms due 15 Nov 2026 and 15 Dec 2026, when the user picks November 2026, then the tab `Termin` lists only the 15 Nov term; with October 2026 it lists no PO-M term | tab `Termin`, tab `Monitoring Invoice` | service test |
| AC38 | BR26 | Given PO-M (IDR) with the 15 Nov term Rp30.000.000 (paid Rp10.000.000) and the 15 Dec term Rp70.000.000 (unpaid), when the user picks November 2026, then Total Purchase Value is Rp30.000.000, Total Dibayar Rp10.000.000, and Outstanding Rp20.000.000 | cards | service test |
| AC39 | BR25, BR26 | Given the AC38 data, when the page opens without a month, then the picker shows "Semua bulan", Total Purchase Value is Rp100.000.000, and Outstanding is Rp90.000.000 | cards | service test, UI test |
| AC40 | BR27 | Given PO-B without terms, when the user picks any month, then PO-B is not listed and not in a card; after `Semua bulan` it is back | cards, tab `Termin` | service test |
| AC41 | BR28 | Given a payment of PO-M with `paid_on` 5 Dec 2026, when the user picks December 2026 on `Riwayat Pembayaran`, then the payment is listed and the cards do not change; with November 2026 it is not listed | tab `Riwayat Pembayaran` | service test, UI test |
| AC42 | BR29 | Given due month November 2026, when the user clicks the forecast period 1–7 January 2027, then the tab `Termin` shows only that range and the month is cleared | tab `Forecast`, tab `Termin` | UI test |
| AC43 | BR25 | Given a request with due month `2026-13` or `1999-12`, when the API reads it, then it answers 400 | API | route test |
| AC44 | BR29 | Given an active due range, an open filter panel, and a changed category in its draft, when the user picks November 2026, then the panel closes, the range is cleared, the category does not change, and only the month applies | toolbar, tab `Termin` | UI test |
| AC45 | BR25, BR28 | Given a month outside 2000–2100 in the picker or the URL, when the page reads it, then it is dropped, the picker shows "Semua bulan", and no read sends it | toolbar | logic test |

QA scope: report needed: black box AC1–AC36, white box BR1–BR24 (confirmed at design). Month filter: black box
AC37–AC45, white box BR25–BR29.

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Cross-category read | An account with only LOCAL read requests the list, a card total, or the forecast with an IMPORT filter | IMPORT rows absent; totals exclude them | S05, BR17 | route test | implemented |
| AB2 | Reminder of another account | P2 marks P3's reminder read by its slug | 404; P3's `read_at` stays null | S09, notification BR32 | route test | implemented |
| AB3 | Double job run | Two workers run the daily job at the same time | One row per recipient, term, stage, and due date | S11, D14, BR13 | job test | implemented |
| AB4 | Cross-scope reminder | A recipient loses the IMPORT read after the reminder is written | The reminder is not listed or counted (notification BR32) | S05, S09 | route test | implemented |
| AB5 | Tampered invoice data | Client sends an invoice date after today or an invoice number of 0 characters | 422 at that field; nothing is stored | S10, BR11 | route test | implemented |
| AB6 | Payment without the pay key | An account with only `purchase:payment:read` and the category read calls `POST /:slug/payments` | 403; nothing is stored | S01, BR19 | route test | implemented |

## SOP decisions

Confirmed at design (2026-12-27). Rule rows: `.agents/skills/backend-dev-flow/references/rules.md`,
`.agents/skills/frontend-dev-flow/references/rules.md`, `docs/DESIGN.md`.

| Rule | Decision | Reason |
|---|---|---|
| S01 | Every new read route has `requirePerm(purchase:payment:read)` and `requireAnyPerm(<3 category read keys>)` before `validate` | BR17; PO Tracking pattern (`tracking.route.ts:63`) |
| S05 | The service limits every read to the readable categories; a filter for another category gives an empty result. Reminder rows in the bell also need `purchase:payment:read` | BR17, AB1, AB4 |
| S09 | No organization isolation is claimed; scope is by PO category only | `AGENTS.md` → Open decisions |
| S10 | Status, remaining, flags, card sums, and forecast sums are computed on the server; the upload request carries ids and user text only | BR3, BR5–BR8 |
| S11 | The term document upload requires `idempotency_key`; scope `(po_id, uploaded_by, idempotency_key)`, `request_hash`, replay → first row, other payload → 409 (D1). Reads have no key. The job is idempotent through the unique keys of reminders and notifications | S11 names "a document"; BR13 |
| S13 | No payment row changes; reminder rows are immutable | termin-tracking BR10 |
| D03 | The job writes events and notifications of one page in one transaction | a failed page leaves nothing half-sent |
| D04 | The reads and the event insert use tagged `Prisma.sql` templates only | column comparison and `unnest` |
| D09 | No query in a loop over rows; the fan-out queries recipients once per category and inserts in chunks of 500 (`notifyAccountsBatch`) | many terms per run |
| D10 | The three lists use `withListWindow`, `take` 1–100 (default 50), and a stable order with a unique tie-break | BR23 |
| D11 | Reminders are never deleted; notifications unchanged (never deleted); term documents keep soft delete | BR13 identity; one inbox rule |
| D13 | Unique keys and named CHECKs back every new invariant ([data.md](data.md) → Data rules) | BR11, BR12, BR13 |
| D14 | The upload checks the key, the term, and the limit again under `lockPurchaseOrder`. The job takes no PO lock; a stale remaining in a reminder is accepted and named ([flow.md](flow.md) → Stale snapshot, L233) | payment writes keep their own lock |
| J01, J03, J05, J06, J07, J09 | Daily repeatable job in the worker: `QUEUES.PURCHASE_PAYMENT_REMINDER`, pattern `0 8 * * *`, `tz: "Asia/Jakarta"`, fixed `jobId`, `attempts: 3` with backoff, strict empty payload, Redis `SET NX` lock released in `finally` | BR12; pattern of `item-retention.queue.ts` |
| A08 | `notifyAccountsBatch` lives in `src/lib/notification.ts`; the caller passes the permission keys | the lib knows no purchase rule |
| H06 | Breaking: the upload request needs `idempotency_key`; `apps/web` changes in the same release and the user is told at the start bundle. Additive: new endpoints, new notification type and optional field. Not changed: the strict term document response (L034) | [api.md](api.md) → Contract changes |
| FD04 | Three infinite lists, page size 50 (user Q10) | BR23 |
| DS-F04, DS-M07 | `Tambah Dokumen` moves from a dialog to a side panel with the uncertain-outcome state (D2) | `docs/DESIGN.md:943`, `:949` |
| DS-G04 | One direct row button per list (`Catat Pembayaran`, `Unggah Invoice`), hidden without the key | one-click task |
| DS-W01 | `Unggah` stays the finishing verb of `Tambah Dokumen`; status labels of BR24 | existing wording (`term-document-upload-dialog.tsx:72`) |
| H06, S05 | Month filter: `due_month` and `paid_month` are optional and additive. They narrow rows after the category scope | BR25, BR28 |
| DS-G01, DS-N04 | The month picker is the existing `MonthPicker` in the toolbar and applies at once; its chip clears it | BR25; PO list precedent (`po-filters.tsx:45`) |

## Coverage

Month filter (2026-12-31): C1, C3, C4, C6, C7, C11, and C13 are `Clear` from Q12, Q13, BR25–BR29, and AC37–AC45. C2, C5,
C8, C9, C10, and C12 do not change: the filter only narrows the existing reads, inside the same category scope (BR17).

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | request §17; Problem and impact |
| C2 | Actors, permissions, scope | Clear | user Q1, Q2, Q8 2026-12-27; BR15, BR17, BR19 |
| C3 | Scope and non-goals | Clear | SCOPES.md (user 2026-12-27); Scope |
| C4 | Rules and examples | Clear | BR1–BR24 with AC1–AC36; user Q9 2026-12-27 (BR22) |
| C5 | Data, lifecycle, delete strategy | Clear | user Q7 2026-12-27 (BR11); A4 (old invoice files); reminders follow notification D11 (never deleted) |
| C6 | States and transitions | Clear | user Q5 2026-12-27; derived status BR3, flags BR9, BR20; no stored transition |
| C7 | UX flow and list mode | Clear | One page (request §20.1); infinite for all three lists, user Q10 2026-12-27 (BR23); screens, empty and error states are written in `ui.md` at design |
| C8 | Edge, failure, and abuse cases | Clear | AB1–AB6; A1 (missed day), A2 (weekends), A3 (cancelled PO); BR13 (repeat, parallel run, changed due date) |
| C9 | Integrations and background work | Clear | user Q8 2026-12-27; BR12–BR15, BR21 |
| C10 | Non-functional, privacy, compliance | Clear | user Q4 2026-12-27 (BR6); no personal data beyond account ids; no export requested; row volume is read at design (development data not read here) |
| C11 | Impact on modules and the contract | Clear | Codebase findings → Affected; new key `purchase:payment:read` |
| C12 | Terminology | Clear | Status codes: user Q5 2026-12-27; Indonesian labels: `AGENTS.md` → Language (BR24) |
| C13 | Completion signal | Clear | AC1–AC30 (automated test or QA black box each) |

## Clarifications

### Session 2026-12-31 (month filter)

- Q12: Default month? → A: all months (user 2026-12-31). BR25.
- Q13: Which date decides the month? → A: the due date, after the research (user 2026-12-31: "sesuai rekomendasimu yaitu
  jatuh tempo"). BR25–BR29.

### Design choices (round 1, answered 2026-12-27)

- D1: Upload idempotency key? → A: option 1, required `idempotency_key`, replay → first row, other payload → 409. Decided
  by the orchestrator from rule S11 (`.agents/skills/backend-dev-flow/references/rules.md:155`), not a user answer.
- D2: Container of `Tambah Dokumen`? → A: option 1, side panel with DS-M07 `Kirim Ulang`. Decided by the orchestrator from
  the deviation rows DS-F04 (`docs/DESIGN.md:943`) and DS-M07 (`docs/DESIGN.md:949`), not a user answer.
- D3: Forecast overdue row, total, and months? → A: option 1 (user 2026-12-27). Row label is "Lewat Jatuh Tempo" (label
  fix below).
- D4: Who gets `purchase:payment:read` at release? → A: option 1, data migration to roles holding a category `pay` key
  (user 2026-12-27).
- D5: Target of a reminder click? → A: option 1, tab `Termin` filtered by the PO number, set `Terbuka` (user 2026-12-27).

No answer changes the meaning of a BR or an AC. Reopen items: none.

Label fix (orchestrator, 2026-12-27): the forecast overdue row was named "Terlambat". BR24 and AC36 keep "Terlambat" for
the ETA label of PO Tracking (PU4) and use "Lewat Jatuh Tempo" for an overdue payment. The row is now "Lewat Jatuh Tempo"
in BR8, AC8, D3, and `ui.md`. Only the label changed: the row still holds every term overdue today (BR8, D3 option 1).

Question text (as asked):

**D1 — Data dan alur: apakah unggah dokumen termin wajib membawa kunci idempotensi?**
1. Wajib `idempotency_key` di setiap unggah; kirim ulang dengan kunci dan isi yang sama mengembalikan dokumen pertama; isi lain → 409 (rekomendasi) — S11 mewajibkan kunci untuk request yang memposting dokumen (`.agents/skills/backend-dev-flow/references/rules.md:155`); teks DS-M07 "Data tidak akan tersimpan dua kali" butuh kunci; breaking untuk klien lama, `apps/web` diubah di rilis yang sama (H06)
2. Kunci opsional; tanpa kunci perilaku lama tetap — tidak breaking, tetapi unggah ganda tetap mungkin dan DS-M07 tidak bisa dijanjikan
3. Tanpa kunci (seperti sekarang) — paling murah, tetap melanggar S11

**D2 — Layar: wadah form `Tambah Dokumen` (sekarang dialog) setelah ditambah Nomor dan Tanggal Invoice?**
1. Panel samping (`Sheet`) dengan status DS-M07 `Kirim Ulang`, dipakai dari detail PO dan tab `Monitoring Invoice` (rekomendasi) — DS-F04 dan deviasi `docs/DESIGN.md:943` (dialog create dipindah ke panel samping saat filenya disentuh); `docs/DESIGN.md:949` (adopsi DS-M07 saat dialog tulis disentuh)
2. Tetap dialog, dicatat sebagai deviasi yang dipertahankan — perubahan UI paling kecil, menambah deviasi baru di `docs/DESIGN.md`

**D3 — Forecast: isi baris `Lewat Jatuh Tempo`, isi total, dan bulan yang bisa dipilih?**
1. `Lewat Jatuh Tempo` = semua termin lewat jatuh tempo (bulan apa pun), tampil hanya di bulan berjalan; total = empat periode + `Lewat Jatuh Tempo`; bulan sebelum bulan berjalan tidak bisa dipilih (rekomendasi) — praktik SAP: item lewat jatuh tempo dibayar pada tanggal run, bukan di tanggal lamanya [SAP Help — Payment program due date]; total = kebutuhan kas bulan ini; AC7 dan AC8 tetap berlaku
2. `Lewat Jatuh Tempo` hanya termin lewat jatuh tempo dengan jatuh tempo di bulan yang dipilih; total hanya empat periode — termin lewat jatuh tempo dari bulan lalu tidak terlihat di forecast

**D4 — Akses: role mana yang mendapat key baru `purchase:payment:read` saat rilis?**
1. Migrasi data: role yang sudah punya `purchase:po:<kategori>:pay` mendapat `purchase:payment:read` (rekomendasi) — user Q1 "untuk sekarang purchase dulu saja": role Purchase yang membayar; tanpa grant, menu dan reminder kosong saat rilis (L552); pola `20261222130100_qc_category_scope_keys`
2. Role yang punya `purchase:tracking:read` — lebih luas, termasuk pembaca tracking yang tidak membayar
3. Tanpa migrasi; admin memberi key lewat editor RBAC — tanpa perubahan data, tetapi fitur tidak terlihat sampai admin bertindak

**D5 — Alur layar: ke mana klik reminder di bell membawa user?**
1. Halaman Purchase Payment tab `Termin`, terfilter nomor PO (`search=<po_number>`), set `Terbuka` (rekomendasi) — penerima reminder pasti punya `purchase:payment:read` (BR15); status, sisa, dan `Catat Pembayaran` ada di satu baris (BR18)
2. Detail PO (`/purchase/po/$slug`) — kartu `Termin Pembayaran` lengkap, tetapi tanpa status jatuh tempo baru
3. PO Tracking seperti notifikasi pembayaran — penerima tanpa `purchase:tracking:read` tidak bisa membukanya (L625)

Design notes that need no choice (one clear approach, `feature-design` step 4):
- The search box (PO number or supplier) is a list report element (DS-F02). It narrows the same set as the BR22 filters for
  the cards, the lists, and the forecast. It changes no BR.
- One event table for reminders, as the other notification sources (payment, count, receipt) are event rows; a
  notification row alone would repeat the snapshot per recipient.
- The term document response stays unchanged (strict, L034); the invoice fields reach the screen through the new reads.

### Session 2026-12-27 (round 2, answered)

- Q9: Which PO do the cards count? → A: option 1, default `Terbuka` = PO with a payment remainder above 0, PO `Not Scheduled`
  included; `Semua` adds paid PO; filters category, supplier, and currency (user 2026-12-27). BR5, BR22, AC31–AC34.
- Q10: List mode? → A: option 1, infinite with load on scroll for the term list, the payment history, and the invoice
  monitoring list (user 2026-12-27). BR23, AC35.
- Q11: Label language? → A: option 1, Indonesian labels. Decided from `AGENTS.md` → Language (UI text is Indonesian), not a
  user answer. BR24, AC36.

Round 2 question text (as asked):

**Q9 — C4: PO mana yang dihitung di kartu dashboard (Total Purchase Value, Total Paid, Outstanding)?**
Kenapa penting: tanpa batas, Total Purchase Value dan Total Paid terus naik dengan semua PO lama yang sudah lunas.
1. Default `Terbuka` = PO dengan sisa pembayaran > 0, termasuk PO `Not Scheduled`; pilihan `Semua` menambah PO yang sudah lunas; filter kategori, supplier, dan mata uang (rekomendasi) — aging SAP menghitung item terbuka pada tanggal kunci [SAP Aging Analysis]; sama dengan tab `Terbuka` di daftar PO (`po.schema.ts:301`)
2. Filter periode tanggal PO, default bulan ini — total per periode, tetapi PO lama yang belum lunas tidak tampil di default
3. Semua PO berstatus bayar tanpa batas — paling sederhana, angka Value dan Paid tidak bermakna untuk monitoring

**Q10 — C7: Mode muat daftar di halaman Purchase Payment (daftar termin, riwayat pembayaran, monitoring invoice)?**
Kenapa penting: `AGENTS.md` → Open decisions mewajibkan pilihan paged atau infinite per daftar baru; kartu dashboard tetap dihitung server dari semua baris terfilter.
1. Infinite, muat otomatis saat scroll, untuk ketiga daftar (rekomendasi) — sama dengan PO Tracking dan PO Delivery (termin-tracking BR28, `use-load-more-sentinel.ts:35-47`)
2. Paged (`page`, `take`) untuk ketiga daftar — mudah lompat halaman, beda dengan menu Purchase lain
3. Daftar termin paged; riwayat pembayaran dan monitoring invoice infinite — campuran, dua pola di satu halaman

**Q11 — C12: Bahasa label status dan tanda di layar?**
Kenapa penting: request §17.5 memakai nama Inggris, sedangkan aturan repo meminta teks UI berbahasa Indonesia; `Overdue` pembayaran harus beda dengan `Terlambat` ETA di PO Tracking (PU4).
1. Label Indonesia: `Belum Dijadwalkan`, `Terjadwal`, `Segera Jatuh Tempo`, `Jatuh Tempo Hari Ini`, `Lewat Jatuh Tempo`, `Lunas`; tanda `Dibayar Sebagian` dan `Invoice Belum Ada` (rekomendasi) — `AGENTS.md` → Language (UI Indonesia); `Lunas` dan `Dibayar Sebagian` sudah dipakai (`payment-preview.ts:65-66`); `Terlambat` sudah dipakai tracking BR21
2. Label Inggris persis request: `Not Scheduled`, `Scheduled`, `Upcoming`, `Due Today`, `Overdue`, `Paid`, `Partially Paid`, `Missing Invoice` — sama dengan dokumen request, beda dengan layar pembayaran yang ada
3. Label Indonesia dengan nama Inggris di tooltip — dua bahasa, teks lebih panjang

### Session 2026-12-27 (round 1, answered)

Request pending items that touch this slice: P09 → Q1 (answered). P07 (PO revision after partial receiving) changes terms
through PU3; this slice follows the current terms (BR13). P01–P06, P08, P10–P12 do not touch this slice.

- Q1 (P09): Who records the actual payment? → A: option 2 with a note, "2, untuk sekarang purchase dulu saja" (user 2026-12-27).
  Keep `purchase:po:<category>:pay`; no new key and no maker-checker. Now only Purchase roles hold the key. A Finance role can
  get it later through the RBAC editor without a code change. BR19, AC25, AB6.
- Q2: Which key opens the page? → A: option 1, new key `purchase:payment:read` plus the PO category read key, the PO Tracking
  pattern (user 2026-12-27). BR17, AC18, AC24.
- Q3: Which amount do the cards and the term check use? → A: option 1, supplier payable for every card and for the term check
  (user 2026-12-27). BR5. The term check stays `completeness.utils.ts:62`.
- Q4: Totals of PO in different currencies? → A: option 1, one row per currency plus one `Ekuivalen IDR` row from the locked
  rate of each PO (user 2026-12-27). BR6, BR7, AC6, AC30.
- Q5: Term status shape? → A: option 1, time status `Not Scheduled`, `Scheduled` (new, more than 7 days), `Upcoming`,
  `Due Today`, `Overdue`, `Paid`; separate flags `Partially Paid` and `Missing Invoice` (user 2026-12-27). BR3, BR9, BR20, AC2,
  AC4, AC26.
- Q6: Is an invoice required before a payment? → A: option 1, it does not block; `Missing Invoice` is a flag on the page and in
  reminders (user 2026-12-27). BR10, BR21, AC11, AC29.
- Q7: Invoice data? → A: option 1, invoice number (required) and invoice date (required, not after today) on the
  `SUPPLIER_INVOICE` document (user 2026-12-27). BR11, AC27, AC28, AB5.
- Q8: Recipients and overdue frequency? → A: option 1, fixed schedule H-7, H-3, H-1, H; overdue at H+1 then every 7 days until
  paid; recipients = active accounts whose role holds the Payment page key and the PO category read key; configuration through
  role grants (user 2026-12-27). BR12, BR15, AC17, AC21, AC22, AC23.

Round 1 question text (as asked):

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
ASSUMPTION A4: an active `SUPPLIER_INVOICE` document saved before the release has no invoice number or date and still counts as
an invoice for BR9; BR11 applies to new uploads only (production data rule: old rows keep their values).

## Dependencies on other slices

- PU1: the "Missing Terms" submit blocker and the PO blockers pattern (item 29); the PO detail tab `Payment` (request §20.3)
  if PU1 restructures the detail. PU5 adds no change to `po.service.ts` or `po.schema.ts` unless design needs a PO field.
- PU2: merge and split of a draft with terms must keep the term rules (`po.schema.ts:104-110`). Recommendation drafts have no
  terms (`po.service.ts:1897-1899`), so most merges carry none.
- PU3: PO revision after Ordered changes terms and due dates (request P07). Reminders follow the current due date (BR13).
  A PO cancel after a payment follows PU3 rules; PU5 lists no cancelled PO (A3).
- PU4: adds no PO status. PU4 BR3 (`docs/modules/purchase/tracking-simplify/README.md:252` on
  `feature/purchase-tracking-delivery`) derives the tracking status `Selesai` on read and keeps the PO status `RECEIVED`. The
  payable statuses of BR1 and `MUTABLE_ORDERED_PO_STATUSES` stay unchanged; a `Selesai` PO stays `RECEIVED` and stays on this
  page. PU5 has no `Selesai` term. The ETA indicator `Overdue` / "Terlambat" of PU4 and the term status `Overdue` / "Lewat
  Jatuh Tempo" of PU5 are different terms; the UI keeps both names apart (request §21.1, BR24).
- PU6: a PO from a Purchase Request reaches this page like any ordered PO. No other link.

Added by the design (2026-12-27):
- Any slice that adds a `NotificationType` must re-add `notifications_source_check` with every branch, including
  `PO_PAYMENT_TERM_REMINDER` and `reminder_id IS NULL`, when it merges after PU5 (and PU5 does the same when it merges
  later). Migration timestamps sort after the newest migration on the base branch at merge time.
- PU1 and PU3: the amend and the PO form keep term slugs for kept terms (`amend.service.ts:573`). Reminders and invoices
  key on `term_slug`; a change that renames slugs of kept terms would restart the stages and detach invoices.
- PU1 and PU3: a change to `term-document-upload-dialog.tsx` (replaced by the side panel, D2) or to the `Dokumen` step of
  `record-payment-dialog.tsx` conflicts with PU5; merge order decides who rebases.
- PU4: a change to the Purchase menu group in `sidebar.config.ts` conflicts with the new `Purchase Payment` entry
  (text conflict only).

## Ready summary

- Problem: Purchasing sees payment terms only inside each PO detail. Nobody sees due, overdue, or next-week obligations across
  PO, and nobody gets a reminder (request §17).
- Scope in: one `Purchase Payment` page (cards, term list, payment history, invoice monitoring, weekly forecast); derived term
  status and flags; invoice number and date on the `SUPPLIER_INVOICE` document; daily bell reminders H-7, H-3, H-1, H, and
  overdue every 7 days; new key `purchase:payment:read`; `Catat Pembayaran` from the page through the existing endpoint.
- Scope out: term creation and edit, the "Missing Terms" submit blocker, PO approval and revision, tracking, Purchase Request,
  Accurate, payment currency check, payment edit, supplier credit, email or push, a reminder settings screen.
- Rules and examples: 24 BR (BR1–BR24), 36 AC (AC1–AC36), 6 abuse cases (AB1–AB6), 4 ASSUMPTION (A1–A4).
- Dependencies:
  - PU1: "Missing Terms" submit blocker and PO blockers (item 29); the PO detail tab `Payment`.
  - PU3: PO revision after Ordered changes terms and due dates (P07); reminders follow the current due date (BR13); cancel
    after a payment (A3).
  - PU4: adds no PO status (PU4 BR3 derives `Selesai` on read and keeps `RECEIVED`), so the payable statuses of BR1 stay
    unchanged; "Lewat Jatuh Tempo" stays apart from the ETA label "Terlambat" (BR24).
  - PU2 and PU6: no blocking link (Dependencies on other slices).
- Design inputs still to read: development data (holder count of `purchase:payment:read` recipients, L552; row volume).

## Ready

Ready: 2026-12-27, user. The user accepted ASSUMPTION A1–A4 at the Ready stop.

Ready (month filter, BR25–BR29, AC37–AC45): 2026-12-31, user. No open assumption.

SA hand-off note (month filter, 2026-12-31): self-review part A passed. Every answer is in the rules, each AC has a
screen or `API`, and `ui.md` holds each new element. SA executor: `claude:claude-opus-5-6` (this session). No open
question for `ARC`. The user chose one session for every position (`Inline`), which answers the boundary question.

## Self-review (feature-design step 6, 2026-12-27)

Part A — requirement files:

- [x] Every user answer appears in the docs: Q1–Q11 map to BR and AC rows (Clarifications); A1–A4 accepted at Ready. Each
      Clarifications entry still holds; D1–D5 change no BR or AC.
- [x] No business rule or term is invented. Design-level choices are D1–D5. New UI terms (`Purchase Payment`, tab names,
      labels) come from request §17, §20.1, and BR24. The search box narrows the BR22 set and adds no rule.
- [x] Each AC can be tested or checked as a QA black-box case (`Covered by` column; QA scope line).
- [x] Every screen has its Screen flow entry and `Elements` table ([ui.md](ui.md)); every `Elements` row names its data;
      no Permission matrix cell is empty.
- [x] [ui.md](ui.md) has the Screen design decisions table before the first `Elements` table (L326).
- [x] A BR that names a UI part lists its screens through its ACs: BR5 and BR6 → cards (AC5, AC6), BR24 → tab `Termin`
      (AC36). UI tests AC35 and AC36 assert the labels and the list. The BR rows were not edited (closed at Ready).

Part B — technical files and the whole folder:

- [x] Permission keys decided: new `purchase:payment:read`; existing category `read`, `pay`, `document`. Delete strategy
      decided per table ([data.md](data.md) → Delete strategy). Contract compatibility decided ([api.md](api.md) →
      Contract changes). No endpoint is renamed (L516).
- [x] [data.md](data.md) names the constraint of each new invariant. The flag column `idempotency_key` scopes the
      invoice-required CHECK for old rows (L223). Snapshot inputs are bounded and each CHECK accepts every value the job
      can write: offsets, remaining > 0, term number ≥ 1 without an upper bound (L458).
- [x] PU5 designs no new cancel or reversal. The existing payment cancel keeps its key and hash (`schema.prisma:2436-2437`).
      The new upload replay has scope, key, and `request_hash` (S11, L452).
- [x] Resend safety names where the first attempt lives: upload → `purchase_order_payment_term_documents`
      `(po_id, uploaded_by, idempotency_key, request_hash)`; payment → `purchase_order_payments` (existing); job →
      reminder and notification unique keys (L455).
- [x] Grep of `purchase:payment:read`, `PO_PAYMENT_TERM_REMINDER`, the status codes, and the BR24 labels over this folder,
      `docs/modules/notification/`, and the termin-tracking files: every hit agrees (L224).
- [x] Consumer rule: each of the five reads has an `Elements` row; each `Elements` data name has a source in
      [api.md](api.md) or [data.md](data.md); the job is the consumer of `notifyAccountsBatch`.
- [x] `SOP decisions` lists every choice with its rule ID.
- [x] Content fingerprint (L267): no screen of PU5 compares a fingerprint (no stale notice). The one hash in the design,
      the upload `request_hash`, is a JSON tuple.
- [x] Rule rows read for every cited rule ID: S01, S05, S09, S10, S11, S13, D03, D04, D09, D10, D11, D13, D14, J01–J09, A08,
      H06, FA03, FD04, DS-F04, DS-M07, DS-G02, DS-G04, DS-W01. Clauses covered; D11 soft-delete clauses do not apply (no new
      soft-delete table); J02 does not apply (cron, no enqueue after a write) (L226).
- [x] Lock before each side effect: upload → `lockPurchaseOrder` with the S3 object deleted on every failure path, tests
      planned; job → no PO lock, stale snapshot accepted and named, test planned ([flow.md](flow.md), L233).
- [x] Restated rules quoted by path:line with their machine check: DS-F04 deviation `docs/DESIGN.md:943` and DS-M07
      `docs/DESIGN.md:949` (review only; palette is the only gated DS check); S11 `rules.md:155` (test T08 + review); FA03
      `frontend-dev-flow/references/rules.md:48` (FS1). Polarity checked for the BR3 order, the offset CHECK, and the
      invoice-required CHECK (L360, L505).
- [x] "Previous run" reads (L368): the job reads only the reminder unique key; no code updates or deletes reminder rows.
- [x] `module-documentation` design checklist: every item has a status; no Zod field copied; every key exists or is
      planned; every BR has an AC; every AC names its screen or `-`; Abuse cases with AB4; QA scope recorded;
      Normalization table present; links resolve. Exception: this README is above 200 lines (rule 9) because it keeps the
      discovery record (Clarifications); task detail stays out of it.

## Open questions

- None open.
