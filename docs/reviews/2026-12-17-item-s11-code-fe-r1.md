# CODE review — item s11 fe track

Reviewer: codex:gpt-6-luna medium, cli `codex exec -s read-only`.

## Round 1

Reviewed commits: T16 `e0257850e` (base `f5c1e86c6`), T17 and evidence `1159233dd` (base `82751af4f`, the be-catalog merge). 5 slices.

| Slice | Files | Verdict |
|---|---|---|
| F1 | `outlet-messages.ts`, adjust and condition panels | APPROVED |
| F2 | outlet-sales wizard, labels, their tests | APPROVED |
| F3 | outlet panel tests | APPROVED |
| F4 | integration docs component, content, samples | REVISE |
| F5 | integration docs tests, security evidence | APPROVED |

| Finding | Severity | Disposition |
|---|---|---|
| F4-F1 local row type with an index signature in the TypeScript sample (FT02) | high | rejected: the type is inside a string literal of sample code for external client developers (`integration-docs.samples.ts:38-58`, `code: \`…\``), who have no `@erp/shared`; FT02 governs app code |
| F4-F2 optional `slug` with `item.slug!` in `keyOf` | medium | accepted; fixed `25ce7cea6` (two row types, narrowing without assertion; test RED → GREEN) |

## Round 2 (delta of F4)

Reviewed commit: `25ce7cea6`. Verdict: APPROVED.
