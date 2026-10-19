# Frontend routes — search state in the URL

Moved from `SKILL.md` to keep the skill short. The rules it applies are listed in the skill;
this file holds the code. Rules: FD04, FU06, FT05.

### Table state hook

`use<X>TableState` in `use.<feature>.ts` is the only place that reads and writes list search
params. The list component calls it; the route file only declares `validateSearch`. Real
source: `features/master/charge-category/use.charge-category.ts`.

```ts
const ROUTE_ID = "/(application)/master/charge-category/";   // route id: keeps the group
const ROUTE_PATH = "/master/charge-category/";               // URL path: no group

export function useChargeCategoryTableState() {
    const navigate = useNavigate({ from: ROUTE_PATH });
    const search = QueryChargeCategorySchema.parse(useSearch({ from: ROUTE_ID }));
    const patch = useCallback(
        (next: Partial<QueryChargeCategoryDTO>) =>
            navigate({ from: ROUTE_PATH, search: (prev: QueryChargeCategoryDTO) => ({ ...prev, ...next }) }),
        [navigate],
    );

    const [searchInput, setSearchInput] = useState(search.search ?? "");
    const debouncedSearch = useDebounce(searchInput, 500);
    useEffect(() => {
        patch({ search: debouncedSearch || undefined, page: 1 });   // URL commit: allowed effect (FT05)
    }, [debouncedSearch, patch]);

    const sortBy = search.sortBy ?? "name";
    const sortOrder = search.sortOrder ?? "asc";
    const onSort = useCallback((key: string) => {
        if (key !== "name" && key !== "created_at") return;        // only the shared sortBy enum
        patch({ sortBy: key, sortOrder: sortBy === key && sortOrder === "asc" ? "desc" : "asc", page: 1 });
    }, [sortBy, sortOrder, patch]);

    const queryParams = useMemo<QueryChargeCategoryDTO>(() => ({
        take: search.take ?? 25, page: search.page ?? 1, search: search.search ?? undefined,
        is_active: search.is_active, sortBy, sortOrder,
    }), [search, sortBy, sortOrder]);

    return {
        search: searchInput, setSearch: setSearchInput, sortBy, sortOrder, onSort, queryParams,
        activeOnly: search.is_active === true,
        setActiveOnly: (activeOnly: boolean) => patch({ is_active: activeOnly ? true : undefined, page: 1 }),
        setPage: (p: number) => patch({ page: p }),
        setPageSize: (t: number) => patch({ take: t, page: 1 }),
    };
}
```

- Narrow `search` with the shared schema (`QueryXSchema.parse(useSearch(...))`), not with a cast
  (FT03). The route's `validateSearch` already parsed it, so this call does not throw.
- `queryParams` is the input of `xQueries.list(...)`, so the cache key holds every filter (FA06).
- Each filter setter resets `page: 1`. `setPageSize` resets `page: 1` too.
- A reset button clears the input text and patches every filter to `undefined`.
- Trash mode is a filter like any other. Use the field that the shared query schema defines
  (`trash: true` in `features/suppliers/fragrance/use.fragrance.ts`); `toggleTrashMode` patches
  it and resets `page`.

### Debounced search input

Two helpers live in `@/shared/hooks`:

| Helper | Use |
|---|---|
| `useDebounce(value, delay = 500)` | Timer hook. Used by the table state hook above |
| `useDebouncedUrlInput(urlValue, onCommit)` | Keeps local text, commits after 500 ms, and follows URL changes from outside (back button, reset) without a second commit. Prefer it for new search inputs |

```ts
const { value, setValue } = useDebouncedUrlInput(search.search ?? "", (text) =>
    patch({ search: text || undefined, page: 1 }));
```

- The `useDebounce` + effect pattern above does not follow a back navigation into the input.
  `useDebouncedUrlInput` does.
- `useQueryParams()` (`get`, `set`, `batchSet` with `replace: true`) is route-agnostic. Use it
  only in shared components that cannot name a route id; feature screens use the typed
  `useSearch({ from })`.
- Search text goes to the API. Never put a name, phone number, or other personal data in other
  search params (FS11).
