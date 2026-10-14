# Frontend Integration: Charge Category (Master)

**Status:** `Ready` — kontrak shared, endpoint, halaman master, dan picker PO sudah selaras.

## Contract

Import langsung dari `@erp/shared/master/charge-category/charge-category.schema`;
tidak ada mirror skema wire lokal. Enum `PurchaseChargeTreatment` dan
`PurchaseChargeBilledBy` dari `@erp/shared`. Skema dan tabel field: [README §3](./README.md#3-kontrak-ssot).

Form master memakai skema FE-only `charge-category-form.schema.ts`
(`RequestChargeCategoryBaseSchema.extend(...)`, nilai string dari input) lalu
`toChargeCategoryRequest()` mengubahnya menjadi `RequestChargeCategoryDTO`
(persen → number, `""` → `null`). Edit selalu mengirim body lengkap termasuk `is_active`.

## Endpoints

| Method | Path | Query/body | Status |
| --- | --- | --- | --- |
| GET | `/api/app/master/charge-category` | `search`, `is_active`, `sortBy`, `sortOrder`, `page`, `take` | 200 |
| POST | `/api/app/master/charge-category` | `RequestChargeCategoryDTO` | 201 |
| GET | `/api/app/master/charge-category/:id` | numeric id | 200 |
| PUT | `/api/app/master/charge-category/:id` | `Partial<RequestChargeCategoryDTO>` | 200 |
| DELETE | `/api/app/master/charge-category/:id` | numeric id | 200 |

Route `/master/charge-category` dijaga `master:charge_category:read`; tombol tambah,
edit, dan hapus dibungkus `<Can>` dengan permission create/update/delete. Sidebar
"Jenis Biaya PO" ada di **Purchasing → Purchase** dengan `perm: master:charge_category:read`; izin ini juga
membuka menu induk Purchase, sehingga Accounting tanpa izin PO tetap melihatnya. Middleware backend tetap
batas keamanannya.

## Service

```ts
// apps/web/src/features/master/charge-category/charge-category.service.ts
const BASE = "/master/charge-category";
export const list = (params: QueryChargeCategoryDTO = {}): Promise<PaginatedResponse<ResponseChargeCategoryDTO, QueryChargeCategoryDTO>> =>
    apiFetch<PaginatedResponse<ResponseChargeCategoryDTO, QueryChargeCategoryDTO>>(BASE, { searchParams: params });
export const detail = (id: number): Promise<ResponseChargeCategoryDTO> => apiFetch<ResponseChargeCategoryDTO>(`${BASE}/${id}`);
export const create = (body: RequestChargeCategoryDTO): Promise<ResponseChargeCategoryDTO> => apiFetch<ResponseChargeCategoryDTO>(BASE, { method: "POST", json: body });
export const update = (id: number, body: Partial<RequestChargeCategoryDTO>): Promise<ResponseChargeCategoryDTO> => apiFetch<ResponseChargeCategoryDTO>(`${BASE}/${id}`, { method: "PUT", json: body });
export const remove = (id: number): Promise<{ deleted: number }> => apiFetch<{ deleted: number }>(`${BASE}/${id}`, { method: "DELETE" });
```

## Query keys dan hooks

`chargeCategoryQueries` (`charge-category.queries.ts`): `["master.charge-category", params]`
untuk list, `["master.charge-category", id]` untuk detail. Semua mutasi meng-invalidate
`["master.charge-category"]` (`type: "all"`), termasuk cache picker PO.

| Hook | File | Tanggung jawab |
| --- | --- | --- |
| `useChargeCategory(params?, id?)` | `use.charge-category.ts` | READ list + detail, digate `skipToken` |
| `useFormChargeCategory()` | `use.charge-category.ts` | WRITE create/update (`useMutation<ResponseChargeCategoryDTO, ApiClientError, …>`) |
| `useActionChargeCategory()` | `use.charge-category.ts` | ACTION delete; error 409 → `errorAtom` |
| `useChargeCategoryTableState()` | `use.charge-category.ts` | Search debounce, sort, filter aktif, paging via URL |
| `useChargeCategoryQuery(params)` | `use.charge-category.ts` | Wrapper `data`/`meta` untuk tabel |
| `useChargeCategorySelector({ extraOptions })` | `use.charge-category-picker.ts` | Picker PO: `is_active: true`, `sortBy: name`, `take: 500`, staleTime 5 menit; digabung dengan kategori yang sudah dipakai PO (dari `charges[].category` + snapshot) agar kategori nonaktif tetap bisa dipakai di PO itu |

## Perilaku editor PO

- Memilih jenis mengisi label (bila kosong) dan default tipe/persen lewat
  `applyChargeCategoryDefaults` (`features/purchase/po/po-charge-defaults.ts`);
  nilai yang sudah diketik hanya dikosongkan bila tipe berubah.
- Gagal memuat daftar (mis. 403 tanpa izin baca) → pesan inline di bawah picker.
- Error 422 `charges.<i>.category_slug` dari server dipetakan ke field picker.

```mermaid
sequenceDiagram
  participant U as User
  participant FE as Dialog master
  participant API as /master/charge-category
  U->>FE: Edit baris
  FE->>API: GET /:id (Simpan nonaktif "Memuat...")
  API-->>FE: 200 ResponseChargeCategoryDTO
  U->>FE: Simpan
  FE->>API: PUT /:id body lengkap
  API-->>FE: 200 / 400 nama / 409 LIMIT|SYSTEM / 422 persen
  FE->>FE: invalidate ["master.charge-category"]
```

## Manual/browser test

[docs/testing/charge-category-fe-uit.md](../../../../../../docs/testing/charge-category-fe-uit.md)

## Cross-references

- [BE README](./README.md)
- [Purchase Order frontend integration](../../purchase/po/frontend-integration.md)
