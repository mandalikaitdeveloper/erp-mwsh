# L207 — Apply a placement answer everywhere

Date: 2026-11-21 · Area: docs · Source: user · Status: active
Keywords: placement, module, route, menu, permission, design, answer

## Symptom

The user answered a menu question with "yang bisa transfer itu detail gudang, lalu di detail gudang ada
button untuk transaction-nya". The design kept the module, the routes, the menu, and the permission
keys under `inventory`. The user corrected it: "kenapa inventory, kan saya sudah bilang taruh di warehouse?"

## Cause

Wrong assumption: the answer covered the UI entry point only. The question asked about the menu, but
the answer named the owner of the feature. The agent did not ask which parts the answer covered.

## Rule

When a user answer names where a feature lives, apply it to the module, routes, menu, and permission keys.

## Guard

None yet. Follow-up after the start bundle (flow §5 → Plan gate keeps `.agents/` closed until then):
add the rule to `feature-design` step 2.

## Evidence

The commit that moves `docs/modules/inventory/transfer/` to `docs/modules/warehouse/transfer/` on
`feature/warehouse-transfer`; `docs/modules/warehouse/transfer/README.md` → Clarifications, Correction.
