# L691 — List test hits of a removed key

Date: 2026-12-29 · Area: process · Source: execution · Status: active
Keywords: permission, key removal, PERMISSIONS, typecheck, web test, registry, T37

## Symptom

The key-removal task (T37) of the Estimasi Pembelian job listed the permission registry and its tests. The web typecheck then failed: web and API tests still named the removed `PERMISSIONS.*` members.

## Cause

The task row assumed the registry and its own tests were the only users of a key. Tests in `apps/*/src/test` also name the member and the key string. Nobody ran `rg` for them at plan time.

## Rule

Before a plan removes a permission key, grep its name in apps test folders and list each hit.

## Guard

Plan review: the task row lists each hit of the member name and the key string in `apps/*/src/test`, with its disposition (literal string kept, or case removed). Follow-up: add the same row to `.agents/skills/feature-plan/references/plan-checks.md` (next skill edit).

## Evidence

Plan `docs/plans/2026-12-29-ppic-purchase-estimate.md`, task T37; web typecheck failure after the key removal (2026-12-30 run).
