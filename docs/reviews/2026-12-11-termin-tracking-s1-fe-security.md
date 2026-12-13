# Frontend Security Review — termin-tracking S1 (fe track)

Scope: apps/web/src/features/purchase/po (payment dialogs, payment history, terms card, po.service, use.po, amend term lock), apps/web/src/test/purchase/po (route `apps/web/src/app/(application)/purchase/po/$slug` unchanged)
Skill: frontend-security-review
Findings: 3 found, 0 high, 0 medium, 3 low (F3 reopened and fixed in Amendment 1, 4a103f8cb). F1 and F2 fixed in df98bc461; F3 rejected with evidence. 0 open. F1 `FD05` deprecated `fetchQuery`; F2 UX over-limit check on floats; F3 document term chosen by a response diff.
Remediation: F1 `queryClient.query` in both hooks and two tests; F2 over-limit message from `paymentUnallocatedAmount` (shared allocation, decimal strings); F3 no change, comment added (see dispositions).
Re-review: after the live QA rerun fix (P1 negative term amount shown as "-", P2 stale payable message removed from the save path): `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate` exit 0 (492 files 4786 tests). `test:ui src/test/purchase/po` exit 0 (61 files, 838 tests). `verify-greps.ts --include-ui` exit 0 (no hit). Earlier re-review: after the CODE A1 fe r1 fix (paid date bound is the PO creation day, cancel hook tests, amend guard for every unlocked term at 0 or below): `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate` exit 0 (conventions 0 error, arch 11 pass, tsc, test:logic 492 files 4786 tests). `test:ui src/test/purchase/po` exit 0 (61 files, 836 tests). `verify-greps.ts --include-ui` exit 0 (no hit). The client checks stay UX only; the backend `requirePerm` and the paid date check stay the authority. Earlier re-review: after 4a103f8cb (Amendment 1, T27): `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate` exit 0 (conventions 0 error, arch 11 pass, tsc, test:logic 492 files 4778 tests). `test:ui src/test/purchase/po` exit 0 (833 tests). `verify-greps.ts --include-ui` exit 0 (no hit). `bun run check:parity` exit 0. Earlier re-review (343a4ff79): (CODE r1 fixes: VALIDATION_ERROR left the payment post-replay codes, dropzone locked while busy or uncertain): `bun run --cwd apps/web gate` exit 0 (conventions 0 error, arch 11 pass, tsc, test:logic 492 files 4775 tests). `test:ui src/test/purchase/po` exit 0 (59 files, 821 tests). `verify-greps.ts --include-ui` exit 0 (no hit, 1726 added lines). `check:parity` exit 0. `bun run check:security -- --base cedb25ccb --head HEAD` exit 0, prints `security-quality: PASS`.
Status: PASS
Date: 2026-12-11
Diff: `git diff 5ea4a77aa..HEAD -- apps/web/` (contract SHA 250939525, fork 5ea4a77aa; T13 83c2387fd, T14 3c8a9bfc8, T15 c73c37bb5, fix 4a4f9c7ae)
Outcome: succeeded (continuation launch applied the accepted dispositions).

## Entry points reviewed: 5

1. Record a payment: `po-payment-terms-card.tsx` (`Catat Pembayaran`) → `record-payment-dialog.tsx` → `useFormPurchaseOrderPayment` (outcome layer, `use.po.ts`) → `poService.recordPurchaseOrderPayment` →
   `POST /api/app/purchase/po/:slug/payments`, `requireAnyPerm(purchase:po:{fragrance,import,local}:pay)` plus the category `pay` key in the service. Backend: verify after merge (route not in this worktree).
2. Cancel a payment: `payment-history.tsx` (`Batalkan Pembayaran`) → `cancel-payment-dialog.tsx` → `useActionPurchaseOrderPaymentCancel` → `poService.cancelPurchaseOrderPayment` →
   `POST /api/app/purchase/po/:slug/payments/:payment_slug/cancel`, same keys. Backend: verify after merge.
3. Optional payment document: `payment-document-fields.tsx` → `useActionPurchaseOrderTermDocument.upload` → `POST .../payment-terms/:term_slug/documents` (existing route), category `document` key.
4. Payment history and summary: `po-payment-terms-card.tsx`, `payment-history.tsx` → `GET /api/app/purchase/po/:slug` (existing), category `read` key.
5. Amend term lock: `amend-form.ts`, `amend-payment-terms.tsx` → `PATCH .../amend` (existing route; the server lock BR13 is the authority).

## Findings

1. **apps/web/src/features/purchase/po/use.po.ts:613 — deprecated `queryClient.fetchQuery` (FD05)** · 🟡 low
   Evidence: `verify-greps.ts --include-ui` [6d] reports `use.po.ts:613` and `use.po.test.tsx:405`, `:437`. The cancel hook `refreshAfterConflict` (`use.po.ts`, copied from the removed pay-term hook) uses the same call.
   Risk: style and upgrade break only; no security impact. The `frontend-verify` grep is red until fixed.
   Disposition: accepted, fixed in df98bc461. `verify-greps.ts --include-ui` exits 0 (no hit in 1576 added lines).
   Proposed fix: replace `queryClient.fetchQuery(poQueries.detail(slug))` with `queryClient.query(poQueries.detail(slug))` in both hooks and `qc.fetchQuery` with `qc.query` in the two tests; run `use.po.test.tsx` again.
2. **apps/web/src/features/purchase/po/components/payment/record-payment-dialog.tsx:98 — over-limit pre-check compares floats (FF05, FA01)** · 🟡 low
   Evidence: `Math.round(Number(amount) * 100) > Math.round(remaining * 100)`. Above about 9×10^13 the double loses cents. The default date bound `todayInJakarta()` reads the device clock.
   Risk: UX only. A wrong pre-check shows a wrong field message or sends an amount that the server refuses with 422 at `amount`, which the dialog maps to the field. The server is the authority (BR3); no bypass.
   Disposition: accepted, fixed in df98bc461. The float check is gone; `paymentUnallocatedAmount` (payment-preview.ts) reads `unallocated_amount` of the shared allocation. The 422 mapping stays the authority. UI test: 3.000,01 against 3.000.
   Proposed fix: compare the decimal strings with the shared decimal helper (the allocation already gives `unallocated_amount`: show the message when `buildPaymentPreview` finds money above the remaining payable), or drop the client pre-check and show the 422 message.
3. **apps/web/src/features/purchase/po/components/payment/record-payment-dialog.tsx:35 — the document goes to the first term whose `paid_amount` grew between two PO snapshots (FS09, FD09)** · 🟡 low
   Evidence: `firstTouchedTerm(before, after)` diffs the PO the dialog opened with against the saved response. A payment of another user that lands between the two snapshots can move a term of the same PO.
   Risk: a supporting document attached to the wrong term of the same PO. The upload still passes the server permission and version checks; no cross-PO or cross-user data exposure.
   Disposition: rejected with evidence. The record call sends `expected_version` of the snapshot the dialog opened with. Any other payment in between bumps the version and the server answers 409, so a saved response differs from that snapshot only by this payment. A comment at `record-payment-dialog.tsx` (`firstTouchedTerm`) states this; code kept, fixed in df98bc461 (comment only).
   Proposed fix: let the contract return the slug of the first term that the new payment closed or paid (or the payment slug), and upload to that term. Until then, keep the diff and show the term number in the success text ("Dokumen diunggah ke Termin n").

## Amendment 1 (T27) dispositions

- **F3 fixed in 4a103f8cb.** The contract now returns `recorded_payment.first_term_slug` (T25, fbfe6a63c). `record-payment-dialog.tsx` uploads to that term and the `firstTouchedTerm` diff is gone. A null or absent value uploads nothing and shows "Pembayaran sudah dicatat, tetapi dokumen gagal diunggah: termin tujuan tidak ditemukan". Tests: three F3 cases in `record-payment-dialog.test.tsx`.
- **Cancel idempotency (BE-SEC-04, AC8b) fixed in 4a103f8cb.** `useFormPurchaseOrderPaymentCancel` runs the cancel on the outcome layer: one key per dialog open, `Kirim Ulang` keeps the key and the note, a changed note gets a new key. `cancelPurchaseOrderPayment` sets `throwOnUnknownOutcome`. The earlier "Cancel has no key by contract" line no longer holds. Tests: `use.po.test.tsx`, `cancel-payment-dialog.test.tsx`, `cancel-payment-dialog.key.test.tsx`.
- **QA P1 / A13 / AC15b fixed in 4a103f8cb.** `summarizeAmendTerms` returns "Tagihan supplier baru lebih kecil dari nominal yang sudah dibayar." and "Termin terakhir yang belum dibayar harus lebih dari 0."; the amend submit stops on either message and sends nothing. Tests: `amend-drawer.terms-guard.test.tsx`, `po-amend-calc.test.ts`.
- **A12 / AC1b fixed in 4a103f8cb.** `Tanggal Bayar` cannot pick a day before the PO date; a 422 at `paid_on` maps to the field. The server stays the authority. Tests: `record-payment-dialog.test.tsx`.
- **Branch w4 F2 fixed in 4a103f8cb.** The preview sends the new payment without `created_at`, so the shared allocation sorts it after stored payments of the same `paid_on`. Test: `payment-preview.test.ts`.

## Checked, no issue

- Authorization (FS01): the route guard of `/purchase/po/$slug` is unchanged. `Catat Pembayaran`, the row `Batalkan Pembayaran`, and the document section sit behind `<Can>` with `poPermission(po.category, "pay" | "document")` (`po-payment-terms-card.tsx:31`, `payment-history.tsx:27`, `payment-document-fields.tsx:17`). Keys come from `PERMISSIONS` through `poPermission`; no raw string; no new super-admin logic; no sidebar change. Tests: hidden without the key and on a non-payable PO (`po-payment-terms-card.test.tsx`, `payment-history.test.tsx`, `record-payment-dialog.test.tsx`). Backend `requireAnyPerm` and the service `pay` check: verify after merge (BE track T10).
- Tokens and session (FS02, FA07): no Web Storage, token, or user in a URL, log, or store write.
- Transport (FS07, FS08, FD03, FA02): both calls live in `po.service.ts` through `apiFetch`. The record call sets `throwOnUnknownOutcome: true`. No new `fetch`.
- Rendering (FS03): `note`, `cancel_note`, `created_by`, `cancelled_by` render as React text. No `dangerouslySetInnerHTML`, `eval`, print builder, or `href` from user data added.
- Redirects (FS04): none added. Env (FS05): no `VITE_*` added. Dependencies: no package change.
- Errors (FS06): the dialogs show the backend `ApiClientError.message`, mapped field issues, or a generic Indonesian text. No stack, no `console.*`.
- Client trust and integrity (FF05, FS09, FS10, FS11, FS12, FD09, AB1): the record body holds `amount`, `paid_on`, `note`, `expected_version`, `idempotency_key` only (`toPaymentRequest`; `PaymentFormSchema` omits the version and key and the wire schema is `.strict()`). The browser sends no term amount, term state, IDR amount, or status. `Pratinjau alokasi` runs the shared allocation for display; the server result decides (FA01, `payment-preview.ts`). One idempotency key per dialog open (body mounts per open) and per payload; a lost answer keeps the key, the form turns read-only, and `Kirim Ulang` resends the same key and payload (`record-payment-dialog.key.test.tsx`, `use.po.test.tsx`). A resend rejected by a listed code unlocks the form. A refresh failure after a save goes to the page notice, not a failed save (`onRefreshResult`). No personal data in URLs.
- Double submit: the submit button disables while busy, and the outcome layer blocks a second send (`inFlight`, slot). The server key check is the guard (S11, BE T8).
- Cancel (Amendment 1): the body holds `note`, `expected_version`, and `idempotency_key` (one per dialog open). A repeat after a lost answer replays the first result; the hook refreshes the detail on every 409. The destructive action stays behind a dialog with a required note.
- Uploads (FS09): the file input is the shared dropzone (hidden input behind a shadcn `Button`); the client file name is a default title only, never a path or key; size, type, and magic bytes are enforced by the backend.
- Amend lock (BR13, AC15): UI only; `locked` now includes a term with `paid_amount` > 0. The server lock decides.

## Coverage (owasp.md)

- Idempotency: found, one key per dialog open and per payload, kept while uncertain (FS10, FS12); tested in `record-payment-dialog.key.test.tsx`. Cancel carries a key since Amendment 1 (one per dialog open, kept while uncertain).
- Race conditions: stale version (409 `STALE_PURCHASE_ORDER_VERSION`) shows "PO sudah berubah. Muat ulang lalu catat lagi." and refreshes the detail. Parallel payments are a backend lock (BE T8, AB3, AB5).
- N+1 / HTTP N+1: none. One call per action; the detail carries `payments` and `payment_summary`; `po.service.test.ts` asserts the exact call lists.
- A01 Access control: UI layers present, API is the authority (verify after merge). A02 Misconfiguration: no change. A03 Supply chain: no package change. A04 Crypto: n/a. A05 Injection: n/a (React text, no HTML). A06 Insecure design: server-computed allocation, amounts, and status (AB1). A07 Authentication: no change. A08 Integrity: payments append-only; cancel needs a note; no client authority fields. A09 Logging: n/a for the browser (activity log is BE T10). A10 Exceptional conditions: lost answer is an uncertain state; no error text of the server internals.
- API1 Object level: the payment slug in the URL comes from the loaded PO; the server returns 404 for a payment of another PO (BE T10). API3 Property level: no client-set owner, status, or price. API4 Consumption: `note` capped at 500 in the form and the contract.

## L230 table: ui.md `Elements` rows and permission matrix lines

| ui.md row or line | Component (file:line) | Result |
|---|---|---|
| `Catat Pembayaran` (card header), payable and remaining > 0, pay key | `po-payment-terms-card.tsx:26,31` | match |
| Summary line `payment_summary` + `currency` | `po-payment-terms-card.tsx:35` | match |
| Term row labels `Lunas` / `Dibayar Sebagian` / `Belum Dibayar` | `po-payment-term-row.tsx:19-20,39` | match |
| Chip `Disesuaikan`, text `Rencana <planned_amount>` | `po-payment-term-row.tsx:37-38` | match |
| Term documents (existing) | `po-payment-term-row.tsx` collapsible, `onAddDocument` | match |
| `Riwayat Pembayaran` row fields (`paid_on`, `amount`, `amount_idr` non-IDR only, `note`, `created_by`, status, `cancel_note`, `cancelled_by`, `cancelled_at`, legacy `Termin n`) | `payment-history.tsx:21-31` | match |
| `Batalkan Pembayaran` (row), active rows of a payable PO, pay key | `payment-history.tsx:27` | match |
| Empty history "Belum ada pembayaran." | `payment-history.tsx:43` | match |
| Dialog `Catat Pembayaran`: `Nominal`, `Bayar Lunas`, `Tanggal Bayar`, `Catatan`, `Pratinjau alokasi`, `Dokumen (opsional)`, buttons, messages, DS-M07 text, close question | `record-payment-dialog.tsx:139-171`, `payment-document-fields.tsx:19-20` | match (refresh-failed notice fixed in 4a4f9c7ae) |
| Dialog `Batalkan Pembayaran`: title, `Catatan` required, button, toast | `cancel-payment-dialog.tsx:37-56` | match |
| Amend: term locked when `paid_amount` > 0 | `amend-form.ts:98-99`, `amend-payment-terms.tsx:35` | match |
| Removed: per-term `Bayar` and `Batalkan Pembayaran`, `PayTermDialog`, `UnpayTermDialog` | files removed in c73c37bb5 | match |
| Permission matrix: read → terms, summary, history; pay → record and cancel; document → upload | `<Can>` per control as above | match |
