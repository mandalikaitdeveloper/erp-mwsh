# CODE review r1 — item stock FG reject, whole branch (S7b)

- Stage: CODE (Full tier), whole branch after the merge of the be and fe tracks, round 1.
- Reviewed commit: `8a3bf7e78` (branch `feature/item-stock-fg-reject`, base `fab9ca600`).
- Builders: Claude Code (claude:haiku, position BE), Codex CLI (codex:gpt-6.1-terra, position FE).
- Reviewer: AGY (agy:gemini-4-neon-high), three parallel slices in the detached review worktree. The reviewer wrote no file.

| Slice | Scope | Dispatch | Verdict |
|---|---|---|---|
| WA | Contract, migration, ledger, and backend services against the docs | `ctx_03aeaa4b97f1` | REVISE (1 high) |
| WB | Backend routes and services against the shared schemas and the web service, hooks, and guards | `ctx_d9d2d329f2b1` | REVISE (1 high, 1 low) |
| WC | Reject screens, stock screen integration, and `use-command-outcome.ts` with all callers | `ctx_6ec35d3fd4fb` | REVISE (3 medium, 1 low) |

## Findings and dispositions

The orchestrator read the cited lines of every finding before the dispositions. Every finding is accepted; the lows are fixed on this branch too.

| ID | Severity | Path | Finding (short) | Disposition |
|---|---|---|---|---|
| WA-F1 | high | `reject/reject.service.ts:333-340`, `reject.controller.ts:36-41` | `GET /fg/reject/:slug` sends the bare document; the contract (`ResponseItemStockRejectSchema`, api.md:170) and the web expect `{ document }`, so every Dokumen reject page fails to parse. The route test at `reject.routes.test.ts:172` parsed the document schema, not the response schema | accepted |
| WB-F1 | high | same as WA-F1 | Duplicate of WA-F1 | accepted (fixed with WA-F1) |
| WB-F2 | low | `reject/reject.service.ts:115,198,306` | The replay reads `findRejectReplay(prisma, …)` run outside the read-only RepeatableRead snapshot (L389); `readRejectDocument` uses two queries, so a reversal that commits between them can give a mixed document | accepted |
| WC-F1 | medium | `reject/components/reject-detail-screen.tsx:44` | A failed refetch keeps `data` and sets `isError`; the page then swaps to the load-error fallback and unmounts the dialog, the uncertain notice, and `checkError` | accepted |
| WC-F2 | medium | `reject/components/reverse-reject-dialog.tsx:70` | The uncertain notice text is fixed; it does not follow `outcome.error` (session change, resend refusal outside the post-replay codes), and a non-API first-send failure shows no Alert | accepted |
| WC-F3 | medium | `stock/components/stock-list-screen.tsx:40` | The screen-level reject outcome is never discarded: after a session change the status stays `uncertain` with no slot, which locks the Reject panel of every row; a non-API failure of one row shows on the next row | accepted |
| WC-F4 | low | `reject/components/reject-panel.tsx:55-59`, `reverse-reject-dialog.tsx:33-37` | The 429 toast effect runs again on remount while the slot keeps the 429 error, so a reopened panel or dialog shows a toast before any send | accepted |

## Root cause of WA-F1

Each track tested against its own assumption: the be route test parsed the document schema, and the fe service test mocked `{ document }`. No test parsed a real response with the shared response schema that the web uses. The lesson is recorded with the branch lessons.

## Fix plan

Two parallel batches, test first, each in its track worktree fast-forwarded to `8a3bf7e78`:

1. be (claude:haiku): WA-F1 and WB-F2.
2. fe (codex:gpt-6.1-terra): WC-F1 to WC-F4. The shared S7a helper `adjustOutcomeDescription` is used as is, not changed.

Round 2 reviews the delta `8a3bf7e78..<merge head>`.
