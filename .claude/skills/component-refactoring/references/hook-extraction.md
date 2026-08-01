# Hook Extraction Patterns

This document provides detailed guidance on extracting custom hooks from complex components in the ERP project.

## When to Extract Hooks

Extract a custom hook when you identify:

1. **Coupled state groups** - Multiple `useState` hooks that are logically dependent (e.g., search, pagination, and filters).
1. **Business logic** - Complex data transformations, projections, or calculations (e.g., calculating forecast periods).
1. **Reusable patterns** - Logic shared across modules (e.g., handling local storage or mobile detection).
1. **API Orchestration** - Complex TanStack Query configurations involving multiple dependent queries.

---

## Extraction Process: Example Case Study

### Step 1: Identify Coupled State

In the `Forecast` component, the table state (search, type filter, size filter, horizon, and pagination) is highly coupled.

```typescript
// ❌ Problem: Too much state in the main component
const [search, setSearch] = useState("");
const [typeId, setTypeId] = useState<number>();
const [sizeId, setSizeId] = useState<number>();
const [horizon, setHorizon] = useState(3);
const [page, setPage] = useState(1);
```

### Step 2: Create the Custom Hook

Extract this logic to `use.[module].ts` in the feature's directory.

```typescript
// src/features/forecast/use.forecast.ts

export const useForecastTableState = (is_others?: boolean) => {
  const [search, setSearch] = useState("");
  const [type_id, setType] = useState<number>();
  const [size_id, setSize] = useState<number>();
  const [horizon, setHorizon] = useState(3);
  const [page, setPage] = useState(1);
  const [take, setPageSize] = useState(10);

  const resetFilters = () => {
    setSearch("");
    setType(undefined);
    setSize(undefined);
  };

  const queryParams = useMemo(
    () => ({
      search,
      type_id,
      size_id,
      horizon,
      page,
      take,
      is_others,
    }),
    [search, type_id, size_id, horizon, page, take, is_others],
  );

  return {
    search,
    setSearch,
    type_id,
    setType,
    size_id,
    setSize,
    horizon,
    setHorizon,
    page,
    setPage,
    take,
    setPageSize,
    resetFilters,
    queryParams,
  };
};
```

### Step 3: Use the Hook in the Component

```typescript
// src/features/forecast/components/index.tsx
const ForecastPage = () => {
  const table = useForecastTableState(is_others)

  // Component is now clean of table state orchestration
  return <ForecastHeader table={table} />
}
```

---

## Naming Conventions (ERP Standard)

### Hook Names

- Use the `use` prefix.
- Feature-specific hooks: `useForecast`, `useInventory`.
- Logic-specific hooks: `useForecastTableState`, `useStockCardFilters`.

### File Names

- Custom hooks: `use.[module].ts` (for data/logic hooks; lives in `src/features/[module]/`).
- Generic hooks: `use-local-storage.ts` (kebab-case).

### Return & Param Types

- Suffix with `Return`: `UseForecastTableReturn`.
- Suffix with `Params`: `UseForecastParams`.

---

## Common Hook Patterns

### 1. Data Fetching (TanStack Query)

Always wrap `useQuery` and `useMutation` in custom hooks. This Query-wrapper is one of the 5 hook roles (READ / WRITE / ACTION / TableState / Query-wrapper) defined by the data-layer skill. Define query keys + `queryFn` once via a `queryOptions` factory in `[module].queries.ts` so route loaders can prefetch the same options.

```typescript
// src/features/forecast/forecast.queries.ts
export const forecastQueries = {
  list: (params: QueryForecastDTO) =>
    queryOptions({
      queryKey: ["forecasting", "list", params],
      queryFn: () => ForecastService.list(params),
    }),
};

// src/features/forecast/use.forecast.ts
export const useForecast = (params: QueryForecastDTO) => {
  const list = useQuery(forecastQueries.list(params));
  return { list };
};
```

### 2. Local Storage Sync

```typescript
// hooks/use-local-storage.ts
export function useLocalStorage<T>(key: string, initialValue: T) {
  // Logic for sync state with localStorage...
}
```

---

## Testing Extracted Hooks (Vitest)

Test hooks in isolation using `@testing-library/react`. Colocate tests next to the hook (e.g. `src/features/forecast/use.forecast.test.ts`). Run a single file with `bunx vitest run <path>`, or the full suite with `bun run test`.

```typescript
// use.forecast.test.ts
import { renderHook, act } from "@testing-library/react";
import { useForecastTableState } from "./use.forecast";
import { describe, it, expect } from "vitest";

describe("useForecastTableState", () => {
  it("should reset filters correctly", () => {
    const { result } = renderHook(() => useForecastTableState());

    act(() => {
      result.current.setSearch("testing");
      result.current.setType(123);
    });

    expect(result.current.search).toBe("testing");

    act(() => {
      result.current.resetFilters();
    });

    expect(result.current.search).toBe("");
    expect(result.current.type_id).toBeUndefined();
  });
});
```

---

## Related Rules

- [Complexity Reduction Patterns](complexity-patterns.md)
- [Component Splitting Patterns](component-splitting.md)
