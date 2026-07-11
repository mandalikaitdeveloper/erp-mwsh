# Frontend Integration · Outlet Count

> Pair this with the spec: [`2026-06-10-outlet-count-async-reconciliation-design.md`](../../../../superpowers/specs/2026-06-10-outlet-count-async-reconciliation-design.md). Mockup: [`/mock/outlet-count.html`](../../../../../../mock/outlet-count.html).

Frontend untuk Outlet Count mengikuti pola TanStack Start standar (5-file feature module) dengan satu tambahan spesifik: **state machine 5-step + RECONCILING wizard untuk POS CSV upload**.

---

## 1. Feature module shape

```text
app/src/features/inventory/transaction/count/outlet/
├── outlet-count.schema.ts        — mirror BE schema (Request/Response/Query DTOs)
├── outlet-count.service.ts       — apiFetch wrappers per endpoint
├── outlet-count.queries.ts       — queryOptions factories (list, detail, posPreview)
├── use.outlet-count.ts           — 5-way hook split: READ/WRITE/ACTION/TableState/QueryWrapper
└── components/
    ├── index.tsx                  — list page
    ├── outlet-count-table.tsx     — table + columns
    ├── outlet-count-create-dialog.tsx — create with useOutletPicker
    ├── outlet-count-detail.tsx    — state-driven detail view
    ├── outlet-count-reconciling.tsx — POS upload wizard
    └── outlet-count-review.tsx    — manager review per item
```

Route: `app/src/app/(application)/inventory/transaction/count/outlet/` (file-based router).

---

## 2. **Form pickers — WAJIB pakai endpoint Master**

ERP Mandalika sudah punya modul foundation `/api/app/master` yang menyediakan endpoint **read-only lookup** dengan payload ramping khusus untuk form select/combobox/autocomplete. Outlet Count create dialog membutuhkan **2 picker**: Outlet location + PIC. Keduanya **wajib** pakai master endpoint.

> Doc referensi: [`docs/application/master/README.md`](../../../master/README.md).
> Source BE: `api/src/modules/application/master/{outlet,account}/`.
> Aturan: hanya konsumsi (read). Mutasi tetap lewat endpoint asli (`inventory/...` atau `master/account` sendiri).

### 2.1 Outlet location picker — `GET /master/outlet`

```
GET /master/outlet
  query (opsional): type (RETAIL|ONLINE|POPUP), search, take, page
  response: ResponseOutletDTO[] = { id, code, name, type, phone }
```

Frontend hook **wajib dibuat** (mirror `useWarehousePicker`):

```ts
// app/src/features/master/outlet/use.outlet-picker.ts (TBD — belum ada)
useOutletPicker({ type?: OutletTypeDTO, take?: number })
  → { options, total, isLoading, search, setSearch, page, setPage }
```

Implementation pattern: 1:1 mirror dari `useWarehousePicker` di `app/src/features/master/warehouse/use.warehouse-picker.ts`. Butuh juga `outlet.service.ts` + `outlet.queries.ts` mirror dari warehouse counterparts.

Doc detail picker: [`docs/application/master/outlet/frontend-integration.md`](../../../master/outlet/frontend-integration.md).

### 2.2 PIC (Account) picker — `GET /master/account`

```
GET /master/account
  query (opsional): role, exclude_role, status, search, take, page
  response: ResponseAccountListItemDTO[] = { id, email, first_name, last_name, photo, status, role }
  gate: requireRole("MANAGER", "DEVELOPER") — hanya manager yang boleh akses
```

Pakai endpoint ini untuk dropdown "PIC ditugaskan" di Create Outlet Count dialog. Recommended query: `status=ACTIVE&take=200` (semua account aktif untuk planner picker — siapa pun bisa ditunjuk PIC, bukan role-bound).

Sudah ada hook FE existing (referensi `useAccountPicker` jika sudah dibuat untuk FG/RM Count create dialog — kalau belum ada, mirror pattern yang sama).

Doc detail picker: [`docs/application/master/account/frontend-integration.md`](../../../master/account/frontend-integration.md).

### 2.3 Anti-pattern (JANGAN)

- ❌ **Jangan** hardcode list outlet/PIC di FE
- ❌ **Jangan** call `inventory/outlet` atau endpoint manajemen penuh untuk picker (payload berat, ada `?trash`, role gate tidak konsisten)
- ❌ **Jangan** bikin endpoint duplikat di `inventory/transaction/count/outlet/options` — semua picker hidup di `/master/*`

### 2.4 Tabel ringkas semua picker yang dipakai modul ini

| Form field | Endpoint | Hook | Doc |
|---|---|---|---|
| Outlet location (Create dialog) | `GET /master/outlet` | `useOutletPicker({ type? })` *(TBD)* | [outlet picker](../../../master/outlet/frontend-integration.md) |
| PIC assignee (Create dialog) | `GET /master/account?status=ACTIVE` | `useAccountPicker({ status: "ACTIVE" })` | [account picker](../../../master/account/frontend-integration.md) |
| FG row (Add Item Row di COUNTING) | `GET /master/fg` | `useFGPicker()` | [fg picker](../../../master/fg/frontend-integration.md) |

---

## 3. State machine wizard mapping

Detail view harus state-aware. Layout mockup [`/mock/outlet-count.html`](../../../../../../mock/outlet-count.html) sudah render setiap state. Mapping action button per state:

| Status | Visible CTA (PIC) | Visible CTA (MANAGER) |
|---|---|---|
| `DRAFT` | `Start Counting` | `Cancel` |
| `COUNTING` | `Lanjut → Reconciliation` (disabled jika ada PENDING) | `Cancel` |
| `RECONCILING` (no `pos_import`) | Upload CSV wizard | `Cancel` |
| `RECONCILING` (with `pos_import`) | `Submit ke Review`, `Upload CSV Lagi` | `Cancel` |
| `REVIEW` | — | `Approve All & Commit` / `Kirim ke PIC` / per-item Approve/Reject |
| `APPROVED` | `Export CSV` | `Export CSV` |
| `CANCELLED` | `Export CSV` | `Export CSV` |

Banner `POS MOKA tetap aktif` (warna gold, pulse animation) **wajib** tampil untuk `COUNTING` dan `RECONCILING` — supaya user tahu transaksi POS terus jalan dan akan direkonsiliasi.

---

## 4. POS CSV upload wizard (RECONCILING state)

3 step terpisah:

### Step 1: Upload + Preview

```ts
const formData = new FormData();
formData.append("file", csvFile);
const preview = await apiFetch<ResponsePOSPreviewDTO>(
  `/inventory/transaction/count/outlet/${id}/pos-import/preview`,
  { method: "POST", body: formData },
);
// → { import_id, total, valid, invalid, matched, unmatched, period_start, period_end }
```

Tampilkan summary cards: total/valid/matched/unmatched/period. Kalau `unmatched > 0`, fetch full rows lewat step 2 untuk tampil panel "SKU tidak match".

### Step 2 (optional): Inspect rows

```ts
GET /inventory/transaction/count/outlet/:id/pos-import/preview/:import_id
  → { rows: [{ index, sku, qty, sold_at, matched_fg_id, errors[] }] }
```

Untuk preview table 10–50 baris pertama dengan badge MATCH / UNMATCHED.

### Step 3: Apply

```ts
POST /inventory/transaction/count/outlet/:id/pos-import/apply
  body: { import_id }
  → { matched, unmatched, summary: [...], unmatched_skus: [...] }
```

Setelah sukses, refetch session detail — `pos_import` populated, items status RECONCILED, columns `qty_pos_sold` + `qty_expected` + `qty_variance` terisi.

**Re-upload:** sama persis (preview + apply). Backend REPLACE semantics → idempoten.

**Tombol "Upload CSV Lagi" UX:** confirm dialog "Akan menghapus reconciliation sebelumnya — apakah lanjut?", lalu reset state ke step 1.

---

## 5. CSV template & MOKA export instructions

Template kolom (3 wajib):

```csv
SKU,QTY,SOLD_AT
SH-001,3,2026-06-08T14:23:00+07:00
SH-002,1,2026-06-08T15:01:00+07:00
```

Validation rules (Zod via BE):
- `SKU` — non-empty string, max 100 chars, no whitespace, regex `^\S+$`
- `QTY` — integer ≥ 1 (net qty, sudah excluded refund/void di MOKA)
- `SOLD_AT` — parsable date (ISO 8601 recommended)

**Petunjuk export Net Sales dari MOKA** (sertakan di tooltip / link bantuan di Step 1):
1. Dashboard MOKA → `Reports`
2. Sales → **Net Sales (after refunds/voids)**
3. Filter periode: dari `session.counting_started_at` sampai sekarang
4. Export CSV
5. **PASTIKAN sudah net** — sistem tidak handle QTY negatif

Pasang `OUTLET_POS_HEADERS` konstanta di FE dari schema BE untuk konsistensi.

---

## 6. Item table — dual mode

| State | Kolom (PIC editable) | Kolom (read-only) |
|---|---|---|
| COUNTING | SKU, Nama, qty_system_start, **qty_physical** (input), variance preview, status | — |
| RECONCILING/REVIEW/APPROVED | — | SKU, Nama, qty_system_start, qty_pos_sold (purple), qty_expected, qty_physical, qty_variance (signed: red/green/gray), status, aksi (REVIEW) |

REVIEW state: tombol per-row `Approve` / `Reject (+ note)`. Item APPROVED jadi locked row (background tinted gold).

---

## 7. Error handling

Pakai `handleApiFormError` dari `@/lib/utils/error.ts` untuk wiring `ApiClientError` → react-hook-form field errors. Translasi pesan BE (sudah Bahasa Indonesia) langsung ke toast/inline error.

Common errors:
- **409 lock** → toast "Outlet sedang opname (#xxx)", redirect ke session aktif.
- **409 state mismatch** → toast pesan dari BE; refetch detail untuk refresh state.
- **400 CSV kosong / invalid** → tampilkan di upload zone error message.
- **404 preview expired** → re-upload required.

---

## 8. Auth & roles

Semua endpoint butuh `Authorization: Bearer <accessToken>` (PASETO, auto via `apiFetch`).

Role gate:
- **Create/cancel/approve\*/reject\*/return-for-recount/approve-all:** MANAGER only (route-level `requireRole("MANAGER")`).
- **Start/setItemQty/addItemRow/moveToReconciling/POS preview/POS apply/submit:** Authenticated; BE `assertPICAccess` filter — non-PIC non-MANAGER dapat 404.
- **Read (list/detail/export):** Authenticated; BE filter list by `pic_account_id` untuk non-MANAGER.

UI strategy: tampilkan tombol sesuai role + status, tapi tetap handle 4xx response (defensive — role bisa berubah mid-session).

---

## 9. Loaders & cache

Pakai `queryOptions` factory di `outlet-count.queries.ts`:

```ts
export const outletCountQueries = {
  list: (filter: QueryOutletCountDTO) => queryOptions({
    queryKey: ["outlet-count", "list", filter],
    queryFn: () => apiFetch<ResponseOutletCountListItemDTO[]>(
      "/inventory/transaction/count/outlet",
      { searchParams: filter },
    ),
    staleTime: 30_000,
  }),
  detail: (id: number) => queryOptions({
    queryKey: ["outlet-count", "detail", id],
    queryFn: () => apiFetch<ResponseOutletCountDTO>(
      `/inventory/transaction/count/outlet/${id}`,
    ),
    staleTime: 10_000,
  }),
};
```

Route loader: `context.queryClient.ensureQueryData(outletCountQueries.list(filter))`.

Invalidate setelah mutation: `queryClient.invalidateQueries({ queryKey: ["outlet-count"] })`.

---

## 10. Mockup reference

[`/mock/outlet-count.html`](../../../../../../mock/outlet-count.html) (1549 baris) berisi 7 dummy session — satu per state. Pakai sebagai visual reference untuk:
- Layout state machine strip (5 nodes)
- POS active banner + simulate button
- RECONCILING upload zone + dummy CSV simulator
- Reconciliation result table dengan 5 qty columns
- Unmatched SKU amber panel
- Item review dengan reject reason

Toggle role switcher (PIC ↔ Manager) dan session dropdown untuk explore semua state.
