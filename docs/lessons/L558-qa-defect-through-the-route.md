# L558 — A service call skips the route validation

Date: 2026-12-14 · Area: backend · Source: execution · Status: active
Keywords: validate, route, service, schema, 400, defect, test

## Symptom

A QA gap test called `replaceDraft` directly with `manual_qty` 0.532 and the service accepted it. The worker reported a data-integrity defect (rounding into DECIMAL(18,2)).

## Cause

The request schema of the route (`PurchaseNonnegativeDecimalSchema`, at most 2 decimals) refuses the value with 400 before the service runs. A direct service call skips `validate()`, so the test proved nothing about the API.

## Rule

Before you report a missing validation, send the same body through the route; a direct service call skips validate().

## Guard

The test now goes through `app.request` on `PUT /api/app/purchase/po/:slug` and expects 400 at `items.0.manual_qty` (candidates.item-candidates.test.ts, Q1).

## Evidence

Commit `e27a14a98`; README AC10 corrected in `33c8f785d`; QA report Q1.
