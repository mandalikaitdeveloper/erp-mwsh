---
name: frontend-query-hooks
description: Use when creating or modifying queryOptions factory or TanStack Query hooks in ERP Mandalika frontend (TanStack Start) — queries.ts single-source queryKey+queryFn, route loader ensureQueryData, and use.[feature].ts 5-way hook split (READ/WRITE/ACTION/TableState/QueryWrapper).
---

# Frontend — queryOptions Factory & Hooks (Data Layer)

**Locations:**
- `app/src/features/[feature]/[feature].queries.ts`
- `app/src/features/[module]/use.[module].ts`

## Step 3 — queryOptions Factory

Single source of truth for `queryKey` + `queryFn`. Both route loader (SSR prefetch) and READ hook consume this factory — never re-declare inline.

```ts
import { queryOptions } from "@tanstack/react-query";
import * as [feature]Service from "./[feature].service";
import type { Query[Feature]DTO } from "./[feature].schema";

export const [feature]Queries = {
    list: (params: Query[Feature]DTO) =>
        queryOptions({ queryKey: ["[feature]s", params], queryFn: () => [feature]Service.list(params) }),
    detail: (id: number) =>
        queryOptions({ queryKey: ["[feature]s", id], queryFn: () => [feature]Service.detail(id) }),
};
```

Route loader prefetch:
```ts
export const Route = createFileRoute("/(application)/[module]/[scope]/")({
    validateSearch: (s) => Query[Feature]Schema.parse(s),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) => context.queryClient.ensureQueryData([feature]Queries.list(deps.search)),
    component: [Feature]Page,
});
```

Mutations stay in hooks (`useForm`/`useAction`), not in the factory.

## Step 4 — Hook Split (5-way, strict)

| Hook | Responsibility | Used in |
|---|---|---|
| `use[Module]` | LIST + DETAIL (`enabled` flag) | List + Detail pages |
| `useForm[Module]` | create/update mutations | Form component |
| `useAction[Module]` | status change, bulk, custom verbs | Bulk bar, row actions |
| `use[Module]TableState` | search debounce, sort, filter, pagination via URL | List component |
| `use[Module]Query` | wraps `use[Module]`, flattens `data/meta` | List component |

**Key imports:**
```ts
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useSearch, useNavigate } from "@tanstack/react-router";
import { useDebounce } from "@/shared/hooks";
import type { ApiClientError } from "@/lib/api";
import { notificationAtom } from "@/shared/store";
import { STATUS } from "@/shared/types";
```

**WRITE hook:**
```ts
export function useForm[Feature]() {
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();
    const create = useMutation<Response[Feature]DTO, ApiClientError, Request[Feature]DTO>({
        mutationFn: (body) => [feature]Service.create(body),
        onSuccess: () => {
            setNotif({ title: "Success", message: "Record created" });
            qc.invalidateQueries({ queryKey: ["[feature]s"], type: "all" });
        },
    });
    return { create };
}
```

**TABLE STATE hook:** URL state via `useSearch`/`navigate` (type-safe, no `URLSearchParams`). `useDebounce` from `@/shared/hooks`.

## Rules

- READ hook MUST consume `[feature]Queries` factory — never re-declare `queryKey`/`queryFn` inline.
- Mutation/query error type = `ApiClientError` (`@/lib/api`).
- Form validation errors (400) → `handleApiFormError(error, form.setError)` **in the component**, not the hook.
- Success toast → `notificationAtom`; global error → `errorAtom`.
- `invalidateQueries({ queryKey: ["[feature]s"], type: "all" })` after successful mutation.
- Sub-module queryKey prefix: `["product.stock", params]`.

## Cross-References

- `frontend-dev-flow` — orchestrator + Step 5 route entry
- `frontend-schema-dto` — `Query[Feature]DTO` for validateSearch + queryOptions params
- `frontend-service` — queryFn calls service; `ApiClientError` + `handleApiFormError`
- `frontend-ui-design` — components consume hooks, call `handleApiFormError` in forms
