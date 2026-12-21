# Security review: fe track of S12f full history (T13, T14)

Date: 2026-12-21
Branch: feature/item-s12f-full-history-fe
Plan: docs/plans/2026-12-21-item-s12f-full-history.md (task T15)
Position: FE (self-review; the CODE review of another model family still runs)
Diff reviewed: 54860dd38..HEAD (`git diff 54860dd38..HEAD -- apps/web/src`: 14 production files, 20 test files)

Scope: apps/web/src/features/warehouse/stock-opname, apps/web/src/features/warehouse/transfer, apps/web/src/features/warehouse/next-step.labels.ts, apps/web/src/test/warehouse
Skill: frontend-security-review
Findings: none
Remediation: none needed
Re-review: `bun run check:security -- --base 3460ef1bc6c7cd45b8014a53590886bc796b77ca --head HEAD` printed `security-quality: PASS (58 changed files, 1 security scope(s))`, exit 0. No source changed after the review.
Re-review: head `273310e76` (CODE review r1 fixes: error code `STOCK_OPNAME_PIC_INVALID` in `plan-dialog/index.tsx` and `use.stock-opname.ts`, four negative AC59 tests, test renames). The production change is two string literals; no auth, storage, transport, or rendering code changed. No new finding. `bun run check:security -- --base 54860dd38 --head HEAD` result is below.
Status: PASS

## Entry points reviewed

Entry points reviewed: 3

| Change | Component → hook → service | Backend route | Keys |
|---|---|---|---|
| PIC option list in the plan dialog | `plan-dialog/index.tsx` → `useStockOpnamePicOptions` → `stockOpnameService.picOptions` | `GET /warehouse/stock-opname/pic-options` (be track renames it; verify after merge) | unchanged: opname write key, `beforeLoad` and `<Can>` untouched |
| Plan create and edit body | `plan-dialog` → `useActionCreateStockOpnamePlan`, `useActionUpdateStockOpnamePlan` → `create`, `update` | `POST /warehouse/stock-opname`, `PATCH /warehouse/stock-opname/:slug` | unchanged; body field `pic_account_id` (renamed). `idempotency_key` lifecycle untouched (FS12 outcome layer) |
| Next-step card | `next-step-card.tsx` → `next-step.labels.ts` | read-only, from the next-step wire field `role` | none: display only |

## Checked, no issue

- Authorization (FS01): no route, `<Can>`, or sidebar entry changed. No permission key added or removed. Verify after the `be` merge: the route `pic-options` keeps the key of the old `pj-options` route.
- Tokens and session (FS02): no storage, token, or cookie code touched.
- Transport (FA02, FS07): the one new path string goes through `apiFetch` in the service. No new `fetch`.
- Rendering (FS03): no `dangerouslySetInnerHTML`, no `eval`. The PIC name renders as a React text node.
- Client trust (FS09): `pic_account_id` is a choice from the server option list. The server validates it (`STOCK_OPNAME_PIC_INVALID`, handled on the plan dialog). The role label map is display only; the role is not sent to the API.
- Integrity (FS10, FS12): the plan create attempt keeps its key and payload on the outcome layer. Only field names changed.
- URLs (FS11): the option query key holds the warehouse slug and the search text, as before. No personal data added.
- Removal (T14): the LEGACY pill, the edit guard, and their tests are gone. The edit link still depends on `status === "DRAFT"`, scope, frozen state, and the `transferWrite` key. The backend stays the authority.
- Env and dependencies: no `import.meta.env`, no new package.

## Verification

- `bun run --cwd apps/web typecheck`: exit 0.
- `bun run --cwd apps/web test:logic src/test/warehouse`: 96 files, 1145 tests passed.
- `bun run --cwd apps/web test:ui src/test/warehouse`: 86 files, 1038 tests passed.
- `rg -n "LEGACY" apps/web/src/features/warehouse`: no output.
