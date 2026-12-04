# Frontend routes — list loading mode details

Moved from `SKILL.md` to keep the skill short. The rules it applies are listed in the skill;
this file holds the details. Rules: FD04, FD05, FU04.

The API list endpoint is offset-based: `page` and `take` in the query, `PaginatedResponse`
(`items`, `total`, `page`, `take`, `query`) in the response. One endpoint serves all modes.
The purchase PO lists use mode 3 (`po-list-table.tsx`, `po-infinite-lists.tsx`).

### Mode 1 — page numbers

- `DataTable` (`@/components/ui/table/data`) takes `page`, `pageSize`, `total`,
  `onPageChange`, and `onPageSizeChange`. Its `DataTablePagination` footer renders the pager.
- `page` and `take` live in the URL. `setPage` and `setPageSize` come from the table state
  hook (`search-state.md`). A page size change resets `page: 1`.
- `take` has a maximum in the shared query schema (for example 500). The page-size options
  never pass it.

### Modes 2 and 3 — infinite lists

The infinite query options follow the real pattern in
`features/inventory/issuance/channel/channel.queries.ts`:

```ts
feed: (params: Omit<QueryXDTO, "page" | "take">) =>
    infiniteQueryOptions({
        queryKey: [X_KEY, "feed", params],
        initialPageParam: 1,
        queryFn: ({ pageParam }) => xService.list({ ...params, page: pageParam, take: 50 }),
        getNextPageParam: (last) => nextListPage(last),   // @erp/shared/lib/boundary (ADR 0013)
    }),
```

- The key nests under the feature root key, so `invalidateQueries({ queryKey: [X_KEY] })`
  covers it (FD05).
- Flatten the pages during render: `data?.pages.flatMap((p) => p.items) ?? []`. Never copy them
  into state (FT05).
- `DataTable` owns the footer and the loading: pass `loadMore` and `showPagination={false}`.
  It renders the `aria-live` count, the "Muat lagi" fallback button, and a sentinel that loads the
  next page (FU04). Details: `frontend-ui/references/data-table.md` → One core, three modes.
- Never load every page in an effect for a list screen. `useAllChannels` (issuance) does that only
  to load the small channel catalog for the rekap pivot columns.
- `maxPages` is optional. A cap drops the first pages from the list. With cached pages, a refetch reloads at most those pages. With an empty cache, it starts at the first page.
  Set it only for a list that keeps many pages in memory
  (stock opname items: 10). The PO lists set none. Record the choice in `ui.md`.
- `page` never goes into the URL in modes 2 and 3. A reload starts at page 1.

### Mode 3 — virtual rows

- `DataTable` has `virtualize` (default `true`). It renders only the rows in its scroll
  viewport with `@tanstack/react-virtual`. `renderSubComponent` turns it off.
- Pass all loaded rows to `DataTable` with the `loadMore` prop, as in mode 2.
