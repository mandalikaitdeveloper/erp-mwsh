# Frontend routes — list loading mode details

Moved from `SKILL.md` to keep the skill short. The rules it applies are listed in the skill;
this file holds the details. Rules: FD04, FD05, FU04.

The API list endpoint is offset-based: `page` and `take` in the query, `PaginatedResponse`
(`items`, `total`, `page`, `take`, `query`) in the response. One endpoint serves all modes.
No ERP list screen uses mode 2 or 3 yet; build them from the parts below.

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
        getNextPageParam: (last) => (last.page * last.take < last.total ? last.page + 1 : undefined),
        maxPages: 20,
    }),
```

- The key nests under the feature root key, so `invalidateQueries({ queryKey: [X_KEY] })`
  covers it (FD05).
- Flatten the pages during render: `data?.pages.flatMap((p) => p.items) ?? []`. Never copy them
  into state (FT05).
- Load more pages only on a user action or a visible sentinel. The existing
  `useAllChannels` hook loads every page in an effect; that is for a small option list, not a
  list screen.
- Keep a visible "Muat lagi" button and an `aria-live="polite"` loaded count (`Menampilkan N
  dari total`) (FU04). This footer does not exist yet: new, add it to `src/components/ui/table/`
  through `frontend-ui`.
- `maxPages` caps memory and the refetch cost after an invalidation (every loaded page refetches).
  With an offset endpoint a dropped page can come back, but rows can shift when records are
  added or removed. At the cap, stop loading and ask the user to narrow the filter.
- `page` never goes into the URL in modes 2 and 3. A reload starts at page 1.

### Mode 3 — virtual rows

- `DataTable` has `virtualize` (default `true`). It renders only the rows in its scroll
  viewport with `@tanstack/react-virtual`. `renderSubComponent` turns it off.
- Pass all loaded rows to `DataTable`. Pass `total` and the pager props so the footer shows
  the counts, or hide the pager in the new "Muat lagi" footer variant.
- Load the next page from the "Muat lagi" button. Automatic loading when the last virtual row
  is near the end needs a change in `data.tsx` (`frontend-ui`); ask before you add it.
