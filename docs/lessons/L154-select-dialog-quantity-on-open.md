# L154 — Select prefilled dialog quantities

Date: 2026-11-13 · Area: frontend · Source: user · Status: active
Keywords: dialog, quantity, autofocus, selection, leading-zero, keyboard, enter, fiori

## Symptom

The Work Order dialog opened with `0` already entered. The user expected typing to replace the value immediately.

## Cause

The dialog moved focus to the quantity field. The prefilled value remained unselected.

## Rule

Focus and select the prefilled quantity when a dialog opens for fast entry in one editable numeric field.

## Guard

See [Single-field quantity dialogs](../../.agents/skills/frontend-design/references/object-and-form.md#single-field-quantity-dialogs).
The Work Order dialog test checks selection of the prefilled zero.

## Evidence

See [Forecast RM Recommendation browser verification](../testing/forecast-rm-recommendation-fe-uit.md#work-order-quantity-entry-2026-11-13).
