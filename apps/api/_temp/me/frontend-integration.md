# Frontend Integration — Me (Self-Service Account)

**Module**: `me` · **Backend base path**: `/api/app/me`
**Frontend feature path**: `app/src/features/me/`
**Backend doc**: [`./README.md`](./README.md)
**Status**: ✅ **BE selesai** (BE-0…BE-5, 101 test hijau, Postman "Me" siap) · ✅ **FE dibuat** (`app/src/features/me/` + `address/`, transport `apiFetch`, diff vs BE = 0). Integration-ready.

Kontrak BE→FE end-to-end untuk modul `me`, mengikuti SOP `frontend-dev-flow` (TanStack Start + TanStack Query + Vite + Bun). Isi: schema mirror, endpoint, service functional, `queryOptions`, hooks 5-split, flow, edge case. **Tidak** memuat komponen React/JSX (→ `frontend-ui-design`) atau test (→ `frontend-testing`).

---

## 0. Dependencies & konvensi

- **HTTP client:** `apiFetch` dari `@/lib/api` (native fetch wrapper, base `${VITE_API_URL}${VITE_API_PREFIX=/api/app}`). **Bearer + 401-refresh-retry otomatis** via `authBridge` — service **tidak** perlu pasang token manual untuk JSON. Envelope `{status:"success",data}` di-unwrap; error → `ApiClientError`.
- **Upload foto = multipart.** `apiFetch` **sudah** mendukung opsi `formData?: FormData` (`RequestOptions`, `app/src/lib/api.ts`) — upload lewat jalur Bearer+refresh yang sama, tanpa perlu set `Content-Type` manual (browser isi boundary). Lihat §4 `uploadPhoto`.
- **Path mirror:** `app/src/features/me/` ↔ `api/src/modules/application/me/`. Naming leaf-prefix: `me.schema.ts`, `me.service.ts`, `me.queries.ts`, `use.me.ts`. BE memecah `address` jadi **sub-module** `me/address/` — FE boleh mirror dengan `app/src/features/me/address/` (schema/service/queries/hooks address terpisah). **URL endpoint tetap** `/api/app/me/addresses/*` (tak berubah oleh refactor).
- **Schema mirror 1:1** dengan BE Zod. Account status = union inline `"PENDING" | "ACTIVE" | "SUSPENDED"` — **bukan** `STATUS` generik `@/shared/types` (`PENDING|ACTIVE|FAVOURITE|BLOCK|DELETE`, beda domain).
- **No CSRF, no `next/*`.** Strict typing (tanpa `any`). Komponen ≤300 baris.

---

## 1. Schema BE verbatim (kontrak)

Source (sudah ada): `api/src/modules/application/me/me.schema.ts` (profil/foto/password) + `api/src/modules/application/me/address/address.schema.ts` (address). Lihat README §3 untuk tabel field lengkap.

```ts
export const RequestUpdateProfileSchema = z.object({
    first_name: z.string().min(1).max(100).optional(),
    last_name: z.string().min(1).max(100).nullable().optional(),
    phone: z.string().min(1).max(30).nullable().optional(),
    whatsapp: z.string().min(1).max(30).nullable().optional(),
});

export const RequestChangePasswordSchema = z.object({
    current_password: z.string().min(1).max(128),
    new_password: z.string().min(8).max(128),
});

export const RequestCreateAddressSchema = z.object({
    label: z.string().min(1).max(50).nullable().optional(),
    line1: z.string().min(1).max(255),
    line2: z.string().min(1).max(255).nullable().optional(),
    city: z.string().min(1).max(100),
    province: z.string().min(1).max(100).nullable().optional(),
    postal_code: z.string().min(1).max(20).nullable().optional(),
    country: z.string().min(1).max(100).default("Indonesia"),
    is_primary: z.boolean().default(false),
});

// country/is_primary di-override tanpa .default → absent = tidak diubah (CONVENTIONS §6)
export const RequestUpdateAddressSchema =
    RequestCreateAddressSchema.partial().extend({
        country: z.string().min(1).max(100).optional(),
        is_primary: z.boolean().optional(),
    });
```

---

## 2. FE schema mirror

File: `app/src/features/me/me.schema.ts`. **Diff vs BE = empty.**

```ts
import { z } from "zod";

export const RequestUpdateProfileSchema = z.object({
    first_name: z.string().min(1).max(100).optional(),
    last_name: z.string().min(1).max(100).nullable().optional(),
    phone: z.string().min(1).max(30).nullable().optional(),
    whatsapp: z.string().min(1).max(30).nullable().optional(),
});

export const RequestChangePasswordSchema = z.object({
    current_password: z.string().min(1).max(128),
    new_password: z.string().min(8).max(128),
});

export const RequestCreateAddressSchema = z.object({
    label: z.string().min(1).max(50).nullable().optional(),
    line1: z.string().min(1).max(255),
    line2: z.string().min(1).max(255).nullable().optional(),
    city: z.string().min(1).max(100),
    province: z.string().min(1).max(100).nullable().optional(),
    postal_code: z.string().min(1).max(20).nullable().optional(),
    country: z.string().min(1).max(100).default("Indonesia"),
    is_primary: z.boolean().default(false),
});

// country/is_primary di-override tanpa .default → absent = tidak diubah (CONVENTIONS §6)
export const RequestUpdateAddressSchema =
    RequestCreateAddressSchema.partial().extend({
        country: z.string().min(1).max(100).optional(),
        is_primary: z.boolean().optional(),
    });

export type RequestUpdateProfileDTO = z.input<
    typeof RequestUpdateProfileSchema
>;
export type RequestChangePasswordDTO = z.input<
    typeof RequestChangePasswordSchema
>;
export type RequestCreateAddressDTO = z.input<
    typeof RequestCreateAddressSchema
>;
export type RequestUpdateAddressDTO = z.input<
    typeof RequestUpdateAddressSchema
>;

// Response DTO (mirror README §3.6)
export interface MeAccount {
    id: string;
    email: string;
    status: "PENDING" | "ACTIVE" | "SUSPENDED";
    role: string;
    created_at: string;
}
export interface MeProfileFields {
    first_name: string;
    last_name: string | null;
    photo: string | null;
    phone: string | null;
    whatsapp: string | null;
}
export interface AddressData {
    id: string;
    label: string | null;
    line1: string;
    line2: string | null;
    city: string;
    province: string | null;
    postal_code: string | null;
    country: string;
    is_primary: boolean;
    created_at: string;
    updated_at: string;
}

export type ResponseMeProfileDTO = {
    account: MeAccount;
    profile: MeProfileFields;
};
export type ResponsePhotoDTO = { photo: string };
export type ResponseOkDTO = { ok: true };
export type ResponseAddressListDTO = { addresses: AddressData[] };
export type ResponseAddressItemDTO = { address: AddressData };
```

> **Diff vs BE: empty.**

---

## 3. Routing — endpoint table

Path **tanpa** prefix manual — `apiFetch` sudah menambah `/api/app`. Jadi service pakai path relatif `/me/...`.

| #   | Method | Path (relatif `apiFetch`)   | Body                       | Response (status)            | Error                     |
| :-- | :----- | :-------------------------- | :------------------------- | :--------------------------- | :------------------------ |
| 1   | GET    | `/me`                       | —                          | `200 ResponseMeProfileDTO`   | `401`,`403`               |
| 2   | PATCH  | `/me`                       | `RequestUpdateProfileDTO`  | `200 ResponseMeProfileDTO`   | `400`,`401`,`403`         |
| 3   | POST   | `/me/photo`                 | `FormData(file)`           | `200 ResponsePhotoDTO`       | `400`,`413`,`401`         |
| 4   | DELETE | `/me/photo`                 | —                          | `200 ResponseOkDTO`          | `401`                     |
| 5   | PATCH  | `/me/password`              | `RequestChangePasswordDTO` | `200 ResponseOkDTO`          | `400`,`401` wrong current |
| 6   | GET    | `/me/addresses`             | —                          | `200 ResponseAddressListDTO` | `401`                     |
| 7   | POST   | `/me/addresses`             | `RequestCreateAddressDTO`  | `201 ResponseAddressItemDTO` | `400`,`401`               |
| 8   | PATCH  | `/me/addresses/:id`         | `RequestUpdateAddressDTO`  | `200 ResponseAddressItemDTO` | `400`,`401`,`404`         |
| 9   | DELETE | `/me/addresses/:id`         | —                          | `200 ResponseOkDTO`          | `401`,`404`               |
| 10  | PATCH  | `/me/addresses/:id/primary` | —                          | `200 ResponseAddressItemDTO` | `401`,`404`               |

---

## 4. Service FE — FULL CODE (functional)

Lokasi: `app/src/features/me/me.service.ts`. Fungsi terekspor (bukan class). Bearer + 401-refresh otomatis dari `apiFetch`.

```ts
// app/src/features/me/me.service.ts
import { apiFetch } from "@/lib/api";
import type {
    ResponseAddressItemDTO,
    ResponseAddressListDTO,
    RequestChangePasswordDTO,
    RequestCreateAddressDTO,
    ResponseMeProfileDTO,
    ResponseOkDTO,
    ResponsePhotoDTO,
    RequestUpdateAddressDTO,
    RequestUpdateProfileDTO,
} from "./me.schema";

export const getProfile = (): Promise<ResponseMeProfileDTO> =>
    apiFetch<ResponseMeProfileDTO>("/me");

export const updateProfile = (
    input: RequestUpdateProfileDTO,
): Promise<ResponseMeProfileDTO> =>
    apiFetch<ResponseMeProfileDTO>("/me", { method: "PATCH", json: input });

export const changePassword = (
    input: RequestChangePasswordDTO,
): Promise<ResponseOkDTO> =>
    apiFetch<ResponseOkDTO>("/me/password", { method: "PATCH", json: input });

/** Upload foto — butuh opsi `formData` di apiFetch (lihat §0). */
export const uploadPhoto = (file: File): Promise<ResponsePhotoDTO> => {
    const fd = new FormData();
    fd.append("file", file);
    return apiFetch<ResponsePhotoDTO>("/me/photo", {
        method: "POST",
        formData: fd,
    });
};

export const deletePhoto = (): Promise<ResponseOkDTO> =>
    apiFetch<ResponseOkDTO>("/me/photo", { method: "DELETE" });

export const listAddresses = (): Promise<ResponseAddressListDTO> =>
    apiFetch<ResponseAddressListDTO>("/me/addresses");

export const createAddress = (
    input: RequestCreateAddressDTO,
): Promise<ResponseAddressItemDTO> =>
    apiFetch<ResponseAddressItemDTO>("/me/addresses", {
        method: "POST",
        json: input,
    });

export const updateAddress = (
    id: string,
    input: RequestUpdateAddressDTO,
): Promise<ResponseAddressItemDTO> =>
    apiFetch<ResponseAddressItemDTO>(`/me/addresses/${id}`, {
        method: "PATCH",
        json: input,
    });

export const deleteAddress = (id: string): Promise<ResponseOkDTO> =>
    apiFetch<ResponseOkDTO>(`/me/addresses/${id}`, { method: "DELETE" });

export const setPrimaryAddress = (
    id: string,
): Promise<ResponseAddressItemDTO> =>
    apiFetch<ResponseAddressItemDTO>(`/me/addresses/${id}/primary`, {
        method: "PATCH",
    });
```

---

## 5. `queryOptions` factory

Lokasi: `app/src/features/me/me.queries.ts`. Satu sumber `queryKey`+`queryFn` untuk loader + hook.

```ts
// app/src/features/me/me.queries.ts
import { queryOptions } from "@tanstack/react-query";
import * as meService from "./me.service";

export const meQueries = {
    profile: () =>
        queryOptions({
            queryKey: ["me", "profile"] as const,
            queryFn: () => meService.getProfile(),
            staleTime: 60_000,
        }),
    addresses: () =>
        queryOptions({
            queryKey: ["me", "addresses"] as const,
            queryFn: () => meService.listAddresses(),
            staleTime: 60_000,
        }),
};
```

---

## 6. Hooks — 5-split

Lokasi: `app/src/features/me/use.me.ts`.

### 6.1 `useMe` (READ)

```ts
export const useMe = () => useQuery(meQueries.profile());
export const useMyAddresses = () => useQuery(meQueries.addresses());
```

### 6.2 `useMeDetail` — N/A (data tunggal milik sendiri; `useMe` sudah cover).

### 6.3 `useMeForm` (WRITE) — profil, password, address create/update

```ts
export const useMeForm = () => {
    const qc = useQueryClient();
    const invalidateProfile = () =>
        qc.invalidateQueries({ queryKey: ["me", "profile"], type: "all" });
    const invalidateAddresses = () =>
        qc.invalidateQueries({ queryKey: ["me", "addresses"], type: "all" });

    const updateProfile = useMutation<
        ResponseMeProfileDTO,
        ApiClientError,
        RequestUpdateProfileDTO
    >({
        mutationKey: ["me.updateProfile"],
        mutationFn: (input) => meService.updateProfile(input),
        onSuccess: invalidateProfile,
    });

    const changePassword = useMutation<
        ResponseOkDTO,
        ApiClientError,
        RequestChangePasswordDTO
    >({
        mutationKey: ["me.changePassword"],
        mutationFn: (input) => meService.changePassword(input),
        // semua sesi di-revoke server-side → FE paksa logout (lihat §8.2)
    });

    const createAddress = useMutation<
        ResponseAddressItemDTO,
        ApiClientError,
        RequestCreateAddressDTO
    >({
        mutationKey: ["me.createAddress"],
        mutationFn: (input) => meService.createAddress(input),
        onSuccess: invalidateAddresses,
    });

    const updateAddress = useMutation<
        ResponseAddressItemDTO,
        ApiClientError,
        { id: string; input: RequestUpdateAddressDTO }
    >({
        mutationKey: ["me.updateAddress"],
        mutationFn: ({ id, input }) => meService.updateAddress(id, input),
        onSuccess: invalidateAddresses,
    });

    return { updateProfile, changePassword, createAddress, updateAddress };
};
```

### 6.4 `useMeAction` (ACTION) — foto, delete & set-primary address

```ts
export const useMeAction = () => {
    const qc = useQueryClient();
    const invalidateProfile = () =>
        qc.invalidateQueries({ queryKey: ["me", "profile"], type: "all" });
    const invalidateAddresses = () =>
        qc.invalidateQueries({ queryKey: ["me", "addresses"], type: "all" });

    const uploadPhoto = useMutation<ResponsePhotoDTO, ApiClientError, File>({
        mutationKey: ["me.uploadPhoto"],
        mutationFn: (file) => meService.uploadPhoto(file),
        onSuccess: invalidateProfile,
    });
    const deletePhoto = useMutation<ResponseOkDTO, ApiClientError, void>({
        mutationKey: ["me.deletePhoto"],
        mutationFn: () => meService.deletePhoto(),
        onSuccess: invalidateProfile,
    });
    const deleteAddress = useMutation<ResponseOkDTO, ApiClientError, string>({
        mutationKey: ["me.deleteAddress"],
        mutationFn: (id) => meService.deleteAddress(id),
        onSuccess: invalidateAddresses,
    });
    const setPrimary = useMutation<
        ResponseAddressItemDTO,
        ApiClientError,
        string
    >({
        mutationKey: ["me.setPrimaryAddress"],
        mutationFn: (id) => meService.setPrimaryAddress(id),
        onSuccess: invalidateAddresses,
    });

    return { uploadPhoto, deletePhoto, deleteAddress, setPrimary };
};
```

### 6.5 `useMeTableState` — N/A (address = list pendek, tanpa server pagination/filter).

### 6.6 `useMeQuery` (Query-wrapper)

```ts
export const useMeQuery = () => {
    const profile = useMe();
    const addresses = useMyAddresses();
    return {
        account: profile.data?.account ?? null,
        profile: profile.data?.profile ?? null,
        addresses: addresses.data?.addresses ?? [],
        isLoading: profile.isLoading || addresses.isLoading,
        isError: profile.isError || addresses.isError,
        error: profile.error ?? addresses.error,
    };
};
```

### 6.7 Invalidation matrix

| Action                               | mutationKey                               | Invalidates            |
| :----------------------------------- | :---------------------------------------- | :--------------------- |
| Update profil                        | `["me.updateProfile"]`                    | `["me","profile"]`     |
| Upload/Delete foto                   | `["me.uploadPhoto"]`/`["me.deletePhoto"]` | `["me","profile"]`     |
| Ganti password                       | `["me.changePassword"]`                   | — (paksa logout, §8.2) |
| Create/Update/Delete/Primary address | `["me.*Address"]`                         | `["me","addresses"]`   |

---

## 7. Mermaid — Address create + set primary

```mermaid
sequenceDiagram
    autonumber
    actor U as User
    participant F as AddressForm
    participant H as useMeForm.createAddress
    participant S as meService.createAddress
    participant QC as QueryClient
    participant BE as POST /api/app/me/addresses

    U->>F: submit {line1, city, ..., is_primary?}
    F->>F: RequestCreateAddressSchema.parse (resolver)
    F->>H: mutate(input)
    H->>S: createAddress(input)
    S->>BE: apiFetch POST (Bearer auto)
    alt 201
        BE-->>S: {data:{address}}
        H->>QC: invalidateQueries(["me","addresses"])
    else 400
        H-->>F: map issues ke field errors
    end
```

---

## 8. Edge cases

### 8.1 Optimistic vs invalidate

Default: `invalidateQueries` post-mutasi (server-state stale → refetch). Optimistic update opsional untuk set-primary (toggle cepat) — tidak wajib.

### 8.2 Ganti password → paksa re-login

Server me-**revoke semua** refresh token. Access token in-memory lama masih valid sampai `exp`, tapi refresh berikutnya gagal. **FE:** setelah `changePassword` sukses, tampilkan notif sukses lalu **clear session + redirect `/login`** (jangan biarkan user "menggantung"). Lihat auth `clearSessionAtom`.

### 8.3 Upload foto — preview & batas

Validasi sisi klien sebelum kirim: tipe `image/jpeg|png|webp`, ukuran ≤5MB (cermin batas BE). Tampilkan preview via `URL.createObjectURL`. BE tetap re-validasi + konversi webp — FE **tidak** perlu convert sendiri.

### 8.4 401 mid-flight

Ditangani `apiFetch` (refresh sekali → retry → `onAuthFail`). Hook cukup `onError` untuk pesan; tidak perlu logika refresh manual.

### 8.5 Single primary

Set-primary lewat endpoint khusus (`PATCH …/:id/primary`); server jamin tepat satu primary dalam transaksi. FE cukup invalidate `["me","addresses"]` — jangan toggle `is_primary` lokal di beberapa item.

### 8.6 Address bukan milik sendiri

BE balas `404` (bukan 403) untuk `:id` tak dikenal/bukan milik user. FE: treat sebagai "tidak ditemukan", refresh list.

---

## 9. Integration-ready gate (§C module-documentation)

Semua kolom ✅ — endpoint **integration-ready**. Diff FE↔BE diverifikasi 0 (FE: `app/src/features/me/me.schema.ts` + `address/address.schema.ts`).

| Endpoint                  | Terdokumentasi | Parse test (BE) | Postman | Diff 1:1 (FE) | Status   |
| :------------------------ | :------------: | :-------------: | :-----: | :-----------: | :------- |
| GET/PATCH `/me`           |       ✅       |       ✅        |   ✅    |      ✅       | ✅ Ready |
| `/me/photo` (POST/DELETE) |       ✅       |       ✅        |   ✅    |      ✅       | ✅ Ready |
| `/me/password`            |       ✅       |       ✅        |   ✅    |      ✅       | ✅ Ready |
| `/me/addresses*`          |       ✅       |       ✅        |   ✅    |      ✅       | ✅ Ready |

Catatan diff: hanya beda kosmetik `RequestAddressParamSchema` — FE `z.string().guid()` vs BE `z.guid()` (validasi identik, param tak lintas-wire). Bukan contract drift.

---

## 10. Cross-link

- BE scope: [`./README.md`](./README.md)
- FE utilities: `app/src/lib/api.ts` (`apiFetch`, `ApiClientError`, `ApiEnvelope`), `app/src/features/auth/*` (pola session/clear).
- Konvensi global: [`../../../api/docs/CONVENTIONS.md`](../../../api/docs/CONVENTIONS.md), [`ERROR_HANDLING.md`](../../../api/docs/ERROR_HANDLING.md), [`AUTH.md`](../../../api/docs/AUTH.md).
- Skill: `frontend-dev-flow`, `frontend-schema-dto`, `frontend-service`, `frontend-query-hooks`, `frontend-ui-design`, `frontend-testing`.
