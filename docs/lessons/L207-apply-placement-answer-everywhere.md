# L207 — Apply a placement answer everywhere

Date: 2026-11-21 · Area: docs · Source: user · Status: active
Keywords: placement, module, route, menu, permission, design, answer

## Symptom

A menu question got the answer "yang bisa transfer itu detail gudang". The design kept the module, the
routes, the menu, and the permission keys under `inventory`. The user corrected it with these words:
"kan saya sudah bilang taruh di warehouse".

## Cause

Wrong assumption: the answer covered the UI entry point only. The question asked about the menu, but
the answer named the owner of the feature. The agent did not ask which parts the answer covered.

## Rule

When a user answer names where a feature lives, apply it to the module, routes, menu, and permission keys.

## Guard

None yet. Follow-up: add the rule to `feature-design` step 2 after the start bundle. Until then the
Plan gate (flow §5) keeps `.agents/` closed.

## Evidence

Commit `cb5055cd8` on `feature/warehouse-transfer` moves the module docs to
`docs/modules/warehouse/transfer/`. Its README records the correction in Clarifications.
