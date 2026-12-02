# CODE review r1 — purchase-po-list-layout

Reviewer: codex:gpt-6-luna, effort medium, `codex exec -s read-only` (cli transport: this Orca agent-chat session has no `ORCA_TERMINAL_HANDLE`)
Reviewed commit: 51b43a9c9 (base 5ce609929), three slices run in parallel
Plan: docs/plans/2026-12-02-purchase-po-list-layout.md

| Slice | Files | Verdict |
|---|---|---|
| A | route, capability guard, legacy candidate routes, route tests | REVISE |
| B | tab mapping, wizard exit, their tests | REVISE |
| C | list page, header, candidate empty text, page test, module docs | APPROVED |

## Findings and dispositions

| Id | Severity | Finding | Disposition |
|---|---|---|---|
| A-F1 | medium | `/purchase/candidates/*` redirects cleared `status` but kept `scope`; `?scope=all` opened "Semua", not "Kebutuhan WO" (`purchaseOrderListTab` reads scope first). | Accepted. The three redirects also clear `scope`; `routes.server.test.ts` sends `scope: "all"` and asserts no status and no scope (failed 3/5 before, 5/5 after). Fixed in 36ed2a0f7. |
| B-F1 | low | The plan non-goals said "no change to the wizard", but T1 changes the wizard exit target. | Accepted. The non-goal now excludes only the wizard steps. Fixed in 36ed2a0f7. |

Verification after the fix: `bun run --cwd apps/web test:logic -- src/test/purchase/po/routes.server.test.ts src/test/purchase/po/routes.test.ts` → 25 passed; `bun run --cwd apps/web typecheck` → exit 0.

Candidate lessons: none — a missed sibling key in one redirect, caught by review; the tab mapping order is documented in `po-list-tabs.ts`.
