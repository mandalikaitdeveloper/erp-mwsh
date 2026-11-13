# Purchase PO — Payment-Term Unpay E2E / UIT

> **Current P2 closure note (2026-09-28):** The historical Phase 2a rows below
> describe their original browser run and are not fresh evidence for the current
> Purchase P2 permissions/UI change. The current verification matrix is
> [`purchase-p2-permissions-ui-verification.md`](./purchase-p2-permissions-ui-verification.md).
> Browser UAT was not run in this continuation per user instruction; no new
> PASS status is inferred from the historical rows.

## Scope and environment

Verify the Phase 2a payment-term unpay flow in a local or test environment
with a PO that has at least one `PAID` payment term. This document is the
pre-run checklist: complete the preflight and identify the exact records before
opening the browser. Use a non-system account with the applicable
category-scoped `pay` permission. Never record credentials or tokens in
screenshots or logs.

## Preconditions and test data

- Apply the additive migration `20260924090000_purchase_v15_payment_term_unpaid`
  to the local development database and confirm API/web servers use that DB.
- Start PostgreSQL and Redis, then start API on `:3000` and web on `:3001`.
  Drive the browser through `http://localhost:3001` so the refresh cookie stays
  same-origin through the Vite proxy.
- Use only seeded active accounts and master data. The PO itself is not seeded
  by `apps/api/prisma/seed.ts`; the full mutation flow therefore requires a
  clearly marked temporary PO fixture created from seeded supplier/RM data.
  Record its unique slug before test, verify it has no receipt/allocation side
  effects, and delete only that fixture and its exact linked records afterward.
- The approved Task 8 run used a temporary fixture and a separate seeded
  approver; that fixture was removed after verification. Do not reuse or mutate
  the read-only k6 PO used for the current visual preview.
- Capture console/page errors and relevant request method, path, status, and
  payload shape; redact credentials, cookies, authorization headers, and
  unrelated personal/business data.

## Complete browser test matrix

| ID | Scenario | Expected result / evidence |
|---|---|---|
| E2E-01 | Login as seeded authorised user and open a non-cancelled PO detail | Auth guard resolves; detail and payment-term section render; no uncaught page error. |
| E2E-02 | Inspect an already `PAID` term | `Batalkan Pembayaran` is visible only for a user with the PO category `pay` permission; dialog has correct term, amount, due date, required reason, cancel and submit controls. |
| E2E-03 | Submit an empty or whitespace-only reason | Client blocks submission; no unpay request is sent; field validation is visible. |
| E2E-04 | Submit a valid unpay reason | One `PATCH /api/app/purchase/po/:slug/payment-terms/:term_slug/unpay`; request contains integer `expected_version` and trimmed reason; term becomes `UNPAID`; PO aggregate recalculates; timeline shows the reason; dialog closes. |
| E2E-05 | Reload PO detail after unpay | State remains `UNPAID`; `PAYMENT_TERM_UNPAID` timeline event and reason persist. |
| E2E-06 | Pay the term again | Term returns to `PAID`, aggregate status recalculates, and the unpay timeline entry remains immutable. |
| E2E-07 | Force a stale-version conflict (409) using a second authorised context | Dialog stays open, displays conflict/reload notice, and does not silently submit against refreshed state; explicit reload updates the version before retry. |
| E2E-08 | Open a `DRAFT` PO and attempt unpay at the API boundary | API returns 422 `ValidationError`; no term, PO version, activity, or timeline mutation. This is also covered by route/service integration tests. |
| E2E-09 | Attempt unpay without category-scoped `pay` permission | Action is hidden/disabled in UI; API returns 403. API auth matrix is covered by integration tests; browser denial requires a seeded account without that permission. |
| E2E-10 | Inspect dialog at desktop and 390px mobile width, light theme | No horizontal overflow; target/reason/actions remain visible and usable. Dark mode is not required by the frontend UI SOP. |
| E2E-11 | Keyboard-only dialog interaction | Focus reaches reason, cancel, submit; focus stays managed by dialog; Enter/Space activation works and errors are announced. |
| E2E-12 | Inspect read-only receipt history after the component extraction | Existing receipt history content and reversal action render unchanged; no page or non-auth console errors. This check does not mutate data. |

Run E2E-01 through E2E-07 and E2E-10/11 only against the isolated temporary
fixture. Keep the same browser/server session through the matrix; do not restart
servers between cases. E2E-12 is read-only and may use an existing seeded or
known-safe PO. E2E-08/09 are covered by integration tests unless suitable
pre-seeded records and separate accounts are available.

## Authentication and permission behavior

- Sign in as an authorised buyer and confirm the paid term exposes
  `Batalkan Pembayaran`.
- Sign in without the category-scoped `pay` permission and confirm the action
  is hidden or disabled and the API returns 403.

## Primary flow

1. Open an ordered PO detail with a paid payment term.
2. Choose `Batalkan Pembayaran`.
3. Confirm the dialog identifies the target term and amount.
4. Submit with a nonblank reason.
5. Confirm the term changes to `UNPAID`, the aggregate payment status is
   recalculated, and the timeline shows `PAYMENT_TERM_UNPAID` with the reason.
6. Confirm the network request is `PATCH` to
   `/purchase/po/:slug/payment-terms/:term_slug/unpay` with a strict numeric
   `expected_version` and reason.

## Validation and error states

- Empty and whitespace-only reasons are rejected without a request.
- A reason longer than 500 characters is rejected.
- A stale version shows the existing conflict/reload notice and does not
  silently overwrite the PO.
- A DRAFT PO and an already-unpaid term show the API validation error.

## Responsive and accessibility checks

- Verify the dialog and payment-term action at mobile and desktop widths.
- Confirm keyboard focus reaches the reason field, cancel, and submit controls.
- Confirm the destructive action has a visible pending/disabled state.
- Check both light and dark themes; reason text is rendered as text, not HTML.

## Evidence and sign-off

Capture the browser screenshot, console/network result, and test account role
for each completed row. Replace `TBD` after implementation and live browser
verification.

| Check | Evidence | Status |
|---|---|---|
| Authorised `Pay → Unpay → Pay` flow | Phase 2a plan Task 8 browser run; seeded buyer + separate seeded approver; temporary PO fixture cleaned after run. | PASS |
| Mandatory blank-reason rejection | Phase 2a plan Task 8 browser run; no request submitted for blank reason. | PASS |
| 409 stale-version recovery | Phase 2a plan Task 8 browser run; conflict notice held until explicit reload, then unpay succeeded. | PASS |
| Timeline reason and persistence | Phase 2a plan Task 8 browser run; unpay reason rendered after success and re-pay. | PASS |
| Responsive desktop + 390px light-mode rendering | Phase 2a plan Task 8 browser run. Dark theme intentionally excluded by frontend UI SOP. | PASS |
| API 403/422 boundaries | `po.routes.test.ts` integration matrix; 55 tests pass. | PASS (API) |
| Receipt History after extraction | Live headed Chrome at `/purchase/po/k6-purchase-v15-idempotency`; `Receipt History` visible; 0 page errors and 0 non-auth console errors. Screenshot: `/tmp/erp-browser-evidence/po-detail-live-preview.png`. | PASS (read-only) |
| 390px post-extraction receipt-history viewport | Not separately re-run after extraction; markup moved without changes. | NOT RUN |

## Negotiated exchange rate (2026-10-23)

Plan: `docs/plans/2026-10-23-po-negotiated-rate.md`. PRD §18.

| # | Screen | Steps | Expected |
|---|---|---|---|
| NR1 | Create PO DRAFT, USD supplier | Pick the supplier | "Kurs kesepakatan" shows the master rate; "Kurs master: 1 USD = Rp…" below |
| NR2 | Same | Type 15.800 | IDR estimates follow 15.800; warning "berbeda dari kurs master"; "Pakai kurs master" resets |
| NR3 | Edit PO DRAFT with a saved rate | Open the editor | The saved rate stays; master does not overwrite it |
| NR4 | Create PO DRAFT, master USD missing | Save without a rate, then with a typed rate | First: "Kurs wajib diisi untuk supplier non-IDR"; second: saves |
| NR5 | Approve dialog, USD PO | Open | "Kurs kesepakatan", "Kurs master", "Selisih vs master" (IDR); approve locks the draft rate |
| NR6 | Approve dialog, master missing | Open | Notice "tidak tersedia untuk pembanding"; Setujui stays enabled |
| NR7 | Amend ORDERED USD PO | Change only the rate | IDR summary and terms recompute; timeline shows "Kurs: old → new" |
| NR8 | Amend with a PAID term | Open | Rate input disabled; "Ada termin lunas — kurs tidak dapat diganti." |
| NR9 | Add To PO, USD supplier, no draft | Type a rate, Add to PO | IDR estimate uses it; the new draft has that rate |
| NR10 | Add To PO, supplier with a draft | Open | "Masuk ke draft … · kurs draft … tetap dipakai"; input disabled; merge keeps the draft rate |

| Check | Evidence | Status |
|---|---|---|
| NR1–NR10 component behavior | `po-editor.test.tsx`, `approve-dialog.test.tsx`, `po-actions.test.tsx`, `po-timeline.test.tsx`, `rm-supplier-compare-dialog.test.tsx` (test:ui, 2026-10-23) | PASS (component) |
| NR1–NR4 live browser | 2026-10-24, headless Chromium on the dev database. Fixture `uit-nr-` (maker and approver accounts with their own role, USD supplier, RMs, warehouse, APPROVED Work Order), removed afterwards. Master USD 18.137,24 prefilled; typed 15.800 moved the IDR estimate to Rp790.000; the saved 15.800 stayed on edit; with master hidden, save was refused until a rate was typed (15.900). | PASS |
| NR5–NR10 live browser | 2026-10-24, same fixture, second run. Approver saw the negotiated 15.800, master, and IDR difference, and approve locked 15.800; with master hidden, the notice showed and approve stayed enabled; a rate-only amend to 16.000 showed "Kurs: 15.800 → 16.000" in Riwayat; after a paid term the amend rate was disabled; Add To PO created a draft at 15.900, and a second Add To PO merged into it at 15.900 (typed 17.000 ignored). | PASS |
| Browser run notes | The first run failed NR5–NR10 on the script order (draft not submitted; NR4 draft became the merge target), not on the product. The USD master was hidden by one inserted snapshot and restored by deleting it. Screenshots stayed in `/tmp/erp-browser-evidence/` and were removed. | — |

## Manual draft idempotency (2026-11-12)

Module docs: `docs/modules/purchase/po-draft-idempotency/`. Plan: `docs/plans/2026-11-12-po-draft-idempotency.md`.

| ID | Scenario | Steps | Expected result |
|---|---|---|---|
| DI1 | Retry after a lost response | Save a new draft; the response is lost; save again with the same form | One draft in Draf PO; the request reuses the key (README BR5, BR10) |
| DI2 | Payload changed before a retry | Save fails on the network; change a line; save again | A new key; one draft with the changed line |
| DI3 | Create 409 `IDEMPOTENCY_CONFLICT` | Server answers 409 with this code | Toast "Draf PO belum disimpan karena penyimpanan sebelumnya memakai data yang berbeda. Periksa daftar Draf PO agar tidak ganda, lalu simpan lagi."; no version notice; the next save uses a new key |
| DI4 | Create 409 `WORK_ORDER_ALLOCATION_OVERFLOW` | Allocate more than the open Work Order quantity | Toast "Alokasi melebihi sisa Work Order yang disetujui. Kurangi alokasi, lalu simpan lagi."; no version notice |
| DI5 | Create 409 with another code | For example `PURCHASE_PO_DRAFT_LOCK_TIMEOUT` | Toast with the server message |
| DI6 | Replace 409 | Edit a draft that another user changed | The version-conflict notice with "Muat Ulang Data", as before |

| Check | Evidence | Status |
|---|---|---|
| DI1–DI2 hook behavior | `src/test/purchase/po/use.po.test.tsx` "useFormPurchaseOrder idempotency key" (test:logic, 33 pass) | PASS (logic) |
| DI3–DI6 component behavior | `src/test/purchase/po/components/po-editor.test.tsx` "create 409" (test:ui, 75 pass) | PASS (component) |
| Live browser | Not run: no layout change; browser runs need the user's go-ahead | — |
