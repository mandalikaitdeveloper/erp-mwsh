# RBAC — Frontend Integration (Module Level)

**TIPIS by design** — dokumen ini hanya berisi (a) konvensi global yang berlaku se-modul, (b) navigasi ke per-scope FE doc. Untuk implementasi end-to-end satu scope, **baca per-scope file** `<scope>/frontend-integration.md`.

Mengikuti SOP canonical [frontend-dev-flow](../../../../.claude/skills/frontend-dev-flow/SKILL.md) (stack: TanStack Start + TanStack Router/Query).

**Backend base path**: `/api/app/rbac`
**Frontend feature logic**: `app/src/features/rbac/`
**Frontend route entry**: `app/src/app/(application)/rbac/`

> **Status FE**: 🚧 belum implementasi. Per-scope FE doc menyiapkan rencana lengkap mengikuti SOP `frontend-dev-flow`.

---

## 1. Path Mirror (Backend ↔ Frontend)

Frontend module path **WAJIB** cermin backend. Diff struktur = sinkronisasi rusak.

| Layer       | Backend                                                  | Frontend                                                              |
| :---------- | :------------------------------------------------------- | :------------------------------------------------------------------- |
| Module      | `api/src/modules/application/rbac/`                  | logic: `app/src/features/rbac/` · route: `app/src/app/(application)/rbac/` |
| Scope `<a>` | `api/src/modules/application/rbac/<a>/`              | files `app/src/features/rbac/rbac.<a>.*` · route `app/src/app/(application)/rbac/<a>/` |
| Route agg   | `rbac.route.ts` (mount sub-route di app.ts)          | route file `index.tsx` (`createFileRoute` + loader prefetch)         |
| Components  | —                                                        | `app/src/features/rbac/components/` atau route co-located         |

**Naming sub-module (leaf-prefix — nama folder daun saja, mirror backend `[leaf].schema.ts`)**:

- Schema: `<scope>.schema.ts` (Request/Response/Query + DTO, mirror 1:1 BE).
- Service: `<scope>.service.ts` — **fungsi terekspor** (bukan class); import `import * as <scope>Service from "..."`.
- Queries: `<scope>.queries.ts` — queryOptions factory (single source queryKey+queryFn).
- Hook: `use.<scope>.ts` — export `use<Scope>`, `useForm<Scope>`, `useAction<Scope>`, `use<Scope>TableState`, `use<Scope>Query`.
- **Tanpa** prefix parent berulang (bukan `rbac.<scope>.schema.ts`) — disambiguasi cukup lewat folder.

---

## 2. Konvensi Global Modul `RBAC`

Berlaku untuk **SEMUA** scope di bawah `rbac`. Detail lengkap di [frontend-service](../../../../.claude/skills/frontend-service/SKILL.md) & [frontend-query-hooks](../../../../.claude/skills/frontend-query-hooks/SKILL.md) — di sini cuma referensi cepat:

- **API client**: `apiFetch` dari `@/lib/api` (native **fetch** wrapper, BUKAN axios). **`Authorization: Bearer <accessToken>`** di-inject otomatis (token dari `authBridge.getToken()`, di memory); cookie refresh & SSR cookie-forward (`forwardedCookieHeader`) diurus di dalam. Sukses `{status,data}` **di-unwrap** → kembalikan `data`. Tidak di-override per-fitur.
- **Auth**: PASETO Bearer + refresh rotation. **TANPA CSRF** — tidak ada `setupCSRFToken`/`x-xsrf-*`/`withCredentials`-axios. 401 → `apiFetch` refresh sekali → retry; gagal → `authBridge.onAuthFail()` (clear session) → login. Detail: [`AUTH.md`](../../../AUTH.md).
- **Service pattern**: fungsi terekspor (bukan class), one-liner `apiFetch<DTO>(path, {...})` (tanpa try/catch — apiFetch lempar `ApiClientError`), explicit return type DTO.
- **queryOptions factory**: queryKey+queryFn HANYA di `<scope>.queries.ts`; dikonsumsi route loader (`ensureQueryData`) DAN READ hook.
- **queryKey naming**: `["rbac.<scope>", params]` (list), `["rbac.<scope>", id]` (detail). Invalidation: `queryClient.invalidateQueries({ queryKey: ["rbac.<scope>"], type: "all" })`.
- **mutationKey**: `["rbac.<scope>", "<verb>"]` (mis. `["rbac.division", "create"]`).
- **Error handler**: mutation error type = `ApiClientError` (`@/lib/api`). Form-field error (400) → `handleApiFormError(error, form.setError)` (`@/lib/utils/error`) **di komponen**; sukses → `setNotif(...)` (`notificationAtom`); error global toast → `errorAtom` (`@/shared/store`). Jangan handle manual di service. (`FetchError`/`ResponseError` = axios legacy, jangan dipakai.)
- **Status code expectation**: 201 create, 202 async/enqueue (BullMQ), 200 read/status/list/update. Response wrapper: `{ status: "success" | "error", data | message }`.
- **Debounce + URL state**: `useDebounce(search, 500)` (`@/shared/hooks`) + sync URL via TanStack Router `useSearch`/`navigate({ search })` (type-safe `validateSearch`) — bukan `URLSearchParams`/`useQueryParams` manual.
- **Hook split**: WAJIB 5 hook per scope — READ / WRITE / ACTION / TableState / Query-wrapper. Campur = SOP dilanggar.
- **Design system**: Gold/Zinc — `bg-primary` (#D4AF37), Plus Jakarta Sans, IBM Plex Mono untuk SKU/kode, `rounded-xl` card, label `uppercase text-[10px] font-extrabold text-muted-foreground`.
- **Thin client**: tidak ada business logic di FE — semua hitung/validasi domain di backend. FE hanya validasi format input via Zod (mirror BE).
- **User-picker (assign position):** untuk memilih user (mis. assign position ke account), gunakan **master/user selector** (`GET /api/app/master/users`, hook `useMasterUserSelect`) — **JANGAN** `GET /api/app/users` (heavy + `requireSystem`-only). Lihat [master/user FE](../master/user/frontend-integration.md).

---

## 3. Reusable Mermaid — Create flow (template lintas scope)

Generic template; setiap scope re-emit di per-scope doc-nya dengan nama service/hook spesifik. Bearer di-inject otomatis oleh `apiFetch` (tanpa langkah CSRF).

```mermaid
sequenceDiagram
    autonumber
    actor U as User
    participant F as Form (react-hook-form)
    participant H as useForm<Scope>
    participant S as rbac<Scope>Service
    participant A as apiFetch (@/lib/api)
    participant BE as Backend
    participant Q as QueryClient

    U->>F: Submit
    F->>H: create.mutateAsync(body)
    H->>S: rbac<Scope>Service.create(body)
    S->>A: apiFetch POST endpoint
    A->>BE: Request + Authorization: Bearer
    BE-->>A: 201 Created {status,data}
    A-->>S: Response<Scope>DTO (unwrapped)
    S-->>H: resolve
    H->>Q: invalidateQueries({ queryKey: ["rbac.<scope>"], type: "all" })
    H-->>F: onSuccess → setNotif
    F->>U: Dialog close + notif
```

---

## 4. Per-scope FE Docs Index

Setiap scope punya `<scope>/frontend-integration.md` sendiri dengan schema verbatim, service code, queries factory, hook code, dan flow Mermaid — lengkap end-to-end.

| Scope     | BE README                                | FE Integration (end-to-end)                                            | Status FE  |
| :-------- | :--------------------------------------- | :---------------------------------------------------------------------- | :--------- |
| `division`     | [./division/README.md](./division/README.md)        | [./division/frontend-integration.md](./division/frontend-integration.md)          | 🚧 TBD |
| `position`     | [./position/README.md](./position/README.md)        | [./position/frontend-integration.md](./position/frontend-integration.md)          | 🚧 TBD     |
| `permission`   | [./permission/README.md](./permission/README.md)    | [./permission/frontend-integration.md](./permission/frontend-integration.md)      | 🚧 TBD     |

---

## 5. Checklist saat menambah scope baru ke modul `RBAC`

1. Generate BE scope README via skill `module-documentation` (`api/docs/application/rbac/<new_scope>/README.md`).
2. Generate per-scope `frontend-integration.md` via skill yang sama (`api/docs/application/rbac/<new_scope>/frontend-integration.md`).
3. Update tabel §1 (path mirror) dan §4 (index) di dokumen ini — **hanya** tambah baris, jangan rewrite konvensi.
4. Update tabel sub-modul di `./README.md` (index modul).
5. Update folder Postman scope di `api/docs/postman/erp-mandalika.postman_collection.json`.
6. Setelah FE diimplementasi:
   - Update Status FE di §4 dari `🚧 TBD` → `✅ Ready`.
   - Update tag `🚧 TBD` di per-scope FE doc (di setiap code block) ke `✅ Ready` + tambah link file path.

---

## 6. Cross-link

- SOP FE canonical: [frontend-dev-flow](../../../../.claude/skills/frontend-dev-flow/SKILL.md) (+ [frontend-service](../../../../.claude/skills/frontend-service/SKILL.md), [frontend-query-hooks](../../../../.claude/skills/frontend-query-hooks/SKILL.md))
- SOP FE testing: [frontend-testing](../../../../.claude/skills/frontend-testing/SKILL.md)
- SOP BE canonical: [backend-dev-flow](../../../../.claude/skills/backend-dev-flow/SKILL.md)
- Auth (Bearer + refresh): [`AUTH.md`](../../../AUTH.md)
- Module index: [./README.md](./README.md)
- Postman collection: [`api/docs/postman/erp-mandalika.postman_collection.json`](../../postman/erp-mandalika.postman_collection.json) — folder `RBAC`.
