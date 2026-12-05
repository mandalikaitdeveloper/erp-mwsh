# L394 — Fix the tint, not the note

Date: 2026-12-05 · Area: frontend · Source: security · Status: active
Keywords: contrast, tint, highlight, muted-foreground, wcag, DS-C09

## Symptom

FE security review: "The metadata retains `text-muted-foreground` on the strong top-six tint ... The design records 4.48:1, below 4.5:1" (`forecast-product-label.tsx:25`).

## Cause

`ui.md` computed the failing ratio for the 24 % tint and only told the text to use other tokens. Forty existing `text-muted-foreground` uses in the forecast cells kept the muted color.

## Rule

When a design tint gives text below 4.5:1, change the tint value before the plan; a doc note guards nothing.

## Guard

`ui.md` → Contrast now fixes the tint (20 %, 4.65:1; light 6 %, 5.32:1). none yet for an automatic contrast check.

## Evidence

`docs/reviews/2026-12-05-forecast-group-top6-fe-security.md`; fix `90ad0a29c`; `98f396add`.
