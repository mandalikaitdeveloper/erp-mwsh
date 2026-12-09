# CODE review r1 — contract track (stock module refactor)

Stage: CODE · Round: 1 · Reviewed commit: `8592d633d` (contract SHA) · Range: `169ddaa8e..8592d633d`
Reviewer: codex:gpt-6-luna, effort medium · Transport: `cli` row (`codex exec -s read-only`), detached review worktree `/tmp/sop-audit/review`, three parallel slices; no file changed
Builder: claude:sonnet-5.5 (main executor) · Specs: `/tmp/sop-audit/specs/rev-c-{A,B,C}.txt`

| Slice | Scope | Diff lines | Verdict |
|---|---|---|---|
| A | T7 backend gates (`apps/api/src/test/arch/`) | 670 | REVISE (CA-F1, CA-F2) |
| B | T8 frontend gates (checkers and tests; baseline data read directly) | 858 | REVISE (CB-F1 … CB-F4) |
| C | T9, T10 removals, T11 contract move, FD10 text | 363 | APPROVED |

## Findings and dispositions

- **CA-F1 (medium, A06/BR34)** `apps/api/src/test/arch/prisma-client.ts:20`: `stripNonCode` removes whole template literals, so `new PrismaClient` inside `${…}` passes. **Accepted**; fix dispatch to the `be` owner after T13 (gate files belong to `be` after the contract SHA): keep `${…}` expressions, add a negative fixture.
- **CA-F2 (medium → low, S1/BR21)** `slices.arch.test.ts:13`: the scan reads only `*.ts`. No non-`.ts` file exists under `src/modules` today (`find apps/api/src/modules -type f -not -name '*.ts'` is empty). **Accepted** as low; fix dispatch to `be`: scan `ts,tsx,mts,cts,js` with a fixture.
- **CB-F1 (medium, FA02)** `fa02-api-call-in-service.ts:6`: the check reads only `apiFetch`/`apiFetchBlob`, not `fetch` or `axios`. **Rejected**: the FA02 row names `verify (6e)` as its enforcement, and `verify-greps.ts:107-112` (6e) matches `apiFetch`, `fetch(`, `axios`, and `hono/client` outside services in the same roots. The new conventions check is an earlier subset; no gap.
- **CB-F2 (medium, FA06)** `fa06-literal-query-key.ts:8`: an inline `queryKey` inside `useQueries({ queries: [...] })` passes. **Accepted**; fix dispatch to the `fe` owner after T25, with a fixture.
- **CB-F3 (medium, FD04)** `fd04-validate-search-parse.ts:12`: any `.parse()` in `validateSearch` is a violation, also `.parse(defaults)`. **Accepted**; fix dispatch to `fe`: flag only `.parse(<the validateSearch parameter>)`, with a fixture for another argument.
- **CB-F4 (low, FD10)** plan T8 row said "nine direct hooks"; the baseline holds 24. **Accepted**, fixed by the orchestrator in the plan rows T8 and T31 (dated note).

Candidate lessons: CA-F1 and CB-F3 are the L518 class (a gate reads every shape the code uses, without false positives); no new lesson.
