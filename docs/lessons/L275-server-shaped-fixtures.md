# L275 — Web fixtures must use the server key format

Date: 2026-11-24 · Area: frontend · Source: browser · Status: active
Keywords: fixture, contract, key, units, server-shaped, fake, shared-schema

## Symptom

In live QA of the WO signature workflow, the Kandidat WO "Status unit" region showed "FP Local Desember 2026 · DIAJUKAN · 3 dari 4 WO disetujui" with no approver button and no hint. The approver held the local candidate-approve key. Web tests, two CODE reviews, and the security review had passed.

## Cause

The server sent `units[].key` as the internal map key "RM_GROUP:FP_LOCAL:2026-12". The web read `key` as the group code ("FP_LOCAL") and as the Projection id. The shared schema typed `key` as a plain string, and `api.md` said only "unit kind and key". The web fixtures used `key: "FFO"`, a value the server never sends, so every web test passed.

## Rule

Build web test fixtures from real server values parsed by the shared schema; never invent a key format.

## Guard

`frontend-testing` → Boundaries line (L275). The shared schema now types the key per kind and rejects the internal form (`dfcd97646`). A web test renders the units region from a server-shaped response (`c9fedfdc2`). An API route test checks the key per kind.

## Evidence

Plan ledger rows "qa T41 live QA (part 1)" and "fix QA units key (high)" in `docs/plans/2026-11-23-wo-recommendation-signature.md`. API response before the fix: `"key":"RM_GROUP:FP_LOCAL:2026-12"`; after: `"key":"FP_LOCAL"`. Web code: `unit-stage.ts:44`, `candidates-units.tsx:89`.
