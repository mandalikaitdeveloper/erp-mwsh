# Data Interaction Patterns (DTOs & Services)

## Intent
- Use **Zod Schemas** as the source of truth for data validation and TypeScript types.
- Centralize API logic in **exported service functions** (e.g. `forecastService.list`) via `apiFetch` (`@/lib/api`) — transport layer, SSR-safe. **Bukan** class static, **bukan** axios.
- Centralize queryKey + queryFn in a **`queryOptions` factory** (`[feature].queries.ts`), consumed by BOTH the route loader (SSR prefetch) and the hook.
- Use **Custom Hooks** to orchestrate TanStack Query logic and UI side effects.

## Minimal Structure
Feature-based organization under `apps/web/src/features/[feature]/` (TanStack Start):
```text
features/[feature]/
├── [feature].schema.ts   # Zod DTO definitions
├── [feature].service.ts  # apiFetch fetchers (fungsi terekspor, SSR-safe transport)
├── [feature].queries.ts  # queryOptions factory (single source queryKey + queryFn)
└── use.[feature].ts      # TanStack Query hooks
```

## Core Workflow

### 1. Define Schemas (Zod)
Define both API Request and Response schemas in `[feature].schema.ts`.
```typescript
export const ForecastSchema = zod.object({
  id: zod.number(),
  productName: zod.string(),
  // ...
});
export type Forecast = zod.infer<typeof ForecastSchema>;
```

### 2. Implement Service (apiFetch, functional)
Exported functions via `apiFetch` (`@/lib/api`). `apiFetch` meng-unwrap envelope `{status,data}` → kembalikan `data`; one-liner, tanpa try/catch (ia lempar `ApiClientError`).
```typescript
import { apiFetch } from '@/lib/api';
export const list = (params: QueryParams): Promise<Forecast[]> =>
  apiFetch('/forecasts', { searchParams: params });
export const create = (body: ForecastInput): Promise<Forecast> =>
  apiFetch('/forecasts', { method: 'POST', json: body });
```

### 3. Define queryOptions Factory
Centralize queryKey + queryFn in `[feature].queries.ts`. This is the single source consumed by both the route loader and the hook.
```typescript
import { queryOptions } from '@tanstack/react-query';

export const forecastQueries = {
  list: (query: string) =>
    queryOptions({
      queryKey: ['forecasts', query],
      queryFn: () => forecastService.list({ query }),
    }),
};
```

Route loader prefetch (SSR + instant nav), queryClient lives in router context:
```typescript
loader: ({ context }) => context.queryClient.ensureQueryData(forecastQueries.list(query)),
```

### 4. Consume via Hooks (TanStack Query)
Hooks consume the factory — never re-declare queryKey/queryFn inline.
```typescript
export const useForecasts = (query: string) => {
  return useQuery(forecastQueries.list(query));
};
```

## Decision Rules

### When to use a Service vs direct Fetch?
- **Always use a Service**: To keep components decoupled from the API client (`apiFetch`) and to allow for easy mocking in tests.

### When to use a Custom Hook?
- **Logic Sharing**: When multiple components need the same query/mutation logic.
- **Complex Orchestration**: When a mutation needs to invalidate multiple queries or trigger specific UI feedback (toasts).

## Anti-Patterns
- **Direct `apiFetch`/`fetch` in Components**: Hard to test and leads to duplicated query keys. Selalu lewat service + queryOptions factory.
- **Service class static / axios**: anti-pattern di project ini — pakai fungsi terekspor + `apiFetch`.
- **`any` Types**: Always use `zod.infer` or manual interfaces for API responses.
- **Manual State for Fetching**: Use TanStack Query's `isLoading`, `isError`, and `data` instead of manual `useState` for loading flags.
