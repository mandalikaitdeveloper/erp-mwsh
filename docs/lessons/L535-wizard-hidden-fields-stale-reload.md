# L535 — A form part with no editor must not return from a stale review

Date: 2026-12-14 · Area: frontend · Source: execution · Status: active
Keywords: wizard, stale, reload, diff, charges, terms, financials

## Symptom

The draft wizard lost its charges and terms step. Its stale-version review still compared every field, so charges that another buyer saved would show as the buyer's own old edit. "Pakai perubahan saya" would then restore the old charges and terms.

## Cause

The diff and the keep-mine copy came from the whole form state. A part that the form can no longer edit stayed in that state with its old value, so it looked like a typed edit.

## Rule

When a form stops editing a field, a stale-reload review keeps the saved value and never lists it as the buyer's edit.

## Guard

`useStaleDraftReload` option `savedFinancialsWin`, and the integration test "a stale reload keeps the charges, terms, and flags that another buyer saved" (AC16). It fails without the option (checked).

## Evidence

Plan `docs/plans/2026-12-14-purchase-po-draft-submit-form.md` BR10; test `apps/web/src/test/purchase/po/components/po-editor.wizard.integration.test.tsx`.
