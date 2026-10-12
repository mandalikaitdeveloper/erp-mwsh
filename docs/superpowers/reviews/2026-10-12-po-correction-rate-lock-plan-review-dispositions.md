# PO Correction + Rate Lock — Plan Review Dispositions

- Spec: `docs/superpowers/specs/2026-10-12-po-correction-rate-lock-design.md`
- Plan: `docs/superpowers/plans/2026-10-12-po-correction-rate-lock.md`
- Reviews are static and read-only (no test, gate, migration, browser or CI runs).

## Round 1 — REVISE @ `6bc26a07`, addressed in `11d6322c`

| ID | Sev | Disposition |
|---|---|---|
| F1 | high | Accepted. Item snapshot columns stay nullable (no `NOT NULL`), so the deployed API keeps writing during `migrate deploy`; readers fall back to the line formula. Spec §5.4/§5.7/§7 updated. |
| F2 | medium | Accepted. Expand → migrate → contract: Task 2 is additive, Task 15 tightens contract + all fixtures in one commit; list assertions move in Task 8, non-IDR approve calls in Task 7. |
| F3 | medium | Accepted as a **spec** fix. Brainstorming agreed per-currency validity; spec §5.4 corrected, plan predicate unchanged, tests added (USD with null JPY; none → 400). |
| F4 | medium | Accepted. Helpers work on a form slice merged over the saved PO; providers in both subform drawers; `Terapkan` limited to owned scopes. |
| F5 | medium | Accepted. Backfill test runs the migration's marked block in an isolated, rolled-back schema with non-IDR rounding and IDR cases. |
| F6 | medium | Accepted. `po-correction-outcomes.tsx` rendered in the correction dialog, approve dialog and detail. |
| F7 | medium | Accepted. Prisma CLI runs through `apps/api/scripts/prisma-test-target.sh` with explicit `DATABASE_URL`/`SHADOW_DATABASE_URL`. |

## Round 2 — REVISE @ `11d6322c`, addressed in the commit that adds this file

| ID | Sev | Disposition |
|---|---|---|
| F2 (open) | medium | Accepted. Task 2 now ships two compatibility adapters in the same commit: API narrows rows with `isAnchoredCorrectionInput` before any write (anchored → 400 until Task 5); old web dialog switches to the temporary `RequestPurchaseOrderLegacyCorrectionSchema`. Task 5 replaces the API adapter, Task 11 the dialog import, Task 15 deletes the temporary export. |
| F7 (partial) | medium | Accepted. Guard validates protocol, `127.0.0.1`/`localhost`, port `5432`, database `flamboyan_test`, and a distinct `flamboyan_shadow` before the first `psql`; refusal cases scripted in Task 1. Extra defect found while testing: on macOS bash 3.2 the replacement `\/flamboyan_shadow` kept a literal backslash, so a valid target was refused; replacement fixed and verified on `/bin/bash` 3.2 with accepted and refused sample URLs. Shebang moved to the first line. |
| F8 | medium | Accepted. Tighten uses `.max(100).optional()`; tests keep reason-only valid, accept 100 and reject 101 distinct corrections. |

## Round 3 — APPROVED @ `ef2b7218`

| ID | Sev | Disposition |
|---|---|---|
| F9 | low | Accepted. Refusal harness captures output and exit code and asserts exit 1, a `refusing:` line, and no `prisma target` line; a missing or crashing script now fails the check. |
