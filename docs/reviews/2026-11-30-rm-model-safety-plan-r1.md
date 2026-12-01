# PLAN review r1 — rm-model-safety

- Reviewed commit: `7fe4afce0` (the whole plan and the module docs)
- Reviewer: Codex CLI 0.172.0 through Orca 1.4.283 `worker-start` (dispatch `ctx_166a911056c6`), model `gpt-6.2-sol`, effort `high`
- Review worktree: `mackerel-review`, detached at `7fe4afce0`; `git status --short` empty before and after in both worktrees
- Author: Claude Code, `claude-opus-5-5`
- Verdict: REVISE (13 medium, 2 low)

## Dispositions

Every finding was checked against the code. All 15 are accepted. P10 and P11 needed a user decision
(README Clarifications Q15 and Q16).

| ID | Sev | Finding (short) | Evidence checked | Disposition and fix |
|---|---|---|---|---|
| P1 | medium | `Math.round` on a float S misses the half-up boundary: 125 × (0.04 + 0.36) ÷ 100 = 0.49999… → 0 | float behavior; BR4 says half up | Accepted. README SOP D07: S is `Prisma.Decimal`, the safety line uses `ROUND_HALF_UP`. AC17 b adds the boundary case; T6 tests it |
| P2 | medium | T6 changes a shared projection while caller tests come later; known old expectations stay | `schema.prisma:542`, `:551` defaults; the four tests named | Accepted. T6 captures RED for the projection cases, the golden runner, and the four old expectations (N1) before the code change; T7–T9 run the L009 mutation check (N6) |
| P3 | medium | AC3, AC4, AC6, AC8, AC9 d, AC17 have no RM-layer task; the net forecast hides the unrounded M1 read | `recipe-bom.shared.ts:148-157` | Accepted. T6 maps the projection layer and reads the M1 read through `pairedGrossFgIds` (N2); T7 maps each RM wire clause, both inputs of AC4 and AC8 |
| P4 | medium | RM CSV and print, the legacy export, and Recipe CSV and print have no test | api.md rows | Accepted. T9 covers each with the AC1 fixture |
| P5 | medium | AC5 status, AC12 dialog, and keyboard focus have no render test | `materials-detail.test.tsx:29-50` | Accepted. T12 adds the AC5 and AC12 render cases and keyboard focus for T1, T2, T3, T5; N4 rewritten |
| P6 | medium | The anchor helper is local to `rm-planning.anchor.test.ts`; AC19 b defaults to the TESTER group | `rm-planning.anchor.test.ts:57-58`, `:81-108`, `:111-113`; `rm-planning.scope.shared.ts:331-335` | Accepted. T8 owns AC9 c (both reads), AC15, AC19 b in that file; AC19 b lists without the TESTER filter, narrowed by code (N5) |
| P7 | medium | T4 and T5 name every Model FG, Others included; T5 skips the FG rounding before BOM | `recipe-bom.shared.ts:168-171` | Accepted. T4 and T5 say "FG Model selain Others"; T5 says the rounded safety FG goes × BOM; AC13 matches |
| P8 | medium | The table cell keeps `whitespace-nowrap`; the recipe column test renders another column set | `data-table-grid.tsx:73-82`; `recipe/components/columns.test.tsx:4-16` | Accepted. ui.md T4: `whitespace-normal` on the caption; T12 renders `recipeBomColumns` and checks a narrow viewport |
| P9 | medium | AB1 tests are not named; AC18 b for materials lacks a route test | `forecast.routes.test.ts:876-935`; `forecast.schema.test.ts:232-241`; `materials.routes.test.ts` | Accepted. N7 names the AB1 tests and T9 reruns them; T9 checks AC18 b through `app.request` on both reads |
| P10 | medium | The regular RM read stays unguarded for the new safety line | `rm-forecast.read.shared.ts:676-679`, `:849-852` | Accepted, user decision Q15: add the guard. BR11, AC18 b, AB5, api.md, data.md, flow.md step 6; T7 builds it test-first |
| P11 | medium | No golden fixture for a calculation that changes the purchase recommendation | `docs/conventions/testing-policy.md:76-83`; rule T13 | Accepted, user decision Q16: approved. README SOP T13; T6 writes `apps/api/src/test/golden/rm-model-safety.json` and its runner; `bun run check:golden` |
| P12 | medium | Two ledger writers; `docs/reviews/` too wide; §6.3 claim misses two files | flow §7 | Accepted. Ownership: the orchestrator is the only ledger writer; review files by name per track; the comment file and `docs/prd/README.md` are named §6.3 files with one owner each |
| P13 | medium | Records miss fg-safety-stock `flow.md` and the outdated Postman descriptions | fg-safety-stock `flow.md:15`; Postman `:7934` | Accepted. T15 updates both and runs `postman:validate` |
| P14 | low | ARC done-when ignores Q14; T19 asks the user signature before `branch-finish` | flow §5 | Accepted. ARC done-when names Q14; T20 hands a QA report with the user signature `PENDING` to the end stop |
| P15 | low | No proof of one batch query for 1 and many FG | `testing-policy.md:15`; T09 | Accepted. T6 records a manual T09 check (N3) |

## Reviewer reply

The reviewer's full reply (Indonesian, verbatim) is kept in the Orca transcript of dispatch
`ctx_166a911056c6`; the table above quotes each finding's claim and evidence.

Summary (verbatim): [Certain] Commit 7fe4afce0 benar dan perubahan r7 pada T1–T3 memperjelas cakupan serta pembulatan. Rencana masih memiliki celah verifikasi, urutan tes, dan perhitungan yang dapat menghasilkan kuantitas salah. Perbaiki temuan medium sebelum start bundle.

Coverage (reviewer): AGENTS.md, CLAUDE.md, flow §5–§7, feature-plan, testing policy, T1–T19,
ownership, ledger, the five module docs, BR1–BR10, AC1–AC19, AB1–AB5, the r7 delta; projection,
callers, Work Order, permissions, exports, Prisma, fixtures, Bun scripts, Vitest globs. Every named
test file matches its selector; app test tasks name the typecheck; no extra pipe in task cells.

## Candidate lessons

- A plan that changes a shared read function must schedule RED for its existing caller tests in the
  same task as the change, not in later tasks (P2).
- A float product feeding a half-up rounding needs a boundary example in Decimal (P1).
