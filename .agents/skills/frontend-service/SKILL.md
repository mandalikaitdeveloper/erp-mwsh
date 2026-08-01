---
name: frontend-service
description: "Use when membuat atau mengubah service functional frontend ERP Flamboyan (TanStack Start) — `[feature].service.ts` fungsi terekspor SSR-safe (bukan static class) yang me-route ke endpoint backend per CRUD via `apiFetch` (`@/lib/api`, fetch wrapper). Auth via `Authorization: Bearer` (PASETO, tanpa CSRF) + 401-refresh + cookie-forward SSR — semua otomatis di `apiFetch`. Explicit return type pakai DTO; error = `ApiClientError`. Layer transport data/server layer frontend-dev-flow."
---

# Frontend — Service Layer & API Client (Data Layer)

Service adalah **transport layer**: routing dari frontend ke endpoint backend per CRUD, SSR-safe. Skill ini juga memuat konfigurasi API client (`@/lib/api`) dan error handling karena keduanya satu domain transport.

**Lokasi:** `apps/web/src/features/[feature]/[feature].service.ts`

> **Transport = `apiFetch` dari `@/lib/api` (native fetch wrapper), BUKAN axios.**

---

## Step 2 — Service Layer

**Type chain end-to-end (WAJIB sinkron):**

```
Shared Zod schema (packages/shared/src/<path>/[feature].schema.ts)   ← single source
        ↓ import (BE re-exports; FE imports directly, no mirror)
DTO types from @erp/shared/<path>/[feature].schema
        ↓ z.input / z.infer
DTO types (Request[Feature]DTO, Response[Feature]DTO, Query[Feature]DTO)
        ↓ signature + return type fungsi
Service function (Promise<PaginatedResponse<ResponseDTO, QueryDTO>> / Promise<ResponseDTO>)
        ↓ queryFn
queryOptions factory ([feature].queries.ts)           ← single source queryKey + queryFn
        ↓ dikonsumsi BOTH
Route loader (ensureQueryData)  +  Hook (useQuery / useMutation<...>)
```

**Aturan:** setiap service function WAJIB explicit return type annotation pakai DTO. Jangan biarkan inferred — kalau backend ubah response shape, type checker harus break di sini.

`[feature].service.ts` = kumpulan **fungsi terekspor** (bukan static class). Hook/loader impor lewat namespace: `import * as [feature]Service from "./[feature].service"`.

**`apiFetch` sudah meng-unwrap envelope** `{status,data}` → kembalikan `data` langsung. Service cukup one-liner; **tidak** perlu try/catch (apiFetch lempar `ApiClientError`, bubble ke hook).

```ts
import { apiFetch } from "@/lib/api";
import type { PaginatedResponse } from "@erp/shared";
import type {
    QueryFeatureDTO,
    RequestFeatureDTO,
    ResponseFeatureDTO,
} from "@erp/shared/<path>/[feature].schema";

const BASE = "/[feature]";

// List — gunakan PaginatedResponse dari @erp/shared (jangan buat local wrapper)
export const list = (params: QueryFeatureDTO = {}): Promise<PaginatedResponse<ResponseFeatureDTO, QueryFeatureDTO>> =>
    apiFetch<PaginatedResponse<ResponseFeatureDTO, QueryFeatureDTO>>(BASE, { searchParams: params });

// Detail — ID param pakai raw string/number, bukan ParamDTO
export const detail = (id: string): Promise<ResponseFeatureDTO> =>
    apiFetch<ResponseFeatureDTO>(`${BASE}/${id}`);

export const create = (body: RequestFeatureDTO): Promise<ResponseFeatureDTO> =>
    apiFetch<ResponseFeatureDTO>(BASE, { method: "POST", json: body });

// Update — derivative DTO INLINE in signature, jangan named export
export const update = (
    id: string,
    body: Partial<Omit<RequestFeatureDTO, "status">>,
): Promise<ResponseFeatureDTO> =>
    apiFetch<ResponseFeatureDTO>(`${BASE}/${id}`, { method: "PATCH", json: body });
```

**Aturan:**

- **Fungsi terekspor, bukan static class.**
- **Pakai `apiFetch`** (`@/lib/api`), bukan axios. Header `Authorization: Bearer <accessToken>` di-inject otomatis. **TANPA CSRF.**
- **Explicit return type WAJIB** — `Promise<PaginatedResponse<ResponseFeatureDTO, QueryFeatureDTO>>` (list), `Promise<ResponseFeatureDTO>` (detail/create/update), `Promise<void>` (action tanpa data).
- **Tanpa try/catch per fungsi** — `apiFetch` melempar `ApiClientError` (non-2xx) yang bubble ke hook; one-liner cukup.
- **ID params = raw `string` / `number`** — jangan impor `ParamFeatureDTO` dari shared. FE service tidak memvalidasi param (BE route yang validasi).
- **Derivative DTOs INLINE in function signature** — `Partial<Omit<RequestDTO, "status">>`. Jangan ever `export type RequestUpdateDTO = ...` di service atau schema file.
- **List response = `PaginatedResponse`** dari `@erp/shared`. Jangan buat local type `XListResult` atau `ResponseXListDTO`.
- **`RequestOptions`** (`@/lib/api`): `json?` (body JSON, di-stringify), `formData?` (upload), `searchParams?` (query; null/undefined diabaikan), plus `method` & `RequestInit` lain.
- **SSR-safe (TanStack Start):** service yang sama dipanggil dari route loader (server) & hook (client). Cookie forwarding di server sudah diurus `apiFetch`.
- **No `createServerFn`** untuk CRUD biasa — itu untuk server-only logic (baca session/secret).

---

## API Client & Error Handling

Auth = **PASETO Bearer + refresh-token rotation**, BUKAN cookie-session/CSRF.

**`apps/web/src/lib/api.ts` — `apiFetch` (jangan diubah per-fitur):**

- Base URL = `${backendOrigin()}${VITE_API_PREFIX ?? "/api/app"}`. Service pakai path relatif (`/[feature]`).
- **`Authorization: Bearer <token>`** di-inject dari `authBridge.getToken()`.
- **401** → `authBridge.refresh()` sekali → retry; gagal → `authBridge.onAuthFail()` + throw.
- **Envelope unwrap**: sukses `{status,data}` → kembalikan `data`. Non-2xx → **`ApiClientError(status, message, body)`**.
- **SSR**: cookie `REFRESH-TOKEN` (httpOnly) diforward via `forwardedCookieHeader()`.
- **TANPA CSRF** — proteksi = Bearer + cookie `SameSite=Strict` + Origin guard di BE.

**Error handling (di hook/komponen):**

- Mutation/query **error type = `ApiClientError`** (`import type { ApiClientError } from "@/lib/api"`).
- **Form validation error (400)** → `handleApiFormError(error, form.setError)` di komponen form.
- **Global error/notif** → jotai `errorAtom` / `notificationAtom` (`@/shared/store`).

> Catatan: `FetchError`/`ResponseError` (`@/lib/utils/error`) berbentuk **axios** (legacy) — untuk kode baru berbasis `apiFetch` pakai `ApiClientError` + `handleApiFormError`.

---

## Cross-References

- `frontend-dev-flow` — orchestrator + directory/naming.
- `frontend-schema-dto` — DTO yang dikonsumsi method signature & return type (layer sebelumnya).
- `frontend-query-hooks` — queryOptions factory (queryFn = service function) + hooks.
- `backend-controller-routes` — endpoint backend yang di-route service ini.
- `frontend-ui-design` — komponen yang trigger mutation lewat hook + `handleApiFormError`.
