# L710 — Hidden inputs make a fixed dialog scroll

Date: 2027-01-01 · Area: frontend · Source: execution · Status: active
Keywords: dialog, scroll, relative, overflow-hidden, radix, checkbox, radio, hidden-input, browser

## Symptom

The dialog "Ubah Supplier" had 162 to 264 px of extra scroll height outside its body. All tests were green.

## Cause

Radix checkboxes and radios render a hidden `position: absolute` input. The scrolling body had no `relative`, so the dialog became the containing block and grew. `DialogContent` then shows its scroll arrow, and a focus can shift the header.

## Rule

Put relative on the scrolling body of a Dialog with a fixed header; check that the dialog itself does not scroll.

## Guard

None in code: jsdom has no layout. In the browser check, `scrollHeight - clientHeight` of `[data-slot=dialog-content]` must be 0.

## Evidence

Plan `docs/plans/2027-01-01-po-draft-action-dialog.md`, ledger row "browser".
