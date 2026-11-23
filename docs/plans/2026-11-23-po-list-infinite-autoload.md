# Plan: PO list infinite auto-load and paging state

Date: 2026-11-23 · Branch: `bugfix/po-list-infinite-autoload` (flow §2.0; renamed locally from
`mikaeladityan/Fix-bug-take-pagination-inconsisten-Purchase` at the Plan stop) · Tier: Bug · Job: bugfix
Modules: [purchase](../modules/purchase/README.md)

## Brief

- Goal: the PO list (`/purchase/po`) loads more rows only through a separate "Muat lagi" button below the
  table, drops its first rows after 250, and keeps stale `page` and `take` keys in the URL.
- Expected result: scrolling to the end of the table loads the next 25 rows. The counter and a fallback
  button sit in the last row inside the table. All loaded rows stay. The URL holds no `page` or `take`.
- Non-goals: the paged mode (rejected by the user on 2026-11-23), the stock opname item table (same
  footer pattern, `warehouse/stock-opname/components/detail/item-table.tsx:255`), the old production
  build (it predates 2026-11-19; a deploy fixes it), the Purchase form bugs (a second plan mini on this branch, user decision 2026-11-23).

## Design

- Capture: screenshot 2026-11-23 11.27 shows "Menampilkan 50 dari 71" and a "Muat lagi" button outside
  the table. Old bookmark `/purchase/po/import?page=1&take=100…` lands on `/purchase/po?page=1&take=100…`.
- Expected result source: the user, 2026-11-23: infinite auto-load, load control inside the table, no
  `maxPages` cap. This replaces "Muat lagi footer" in `docs/modules/purchase/simplify/ui.md:83,147` and
  `frontend-ui/references/data-table.md` (modes 2 and 3).
- Root cause 1: `po-infinite-lists.tsx:55-78,121-138` renders the load control outside `DataTable`, and
  nothing calls `fetchNextPage` on scroll. `DataTable` has no load-more slot (`components/ui/table/data.tsx:376-386`).
- Root cause 2: `po.queries.ts:55,71` set `maxPages: 10` without `getPreviousPageParam`; page 11 evicts page 1.
- Root cause 3: the category redirects spread `search` with `page`/`take` (`purchase/po/import/index.tsx:7`,
  same in `local`, `fragrance`), and `patchSearch` merges `current` (`components/index.tsx:103`), so they stay.
- Fix: an optional `loadMore` prop on `DataTable` renders the counter, the busy text, and a fallback
  "Muat lagi" button in the scroll container after the grid. An `IntersectionObserver` sentinel (root =
  the scroll container, `rootMargin` 200px) calls `onLoadMore` once per intersection while
  `hasNextPage && !isFetchingNextPage`. The mobile card list uses the same hook with the viewport as root.
- Related cost: `rows = data?.pages.flatMap(...)` is a new array each render (`po-infinite-lists.tsx:38,101`), and
  `usePinnedColumnLayout` depends on `data` (`use-column-pinning.ts:156`). Its layout effect runs on every render, and
  `measure` writes a property and reads `getComputedStyle` per cell (`:136-140`), one style recalc per cell. Fix:
  `useMemo` the rows; read every cell color first, then write.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| task | T1 | claude:sonnet-5.5 | `1dedb3fb2` → `89dfbf693` | RED: `test:ui -- data-table-load-more` 8 failed, 3 passed (no `loadMore` prop); `test:logic -- use-column-pinning` 1 failed ("expected 136 to be less than 0", a write before the last read). GREEN: `test:ui -- data-table-load-more` 11 passed; `test:logic -- use-column-pinning` 17 passed | 0 | `frontend-ui`; no lesson |
| task | T2 | claude:sonnet-5.5 | `89dfbf693` → `14b384366` | RED: `test:logic -- po.queries` 2 failed ("expected 10 to be undefined"); `test:ui -- po-list-page po-infinite-lists` 2 failed (no in-table "Muat lagi"; rows array changes per render). GREEN: `test:logic -- po.queries` 10 passed; `test:ui -- purchase/po` 601 passed | 0 | `frontend-api-client`; no lesson |
| task | T3 | claude:sonnet-5.5 | `14b384366` → `bfad3f45f` | RED: `test:logic -- purchase/po/routes.test` 7 failed (redirect keeps `page`/`take`); `test:ui -- po-list-page` 1 failed (navigate fallback keeps `page`). GREEN: routes.test 24 passed; po-list-page 48 passed | 0 | `frontend-route`; no lesson |
| task | T3b | claude:sonnet-5.5 | `f9d0b39dc` → `ede6976a6` | Fix A (coordinator QA: schema defaults put page and take in the URL). RED: `test:logic -- po-list-search` 2 failed ("expected { page: 1, take: 25, …(2) } to not have property \"page\""). GREEN: po-list-search 11 passed; `test:ui -- po-list-page` 47 passed; `test:logic -- purchase/po` 582 passed. `withoutPagingKeys` and the redirect and patch stripping of T3 removed (the destination `validateSearch` now drops both keys) | 0 | `frontend-route`; no lesson yet |
| task | T3c | claude:sonnet-5.5 | `ede6976a6` → test commit | Fix B (hidden table, widen, scroll): hypothesis 1 (observer lifecycle churn when the virtualizer switches to windowed rows) refuted by `data-table-load-more` guard test (12 passed, rows 100 → 23, one observer, same sentinel); hypothesis 2 not proven, no code change | 0 | see report |
| task | T3d | claude:sonnet-5.5 | `39a4c65c4` → `f5012b3b7` | Coordinator QA: a validated-away key stays in the URL (router keeps keys that `validateSearch` drops), so T3b alone failed for old bookmarks and direct loads. Mechanism: `search: { middlewares: [stripSearchParams(["page","take"])] }` on the list route (router-core 1.171.35 runs route middlewares in `buildLocation`, which serves redirects and the `Transitioner` canonical rewrite on load; checked in `router.js` and `Transitioner.js`). RED: `test:logic -- po-list-url` 3 failed (direct load keeps page 2 and take 500; both old routes keep page 1 and take 100). GREEN: po-list-url 4 passed; `test:ui -- po-list-page` 47 passed. Real browser: own `vite dev --port 3031` and headless Chrome via CDP, no session (login needed), so the final URL of the redirects could not be read; for the direct load the login `next` already held the canonical URL without page and take. Router-level test covers the redirects | 0 | `frontend-route`; no lesson |
| task | CR-A-F1 | claude:sonnet-5.5 | `b5a01506d` → `da060cad5` | CODE review r1 finding A-F1 (medium, accepted): no in-flight latch in `use-load-more-sentinel.ts`. RED: `test:ui -- data-table-load-more` 1 failed ("expected "vi.fn()" to be called 1 times, but got 3 times"). GREEN: 14 passed (includes: not-intersecting then intersecting calls again; the short-page refill test still passes). Fix: a per-observer `called` latch, reopened by a not-intersecting entry and by each new observer | 0 | `frontend-ui`; `docs/reviews/2026-11-23-po-list-infinite-autoload-code-branch-r1.md` |
| self-review FE | – | claude:sonnet-5.5 | `bfad3f45f` | `frontend-security-review` checklist on `git diff origin/main...HEAD -- apps/web/src` | PASS | `docs/reviews/2026-11-23-po-list-infinite-autoload-fe-security.md` |
| security | – | claude:sonnet-5.5 | `bfad3f45f` + evidence | `bun run check:security -- --base "$(git merge-base origin/main HEAD)" --head HEAD` | 0: `security-quality: PASS (28 changed files, 1 security scope(s))`; after the fix-up round (T3b, T3c): `security-quality: PASS (21 changed files, 1 security scope(s))` | `docs/reviews/2026-11-23-po-list-infinite-autoload-fe-security.md` |
| T1 | fe | FE | component | `apps/web/src/components/ui/table/data.tsx`, `apps/web/src/components/ui/table/use-load-more-sentinel.ts` (new), `apps/web/src/test/ui/data-table-load-more.test.tsx` (new), `.agents/skills/frontend-ui/references/data-table.md` | `frontend-ui` | `bun run --cwd apps/web test:ui -- data-table-load-more` fails first; pin `measure` reads all colors before any write (`use-column-pinning.ts`): no counter inside the table container, no `onLoadMore` call on sentinel intersection, no call while `isFetchingNextPage` | – |
| T2 | fe | FE | queries + component | `apps/web/src/features/purchase/po/po.queries.ts`, `apps/web/src/features/purchase/po/components/po-infinite-lists.tsx`, `po-list-table.tsx`, `po-item-view-table.tsx`, `apps/web/src/test/purchase/po/po.queries.test.ts`, `apps/web/src/test/purchase/po/components/po-list-page.test.tsx`, `docs/modules/purchase/simplify/ui.md` | `frontend-api-client` | `bun run --cwd apps/web test:logic -- po.queries` fails first (feed and linesFeed carry `maxPages`); page test: the load control renders inside the table, no separate footer, `rows` memoized | T1 |
| T3 | fe | FE | route | `apps/web/src/app/(application)/purchase/po/{import,local,fragrance}/index.tsx`, `apps/web/src/features/purchase/po/components/index.tsx`, `apps/web/src/features/purchase/po/use.po.ts` (drop the stray comment at :206), `apps/web/src/test/purchase/po/po-navigation.test.ts` or the page test | `frontend-route` | Test fails first: redirect search and `patchSearch` output keep `page`/`take`; then `frontend-verify`. Hand-off: code review | T2 |

## Execution Context

- Plan approved: user, 2026-11-23 (Plan stop, flow §5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline. When the Main executor is not this session, hand the plan mini to that
  executor's session; it runs inline there. A plan mini never goes to the `orchestrator`
- Main executor: claude:sonnet-5.5 (user, 2026-11-23)
- Code reviewer: codex:gpt-6-luna medium (user, 2026-11-23)
- Review cap: 5
- Finish: stop before push
- Team mode: solo
- Positions: SA=n/a; ARC=solo; BE=n/a; FE=solo; QA=solo

## Ledger

Format: `docs/ai-development-flow.md` §7. Each position adds a `self-review <code>` row before
its hand-off.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|

## Record

Bug only: the `bug-fix` report goes here at the end.

QA report: PENDING

Lessons: PENDING
