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

## Round 3 (delta `b077b6d51..00a979823`, QA finding Q7)

Verdict: APPROVED. The web docs block "Aturan stok outlet" matches BR7 and the README.

## Round 4 (delta `00a979823..ddcacf05f`, QA finding Q8)

Verdict: APPROVED. The outlet picker hint names client documents and ERP item transfers (BR16, AC23).
