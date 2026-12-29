# L687 — Typecheck the web on a contract removal

Date: 2026-12-29 · Area: process · Source: verify · Status: active
Keywords: contract, removal, typecheck, web, turbo, 5335974072, 076e296b80

## Symptom

Commit `5335974072` removed `expected_exchange_rate_history_id` from a shared DTO. Two web tests broke. Commit
`076e296b80` fixed them.

## Cause

The Verification of the removal task ran only the API typecheck. The assumption was that only the API used the field.
The web tests and fixtures still named it.

## Rule

Run the web typecheck with the API typecheck when a task removes a field from a shared DTO.

## Guard

The Verification of a removal task runs `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web`. Skill row
(follow-up): `feature-plan` Verification column for contract removals.

## Evidence

`5335974072` (removal), `076e296b80` (web test fix), plan T79.
