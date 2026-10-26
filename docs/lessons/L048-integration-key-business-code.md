# L048 — Name records in an integration contract by business code, not slug

Date: 2026-10-26 · Area: backend · Source: user · Status: active
Keywords: slug, code, identifier, integration, contract, outlet, sku, user policy

## Symptom

The user's PR #171 review (findings F1–F6) refused `location.slug` and `stock_outlet_slugs`: the POS and ERP staff know an outlet by its code, never by its slug.

## Cause

The design copied the catalog advice "use slug as the stable key" (the slug is write-once, the code is editable) into a write contract, without asking which key the consumer and the users share.

## Rule

Name an integration record by its business code (outlet code, FG code); lock it while a client uses it.

## Guard

Module README → SOP decisions (H01, user policy) and BR20: the outlet code is the key and is locked while a client holds the outlet. Shared schemas `location.code` and `stock_outlet_codes`; tests reject `location.slug`.

## Evidence

PR #171 review (user, 2026-10-26); the fix commit that moves the contract to `integrationOutletCode`.
