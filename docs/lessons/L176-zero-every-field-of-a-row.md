# L176 — A read zeroed one field of a row type and left its derived fields

Date: 2026-11-17 · Area: backend · Source: review · Status: active
Keywords: zero, response, field, stored, row, others, safety, ratio, mapper

## Symptom

CODE branch review r1 found that an FG Others still read stored safety ratios in `monthly_data` and the top-level `add_ss_ratio`. The security fix L1 had already zeroed `safety_stock`, `safety_percentage`, and `safety_stock_summary`.

## Cause

Each fix zeroed the fields that its finding named. Nobody listed every response field that reads the same stored FG safety stock row.

## Rule

When a rule zeroes a stored value for a row type, zero every response field read from that row.

## Guard

`forecast.safety-addition.test.ts` → both "BR4: an FG Others reads no stored …" tests assert the ratio fields. No general check exists.

## Evidence

`docs/reviews/2026-11-17-forecast-method-scope-code-branch-r1.md` A/F1; fix commits `c8bf152e3`, `8b6da9542`.
