# CODE review r1 — item s11 be-catalog track

Reviewer: codex:gpt-6-luna medium, cli `codex exec -s read-only`, 6 slices (diff chunks of at most 140 lines, L513).
Reviewed commit: `e0ff8ba91` (track `feature/item-s11-integration-be-catalog`, base `f5c1e86c6`).

| Slice | Files | Verdict |
|---|---|---|
| C1 | `lib/integration-catalog.ts`, its test | APPROVED |
| C2 | `catalog/fg/*`, `catalog/outlet/outlet.service.ts` | APPROVED |
| C3 | `catalog.routes.test.ts` | APPROVED |
| C4 | `catalog-fg-page.routes.test.ts`, `catalog.baseline.test.ts`, catalog shapes | APPROVED |
| C5 | `lib/integration-openapi.ts`, `openapi.test.ts`, smoke script | APPROVED |
| C6 | `docs/integration/README.md`, security evidence | REVISE |

| Finding | Severity | Disposition |
|---|---|---|
| C6-F1 README retry rule after 400 contradicts the Rollout "retry later" for `STOCK_INSUFFICIENT`; code missing from the Error table | medium | accepted; fixed in T20 (ARC records), which also updates the stock sections of `docs/integration/README.md` (be-stock does not own that file). The CODE branch review checks it |

Orchestrator check of the baseline test change: `catalog.baseline.test.ts` keeps `null|X` in the saved shapes and maps only the live observation of `size`, `category`, `unit` to `X` (an FG item cannot hold null there). Not a weakened test.
