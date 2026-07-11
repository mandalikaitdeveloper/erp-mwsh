---
name: frontend-service
description: Use when membuat atau mengubah service functional frontend ERP Mandalika (TanStack Start) — `[feature].service.ts` fungsi terekspor SSR-safe (bukan static class) yang me-route ke endpoint backend per CRUD via `apiFetch` (`@/lib/api`, fetch wrapper). Auth via `Authorization: Bearer` (PASETO, tanpa CSRF) + 401-refresh + cookie-forward SSR — semua otomatis di `apiFetch`. Explicit return type pakai DTO; error = `ApiClientError`. Layer transport data/server layer frontend-dev-flow.
---

# Frontend — Service Layer & API Client (Data Layer)

Service adalah **transport layer**: routing dari frontend ke endpoint backend per CRUD, SSR-safe. Skill ini juga memuat konfigurasi API client (`@/lib/api`) dan error handling karena keduanya satu domain transport.

**Lokasi:** `apps/web/src/features/[feature]/[feature].service.ts`

> **Transport = `apiFetch` dari `@/lib/api` (native fetch wrapper), BUKAN axios.** `apps/web/src/lib/api.ts` tidak meng-export instance axios. Pola nyata: lihat `apps/web/src/features/auth/auth.service.ts`.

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
Service function (Promise<Response[Feature]DTO>)      ← transport (apiFetch, SSR-safe)
        ↓ queryFn
queryOptions factory ([feature].queries.ts)           ← single source queryKey + queryFn
        ↓ dikonsumsi BOTH
Route loader (context.queryClient.ensureQueryData)  +  Hook (useQuery / useMutation<...>)
```

**Aturan:** setiap service function WAJIB explicit return type annotation pakai DTO. Jangan biarkan inferred — kalau backend ubah response shape, type checker harus break di sini.

`[feature].service.ts` = kumpulan **fungsi terekspor** (bukan static class). Hook/loader impor lewat namespace: `import * as [feature]Service from "./[feature].service"`.

**`apiFetch` sudah meng-unwrap envelope** `{status,data}` → kembalikan `data` langsung. Jadi service cukup one-liner; **tidak** ada `const { data } = ...; return data.data`, **tidak** perlu try/catch (apiFetch lempar `ApiClientError`, bubble ke hook).

```ts
import { apiFetch } from "@/lib/api"; // fetch wrapper: Bearer + 401-refresh + unwrap envelope
import { STATUS } from "@erp/shared";
import type { Query[Feature]DTO, Request[Feature]DTO, Response[Feature]DTO } from "@erp/shared/<path>/[feature].schema";

// Path relatif — apiFetch otomatis menambah prefix VITE_API_PREFIX (default "/api/app").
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

// Upload file: opsi `formData` (browser set Content-Type+boundary otomatis).
export const uploadPhoto = (file: File): Promise<{ photo: string }> => {
    const fd = new FormData();
    fd.append("file", file);
    return apiFetch("/[feature]/photo", { method: "POST", formData: fd });
};
```

**Aturan:**

- **Fungsi terekspor, bukan static class.** Konsisten dengan backend functional. Pola nyata: `auth.service.ts`.
- **Pakai `apiFetch`** (`@/lib/api`), bukan axios. Header `Authorization: Bearer <accessToken>` di-inject otomatis (lihat §API Client). **TANPA CSRF.**
- **Explicit return type WAJIB** — `Promise<Response[Feature]DTO>` (CRUD return resource), `Promise<void>` (action tanpa data). apiFetch mengembalikan `data` (envelope sudah di-unwrap).
- **Tanpa try/catch per fungsi** — `apiFetch` melempar `ApiClientError` (non-2xx) yang bubble ke hook; one-liner cukup.
- **`RequestOptions`** (`@/lib/api`): `json?` (body JSON, di-stringify), `formData?` (upload — jangan barengi `json`), `searchParams?` (query; null/undefined diabaikan), plus `method` & `RequestInit` lain.
- **Download blob/CSV** TIDAK bisa lewat `apiFetch` (ia parse JSON + unwrap). Pakai raw `fetch` ke `buildUrl` dengan `responseType` blob sendiri, atau helper terpisah.
- **SSR-safe (TanStack Start):** service yang sama dipanggil dari route loader (server) & hook (client). Cookie forwarding di server sudah diurus `apiFetch` (via `forwardedCookieHeader()` dari `@/lib/ssr`) — service tidak perlu tahu.

---

## API Client & Error Handling

Auth = **PASETO Bearer + refresh-token rotation**, BUKAN cookie-session/CSRF. Detail global: `apps/api/docs/AUTH.md`. Sumber nyata: `apps/web/src/lib/api.ts`.

**`apps/web/src/lib/api.ts` — `apiFetch` (jangan diubah per-fitur):**

- Base URL = `${backendOrigin()}${VITE_API_PREFIX ?? "/api/app"}` (`backendOrigin` dari `@/lib/ssr`: absolut di server, relatif `/api/app` di dev-proxy client). Service pakai path relatif (`/[feature]`).
- **`Authorization: Bearer <token>`** di-inject dari `authBridge.getToken()` (token di memory; `authBridge` didaftarkan fitur auth via `setAuthBridge` saat startup → `lib/api` bebas dependensi ke `features/`).
- **401** → `authBridge.refresh()` sekali → retry; gagal → `authBridge.onAuthFail()` (clear session) + throw.
- **Envelope unwrap**: sukses `{status,data}` → kembalikan `data`. Non-2xx → lempar **`ApiClientError(status, message, body)`**.
- **SSR**: cookie `REFRESH-TOKEN` (httpOnly) diforward via `forwardedCookieHeader()` (`@/lib/ssr`, baca incoming request) → header `Cookie`.
- **TANPA CSRF** — tidak ada `setupCSRFToken`/`x-xsrf-*`/`withCredentials`-axios. Proteksi = Bearer + cookie `SameSite=Strict` + Origin guard di BE.

**Error handling (di hook/komponen):**

- Mutation/query **error type = `ApiClientError`** (`import type { ApiClientError } from "@/lib/api"`).
- **Form validation error (400)** → `handleApiFormError(error, form.setError)` (`@/lib/utils/error`) di komponen form — memetakan `error.body.details[]` (issue Zod BE) ke field react-hook-form. Pola nyata: `features/auth/components/login-form.tsx`.
- **Global error/notif** → jotai `errorAtom` / `notificationAtom` (`@/shared/store`) untuk toast global di `onError`/`onSuccess` bila perlu.
- Jangan handle error manual (toast/alert) di dalam service.
- `createServerFn` hanya selektif untuk server-only (baca session/secret) — BUKAN default per-CRUD. Default: service `apiFetch` → queryOptions factory → loader/hook.

> Catatan: `FetchError`/`ResponseError` (`@/lib/utils/error`) berbentuk **axios** (legacy) — untuk kode baru berbasis `apiFetch` pakai `ApiClientError` + `handleApiFormError`.

---

## Cross-References

- `frontend-dev-flow` — orchestrator + directory/naming.
- `frontend-schema-dto` — DTO yang dikonsumsi method signature & return type (layer sebelumnya).
- `frontend-query-hooks` — queryOptions factory (queryFn = service function) + hooks (mutation error `ApiClientError`).
- `backend-controller-routes` — endpoint backend yang di-route service ini.
- `frontend-ui-design` — komponen yang trigger mutation lewat hook + `handleApiFormError`.
