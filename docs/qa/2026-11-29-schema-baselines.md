# QA: clear the R005 and inline-enum baselines

Date: 2026-11-29 · Branch: `refactor/schema-baselines` · Plan: [2026-11-29-schema-baselines](../plans/2026-11-29-schema-baselines.md)
Modules: none (contract hygiene across `packages/shared`; no endpoint, screen, or data change)
Head commit: `96568a412` (code at `0664d7dc4`; later commits add review and QA records only) · Team mode: team · QA holder: Mikael
Result: PASS · Sign-off: Mikael (QA position, this session under the autonomous run approved 2026-11-29)

## Environment

- API and web: not started. The change is wire-neutral; the black box runs the gates and the API
  route suites that exercise the changed schemas through `app.request()`.
- Database: `flamboyan_test` (test database), test Redis on port 6380. Never the production database.
- Tools: `bun test`, `bun run --cwd apps/api test`, `check-parity`, `check:conventions`, `check:security`.

## Black box

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB1 | AC1 | main | `bun run --cwd packages/shared gate` | exit 0 with an empty R005 baseline | `0 error, 0 warn`; 2198 pass, 0 fail | PASS | `/tmp/milestone-46/verify-550.log`; ledger T3 |
| BB2 | AC2 | negative | plant `export const PlantSchema = ResponseSignOffSchema.omit({ stage: true })` + DTO, run the shared conventions | exit 1, R005 names the plant | exit 1, R005 at `sign-off.schema.ts:196`; reverted, exit 0 after | PASS | worker report `ctx_f74777aa90ed`; ledger T3 |
| BB3 | AC3 | main | `bun run --cwd apps/api build`; turbo typecheck `@erp/api` + `@erp/web` | exit 0, no `apps/` edit | 3 tasks successful; `git diff f77ac85ba..HEAD -- apps` is empty | PASS | ledger T3 |
| BB4 | AC4 | main | `bun scripts/check-parity.ts --strict` | exit 0; baseline = frozen entry only | `enum-parity: 0 error`, `enum-inline: 0 error`, `module-parity: 0 error` | PASS | verify log |
| BB5 | AC4 | negative | remove the `me.schema.ts` STATUS row from `INLINE_ENUM_BASELINE` before its fix | parity exit 1 | exit 1; row restored | PASS | ledger T2 |
| BB6 | AC5 | negative | plant `z.enum(["DRAFT", "APPROVED"])` in `prodev/recommendation.schema.ts` | parity exit 1 | exit 1 at `recommendation.schema.ts:63`; reverted, exit 0 | PASS | ledger T2 |
| BB7 | AC6 | boundary | read `scripts/parity/allowlist.ts:23-27` | one frozen entry, reason says permanent | one entry, "Permanent exception: a frozen compat copy …" | PASS | `scripts/parity/allowlist.ts:27` |
| BB8 | AC7 | main | `bun run --cwd apps/api test` (parallel workers, real Postgres and Redis) | all pass | 8899 pass, 0 fail, 584 files | PASS | verify log |
| BB9 | AC7 | main | `bun run --cwd apps/api gate` (conventions, arch, typecheck) | exit 0 | `0 error, 0 warn`; 76 arch tests pass | PASS | verify log |

No permission case: no route, role, or permission changed.

## White box

| ID | BR / AC | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB1 | BR1 | `packages/shared/scripts/conventions/r005-baseline.ts:12` | empty baseline; a hit has no entry to hide behind | `r005-schema-dto.test.ts` → "R005 baseline is empty and every entry would need a reason"; "R005 flags a baseline entry that no longer matches a hit (stale entry)" | PASS | |
| WB2 | BR1 | `packages/shared/src/forecast/sign-off/sign-off.schema.ts:188` | inline `.omit()` at the only consumer; export removed | `sign-off.schema.test.ts` → "approvers response: sign_off strips all six omitted keys and keeps the four maker fields (BR20)" | PASS | wire pinned before and after |
| WB3 | BR2 | `packages/shared/src/outlet/outlet.schema.ts:46` | explicit field list = old `Partial<Omit<RequestOutletDTO, "primary_warehouse_slug">>` | API and web typecheck (BB3); `outlet.schema.test.ts` → "UpdateOutletSchema (AC31)" | PASS | |
| WB4 | BR2 | `packages/shared/src/warehouse/warehouse.schema.ts:94` | explicit field list = old `Partial<RequestWarehouseDTO> & {supplies_to_warehouse_slugs?}` | API and web typecheck (BB3); `warehouse.supply.schema.test.ts` → "UpdateWarehouseSchema" | PASS | |
| WB5 | BR3 | `packages/shared/src/enums.ts:151-153` | new arrays equal the Prisma enums in value and order | `check-parity --strict` (`enum-parity` compares each array with Prisma) | PASS | |
| WB6 | BR3 | the 10 schema files of the plan inventory | each literal → shared array; options kept (`me.schema.ts` message, GENDER default `UNISEX`, SupplierSource `.optional().default("LOCAL")`) | `enum-parity.test.ts` → "checkInlineEnumCopies fails on a stale baseline entry…"; `bun test packages/shared/src` 2198 pass | PASS | CODE review slices A–C |
| WB7 | BR4 | `scripts/parity/allowlist.ts:27` | the frozen copy keeps its literal | `enum-parity.test.ts:191` (baseline non-empty, every entry has a reason) | PASS | |
| WB8 | BR5 | whole diff | no `apps/` change; same values and options | BB3, BB8, BB9 | PASS | |

## Security review

| Track | Evidence file | High/medium open | Result |
|---|---|---|---|
| contract | none required: `check:security` → `security-quality: PASS (25 changed files, 0 security scope(s))`; no file under `apps/api/src` or `apps/web/src` changed | 0 | PASS |

Self-review ARC (security checklist): no route, auth, query, upload, job, or data path changed (plan ledger).

CODE review (another model family): `codex:gpt-6-luna` medium, round 1, verdict APPROVED in all 5
slices, record `docs/reviews/2026-11-29-schema-baselines-code-branch-r1.md`.

## Findings

None.

## Sign-off

- [x] Every BB and WB row is PASS.
- [x] No high or medium finding is open.
- [x] No password, token, cookie, or reset link appears in the evidence.

QA sign-off: Mikael (QA position), 2026-11-29.
