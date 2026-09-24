# Purchase PO — Payment-Term Unpay UIT

## Scope and environment

Verify the Phase 2a payment-term unpay flow in a local or test environment
with a PO that has at least one `PAID` payment term. Use a non-system account
with the applicable category-scoped `pay` permission. Never record credentials
or tokens in screenshots.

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
| Authorised `PAID → UNPAID` flow | TBD <!-- verify after FE implementation --> | TBD |
| Mandatory reason validation | TBD <!-- verify after FE implementation --> | TBD |
| 409 stale-version recovery | TBD <!-- verify after FE implementation --> | TBD |
| 403 permission boundary | TBD <!-- verify after FE implementation --> | TBD |
| Responsive/light-dark/accessibility | TBD <!-- verify after FE implementation --> | TBD |
