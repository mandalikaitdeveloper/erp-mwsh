# CODE review r1 — fe track (stock module refactor)

Stage: CODE · Round: 1 · Reviewed commit: `c3de94ffc` · Range: `8592d633d..c3de94ffc` (branch `bugfix/sop-gate-gaps-fe`)
Reviewer: codex:gpt-6-luna, effort medium · Transport: `cli` row (`codex exec -s read-only`), detached review worktree, six parallel slices; no file changed
Builder: claude:sonnet-5.5 · Specs: `/tmp/sop-audit/specs/rev-fe-{F1a,F2,F3,F4,F5,F6}.txt`; diffs `/tmp/sop-audit/fe-rev/*.diff` with import-only hunks removed

Mechanical parts checked by the orchestrator instead of the reviewer:
- T25 test files (2252 diff lines): a script mapped every removed line through `item-stock` → `stock`; 339 of 339 added lines match (the 10 others are the same rename in escaped regexes and the tab URL).
- T30 (402 imports in 206 files): every changed line is an import or the FA05 baseline; apps/web tsc has 0 errors.

| Slice | Scope | Verdict | Findings |
|---|---|---|---|
| F1a | T25 production files | REVISE | FEF1a-F1 |
| F2 | FA06/FD04 check fix c812b62d3, T26 | REVISE | FEF2-F1 |
| F3 | T27 | REVISE | FEF3-F1, FEF3-F2 |
| F4 | T28 | REVISE | FEF4-F1, FEF4-F2 |
| F5 | T29 | REVISE | FEF5-1 |
| F6 | T30 baseline, T31, stale test fix, fe security evidence, guard test | REVISE | FEF6-F1 |

## Findings and dispositions

- **FEF1a-F1 (medium, BR20/AC12)** `routeTree.gen.ts` missing from the slice. **Rejected**: the file is in commit `2d6cbf4c6` (330+/332−) with 0 `/warehouse/item-stock` ids and 28 `/warehouse/stock` ids; the review diff left the generated file out on purpose.
- **FEF2-F1 (medium, FD04)** `fd04-validate-search-parse.ts:26` flags a property named like the parameter. **Accepted** → fix dispatch.
- **FEF3-F1 (medium, FA01/AC38)** `beforeLoad` tests check only `toBeTypeOf("function")`. **Accepted** → fix dispatch.
- **FEF3-F2 (medium, BR30/AC37)** Dashboard RM-only and both-key cases and the outlet page are not covered. **Accepted** → fix dispatch.
- **FEF4-F1 (medium, discovery §4)** `src/lib/query-roots.ts` holds feature root constants. **Accepted** → move each root to its owner `*.queries.ts`.
- **FEF4-F2 (medium, AC43)** the root test calls `invalidateQueries` itself. **Accepted** → test the write hooks.
- **FEF5-1 (medium, BR33/FD04)** `list-search.ts:33` can throw when a required key is missing from the URL. **Accepted** → never throw for URL input.
- **FEF6-F1 (medium, AB10)** the guard test regex reads past `beforeLoad`. **Accepted** → read only the `beforeLoad` value.

Candidate lessons: FEF3-F1 and FEF4-F2 are known test-quality checks (orchestrator rule: a typeof-only test is a finding); FEF4-F1 is the A08 boundary on the web side. No new lesson.
