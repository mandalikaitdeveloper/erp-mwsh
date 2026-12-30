# L697 — A new column in a fixed table splits the amounts of its neighbors

Date: 2026-12-30 · Area: frontend · Source: execution · Status: active
Keywords: table-fixed, column, width, amount, wrap, overflow-wrap, responsive, browser

## Symptom

The PO detail showed "Rp6.498.0" on one line and "00" on the next at 768, 1024, and 1280 px. All tests were green, and no cell overflowed.

## Cause

The new column "Aksi" took width from the equal columns of a `table-fixed` table. The cells use `overflow-wrap: anywhere`, so an amount breaks inside its digits and `scrollWidth` shows no overflow.

## Rule

When you add a table-fixed column, set every column width; check in a browser that no amount wraps at 768–1280 px.

## Guard

None in code: jsdom has no layout. In the browser check, count the client rects of each number with a `Range`; more than one line is a FAIL. Use a large amount such as Rp1.030.400.000.

## Evidence

Plan `docs/plans/2026-12-30-po-item-change-supplier.md`, ledger row "browser".
