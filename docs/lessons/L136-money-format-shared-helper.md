# L136 — Money display through the shared currency helper

Date: 2026-11-12 · Area: frontend · Source: verify · Status: active
Keywords: currency, IDR, Intl, formatCurrencyAmount, Total PO, decimals, test:ui

## Symptom

The final `bun run --cwd apps/web test:ui` of the RM notes branch failed two tests in
`po-editor.wo-single-approval.integration.test.tsx`: "Total PO: Rp 400,00" did not match
`/^Total PO:\s*Rp\s*400$/`. The same tests are red on main. The ledger of the PO discount plan had
recorded them green.

## Cause

`po-editor.tsx` formatted "Total PO" with `Intl.NumberFormat("id-ID", { style: "currency", maximumFractionDigits: 2 })`.
That style keeps two fraction digits for IDR on Node 22 and on Bun. The other PO screens use
`formatCurrencyAmount` (`apps/web/src/lib/utils/currency.ts:15`): IDR whole, other currencies two
decimals. The earlier green run is not reproducible here; the runtime that produced "Rp 400" is unknown.

## Rule

Format a money amount with formatCurrencyAmount; Intl currency style adds ,00 to IDR on Node 22 and Bun.

## Guard

`po-editor.wo-single-approval.integration.test.tsx` asserts "Rp 400" and "Rp 950.000". Follow-up:
a `verify-greps` pattern for `style: "currency"` in `apps/web/src/features/`.

## Evidence

Branch `feature/rm-recommendation-notes`, ledger rows "verify final" and the PO fix row of
`docs/plans/2026-11-11-rm-notes.md`; `node -e` and `bun -e` both print "Rp 400,00" for the old formatter.
