# Google Sheets Mirror — Implementations and Drift

Checked against the code on 2026-10-19. Four mirrors exist:

| Module | BE folder | FE folder | Queue | Kill switch |
|---|---|---|---|---|
| FG | `inventory/fg/sheet/` | `features/inventory/fg/sheet/` + `fg-sheet-{link-button,sync-drawer}.tsx` | `QUEUES.FG_SHEET_SYNC` | `FG_SHEET_SYNC_ENABLED` |
| RM | `inventory/rm/sheet/` | `features/inventory/rm/sheet/` + `rm-sheet-sync-drawer.tsx` | `QUEUES.RM_SHEET_SYNC` | `RM_SHEET_SYNC_ENABLED` |
| Suppliers | `suppliers/sheet/` | `features/suppliers/sheet/` + `supplier-sheet-sync-drawer.tsx` | `QUEUES.SUPPLIER_SHEET_SYNC` | `SUPPLIER_SHEET_SYNC_ENABLED` |
| Fragrance suppliers | `suppliers/fragrance/sheet/` | `features/suppliers/fragrance/sheet/` + `fragrance-sheet-sync-drawer.tsx` | `QUEUES.SUPPLIER_FRAGRANCE_SHEET_SYNC` | `SUPPLIER_FRAGRANCE_SHEET_SYNC_ENABLED` |

## Canonical

| Part | Path | Why |
|---|---|---|
| Structure, service, worker, tests | `apps/api/src/modules/application/inventory/fg/sheet/` and `apps/api/src/test/inventory/fg/sheet/` | Complete set; header check before every action; shared response schemas with a state `z.enum` |
| Enqueue error handling, failure writes | `apps/api/src/modules/application/suppliers/sheet/{sheet.queue.ts,sheet.service.ts}` | Enqueue catches and logs; the worker calls `recordFailure` / `resolveFailures` in the service |
| Frontend | `apps/web/src/features/inventory/fg/` (sheet hooks, link button, drawer) | Only mirror with a link button and component tests |

## Drift

| Where | Drift | Standard |
|---|---|---|
| FG, RM `sheet.queue.ts` | None now: `enqueue…SheetSync` catches and logs through `runBestEffort` (`src/lib/best-effort.ts`); R012 checks each `void` caller | Catch and log inside the enqueue function (G06) |
| FG, RM vs suppliers `enqueue…ResyncAll` | FG/RM remove only `completed`/`failed` jobs; suppliers treat `waiting`/`active`/`delayed` as running and remove any other state | Supplier logic: running = `waiting | active | delayed` |
| FG, RM vs suppliers per-record `jobId` | FG/RM: `${action}-${id}`; suppliers: `${action}-${slug}` | Both are deterministic (J03). New code uses the id; add the slug to the payload only when the id is an `Int` |
| FG, RM `sheet.worker.ts` | Worker imports `config/prisma` to write failures | Put failure writes in the service (A04); worker calls the service |
| Supplier `sheet.worker.ts` | `worker.on("failed", (job, err) => { void handleWorkerFailed(...) })` with no catch | Catch and log in the handler, as FG does |
| Supplier `sheet.utils.ts` `findSupplierRow` | Row lookup falls back SLUG → CODE → PHONE | Slug only for new mirrors; the fallback exists for legacy supplier sheets |
| Routes: suppliers, fragrance | Status GET uses the update key | Read key for the status GET (FG, RM) |
| Shared supplier sheet schema | Plain TS types and `state: z.string()` | Zod schemas + DTOs and a state `z.enum` (H01, G12), as FG |
| `<X>SheetSyncFailure.action` | `VarChar(16)` free text | Review only. A new model uses a Prisma enum (G12) |
| All `sheet.utils.ts` | No `'` prefix for formula-like text with `USER_ENTERED` | Escape user text (S18) |
| `src/lib/google-sheets.ts` | No request timeout; a class with one implementation | Add a timeout when you touch it (C04). The class stays: tests `spyOn` its prototype |
| FE `features/*/sheet/sheet.schema.ts` | Files that only re-export shared schemas | Import from `@erp/shared` directly (FD01) |
| FE `use.sheet.ts` | `queryKey` in the hook, `enabled` flag, `useEffect` to reset polling, hook names `use<X>SheetSync` / `use<X>ResyncAll` with `useMutation` | Query factory in `sheet.queries.ts` (FA06), `skipToken` (FD10), `useAction*` names (FD10) |
| FE services | No response parse with the shared schema | Parse the response (FD02) |
| FE drawers | `STATE_LABEL: Record<string, string>` | Typed with the shared enum (FU07) |
| FE RM | `VITE_GOOGLE_RM_SHEET_URL` exists in `.env.example`, but no RM link button reads it | Review only |

## Facts not verified

- The Google Sheets quota (60 requests per minute per user) comes from the old skill text and the
  Google documentation, not from a test in this repo.
- No test proves that `concurrency: 1` is enough when two API instances run two worker processes.
  Today one worker process runs (`src/worker.ts`). Two worker processes would break the
  serialization; ask before you scale the worker.
