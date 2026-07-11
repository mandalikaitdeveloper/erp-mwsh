---
name: frontend-service
description: Use when creating or modifying frontend service functions in ERP Mandalika (TanStack Start) — [feature].service.ts exported functions (not static class), SSR-safe apiFetch transport, PASETO Bearer auth (no CSRF), explicit DTO return types, ApiClientError error handling.
---

# Frontend — Service Layer & API Client (Data Layer)

Service = **transport layer**: routes frontend to backend endpoints per CRUD operation, SSR-safe. Uses `apiFetch` from `@/lib/api` (native fetch wrapper, NOT axios).

**Location:** `app/src/features/[feature]/[feature].service.ts`

## Step 2 — Service Layer

```ts
import { apiFetch } from "@/lib/api";
import { STATUS } from "@/shared/types";
import type { Query[Feature]DTO, Request[Feature]DTO, Response[Feature]DTO } from "./[feature].schema";

export const list = (params: Query[Feature]DTO): Promise<{ len: number; data: Response[Feature]DTO[] }> =>
    apiFetch("/[feature]", { searchParams: params });

export const detail = (id: number): Promise<Response[Feature]DTO> =>
    apiFetch(`/[feature]/${id}`);

export const create = (body: Request[Feature]DTO): Promise<Response[Feature]DTO> =>
    apiFetch("/[feature]", { method: "POST", json: body });

export const update = (id: number, body: Partial<Request[Feature]DTO>): Promise<Response[Feature]DTO> =>
    apiFetch(`/[feature]/${id}`, { method: "PUT", json: body });

export const changeStatus = (id: number, status: (typeof STATUS)[number]): Promise<void> =>
    apiFetch(`/[feature]/${id}/status`, { method: "PATCH", searchParams: { status } });

export const bulkStatus = (ids: number[], status: (typeof STATUS)[number]): Promise<void> =>
    apiFetch("/[feature]/bulk-status", { method: "PUT", json: { ids, status } });
```

## Rules

- **Exported functions, not static class.** Import as namespace: `import * as [feature]Service from "./[feature].service"`.
- **Use `apiFetch`** (`@/lib/api`) — not axios. `Authorization: Bearer` injected automatically. **No CSRF.**
- **Explicit return types required** — `Promise<Response[Feature]DTO>` for CRUD, `Promise<void>` for actions.
- **No try/catch** — `apiFetch` throws `ApiClientError` on non-2xx; let it bubble to the hook.
- `apiFetch` unwraps `{status, data}` envelope → returns `data` directly. No `const { data } = ...`.
- `RequestOptions`: `json?` (JSON body), `formData?` (file upload — don't combine with `json`), `searchParams?` (null/undefined ignored).
- **Blob/CSV downloads** cannot use `apiFetch` (it parses JSON). Use raw `fetch` + `buildUrl` with blob response handling.
- **SSR-safe:** same service called from route loader (server) and hook (client). Cookie forwarding handled by `apiFetch` via `forwardedCookieHeader()` — service is unaware.

## API Client (`@/lib/api`)

- Base URL: `${backendOrigin()}${VITE_API_PREFIX ?? "/api/app"}` — service uses relative paths (`/[feature]`).
- **Auth:** `Authorization: Bearer <token>` from `authBridge.getToken()` (in-memory token).
- **401 handling:** `authBridge.refresh()` once → retry; on failure → `authBridge.onAuthFail()` + throw.
- **Envelope:** `{status, data}` → returns `data`. Non-2xx → throws `ApiClientError(status, message, body)`.
- **SSR:** `REFRESH-TOKEN` httpOnly cookie forwarded via `forwardedCookieHeader()` (`@/lib/ssr`).
- **No CSRF** — protection = Bearer + `SameSite=Strict` cookie + Origin guard on backend.

## Error Handling

- Mutation/query error type = `ApiClientError` (`import type { ApiClientError } from "@/lib/api"`).
- **Form validation errors (400)** → `handleApiFormError(error, form.setError)` (`@/lib/utils/error`) **in the form component** — maps `error.body.details[]` (Zod issues from BE) to react-hook-form fields.
- **Global toast** → `errorAtom` / `notificationAtom` (`@/shared/store`) in hook `onError`/`onSuccess`.
- Never handle errors manually (toast/alert) inside the service.
- `FetchError`/`ResponseError` = axios legacy — for new `apiFetch` code use `ApiClientError` + `handleApiFormError`.

## Cross-References

- `frontend-dev-flow` — orchestrator + directory/naming
- `frontend-schema-dto` — DTOs consumed by service signatures and return types
- `frontend-query-hooks` — `queryFn` calls service; `ApiClientError` + `handleApiFormError`
- `backend-controller-routes` — backend endpoints this service routes to
