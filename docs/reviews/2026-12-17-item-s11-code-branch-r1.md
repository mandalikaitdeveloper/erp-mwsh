# CODE branch review — item s11 integration

Reviewer: codex:gpt-6-luna medium, cli `codex exec -s read-only`, detached worktree. PR base `staging` 85a78d43e.

## Round 1 (reviewed commit `0f8f6aae9`)

| Slice | Scope | Verdict |
|---|---|---|
| W1 | `docs/integration/README.md` stock sections and C6-F1 against the services | APPROVED |
| W2 | T20 records (module docs, item-stock note, slices-todo, PRD, modules index) | APPROVED |
| W3 | `docs/integration/openapi.v1.json` against the README and the shared schemas | REVISE |

| Finding | Severity | Disposition |
|---|---|---|
| W3-F1 outlet stock `qty` described as GOOD only, negative from documents (BR7) | medium | accepted; fixed `2e3a99d8d` (dispatch `ctx_612651cc1bb2`) |
| W3-F2 400 of POST /stock-documents lacks `STOCK_INSUFFICIENT` (BR12) | medium | accepted; fixed `2e3a99d8d` |

## Round 2 (delta `023eebcd1..2e3a99d8d`)

Verdict: APPROVED.

| Review | Last round | Reviewed commit | Later changes |
|---|---|---|---|
| CODE be-catalog | r1 (C6-F1 to T20) | `e0ff8ba91` | T20 docs |
| CODE be-stock | r2 APPROVED | `22ad7b105` | none |
| CODE fe | r2 APPROVED | `25ce7cea6` | none |
| CODE branch | r2 APPROVED | `2e3a99d8d` | QA report and records only |
