# Count · RM — Frontend Integration (BE → FE Contract)

> **Status FE**: 🚧 TBD — belum dibangun di `app/src/features/inventory/transaction/count/rm/`. Dokumen ini = kontrak BE → FE.
>
> **Spec definitif:** [`../../../../../superpowers/specs/2026-06-09-rm-count-workflow-design.md`](../../../../../superpowers/specs/2026-06-09-rm-count-workflow-design.md).
> **Pattern reference (FG):** [`../fg/frontend-integration.md`](../fg/frontend-integration.md) — RM mirror dengan Decimal substitution.
>
> **BE source of truth**: `api/src/modules/application/inventory/transaction/count/rm/`
> **BE base path**: `/api/app/inventory/transaction/count/rm`

---

## 1. Schema mirror

```ts
import { z } from "zod";

export const RM_COUNT_STATUS = [
    "DRAFT",
    "COUNTING",
    "REVIEW",
    "APPROVED",
    "CANCELLED",
] as const;
export const RMCountStatusSchema = z.enum(RM_COUNT_STATUS);

export const RM_COUNT_ITEM_STATUS = [
    "PENDING",
    "COUNTED",
    "APPROVED",
    "REJECTED",
] as const;
export const RMCountItemStatusSchema = z.enum(RM_COUNT_ITEM_STATUS);

export const RequestRMCountSchema = z.object({
    location_id: z.number().int().positive("Lokasi wajib diisi"),
    notes: z.string().max(1000).optional(),
    scheduled_for: z.coerce.date().optional(),
    pic_account_id: z.string().guid("PIC wajib dipilih"),
});
export type RequestRMCountDTO = z.input<typeof RequestRMCountSchema>;

// KUNCI: Decimal qty enforced multipleOf 0.01
export const RequestSetItemQtySchema = z.object({
    qty_physical: z
        .number()
        .nonnegative("Qty fisik harus >= 0")
        .multipleOf(0.01, "Maks 2 desimal"),
});
export type RequestSetItemQtyDTO = z.input<typeof RequestSetItemQtySchema>;

// Other schemas (add row, reject, reason) — identical to FG.

export const RM_COUNT_SORT_KEYS = [
    "created_at",
    "updated_at",
    "approved_at",
    "doc_number",
    "scheduled_for",
] as const;

export const QueryRMCountSchema = z.object({
    page,
    take,
    search,
    status,
    location_id,
    pic_account_id: z.string().guid().optional(),
    period: z
        .string()
        .regex(/^\d{4}-\d{2}$/, "Format YYYY-MM")
        .optional(),
    sortBy: z.enum(RM_COUNT_SORT_KEYS).default("created_at").optional(),
    sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
});

export const InlineRMSchema = z.object({
    id: z.number(),
    barcode: z.string().nullable(),
    name: z.string(),
    unit: z.object({ id: z.number(), name: z.string() }).nullable(),
});

export const InlinePICAccountSchema = z.object({
    id: z.string(),
    email: z.string(),
    name: z.string(),
});

export const ResponseRMCountItemSchema = z.object({
    id: z.number(),
    rm: InlineRMSchema,
    qty_system: z.coerce.number(), // dari Decimal → number
    qty_physical: z.coerce.number().nullable(),
    variance: z.coerce.number().nullable(),
    status: RMCountItemStatusSchema,
    note: z.string().nullable(),
    counted_by: z.string().nullable(),
    counted_at: z.coerce.date().nullable(),
    approved_by: z.string().nullable(),
    approved_at: z.coerce.date().nullable(),
    movement_id: z.number().nullable(),
});

export const ResponseRMCountListItemSchema = z.object({
    // ...identik FG dengan field baru:
    scheduled_for: z.coerce.date().nullable(),
    pic_account: InlinePICAccountSchema.nullable(),
    revision_count: z.number(),
    accuracy_qty: z.number().nullable(),
    accuracy_item: z.number().nullable(),
});

export const ResponseRMCountSchema = ResponseRMCountListItemSchema.extend({
    // ...detail fields identik FG (NO reopened_*)
});
```

Mirror 1:1 dengan BE.

---

## 1.x Form pickers — WAJIB pakai endpoint Master

Create RM Count dialog butuh 2 picker: warehouse location (RAW_MATERIAL) + PIC. Keduanya **wajib** konsumsi `/master/*`.

> Doc referensi: [`docs/application/master/README.md`](../../../master/README.md). Source BE: `api/src/modules/application/master/{warehouse,account}/`.

### Warehouse picker — `GET /master/warehouse?type=RAW_MATERIAL`

Hook: `useWarehousePicker({ type: "RAW_MATERIAL" })` (mirror FG, beda hanya query `type`). Dipakai di `rm-count-create-dialog.tsx`. Doc: [`docs/application/master/warehouse/frontend-integration.md`](../../../master/warehouse/frontend-integration.md).

### PIC (Account) picker — `GET /master/account`

Query rekomendasi: `status=ACTIVE&take=200`. Siapa pun ACTIVE bisa ditunjuk PIC (bukan role-bound). Doc: [`docs/application/master/account/frontend-integration.md`](../../../master/account/frontend-integration.md).

### Tabel ringkas

| Form field                         | Endpoint                                  | Hook                                           | Doc                                                                   |
| ---------------------------------- | ----------------------------------------- | ---------------------------------------------- | --------------------------------------------------------------------- |
| Warehouse location (Create dialog) | `GET /master/warehouse?type=RAW_MATERIAL` | `useWarehousePicker({ type: "RAW_MATERIAL" })` | [warehouse picker](../../../master/warehouse/frontend-integration.md) |
| PIC assignee (Create dialog)       | `GET /master/account?status=ACTIVE`       | `useAccountPicker({ status: "ACTIVE" })`       | [account picker](../../../master/account/frontend-integration.md)     |
| RM row (Add Item Row di COUNTING)  | `GET /master/rm`                          | `useRMPicker()`                                | [rm picker](../../../master/rm/frontend-integration.md)               |

**Anti-pattern:** ❌ Jangan hardcode list location/PIC; ❌ jangan call `inventory/rm` untuk picker (payload berat); ❌ jangan bikin endpoint lookup duplikat.

---

## 2. Endpoint table

13 endpoint — identik FG dengan path `/count/rm`. Lihat tabel lengkap di [`../fg/frontend-integration.md`](../fg/frontend-integration.md) §2; gantikan `/fg` → `/rm`, `fg_id` → `rm_id`.

**Envelope sukses**: `{ status: "success", data: <T>, query?: <QueryDTO> }`.

---

## 3. Decimal display guidance (RM-specific)

FE perlu **konsisten 2-decimal display**:

```ts
const fmtDecimal = (n: number | null | undefined): string =>
    n == null ? "—" : n.toFixed(2);

// Di table cell qty_system / qty_physical / variance:
<div className="font-mono">{fmtDecimal(item.qty_system)}</div>
```

Input form harus pakai `step="0.01"` + `parseFloat` saat submit:

```tsx
<input
    type="number"
    step="0.01"
    min="0"
    value={qty}
    onChange={(e) => setQty(parseFloat(e.target.value))}
/>
```

Round-trip:

```ts
// FE → BE: kirim number (Zod accept), TIDAK perlu toFixed
await rmCountService.setItemQty(sessionId, itemId, { qty_physical: 95.5 });

// BE → FE: response.qty_physical sudah number (BE convert Decimal via .toNumber())
```

---

## 4. Lokasi: warehouse only

Saat fetch list lokasi untuk dropdown create, **filter warehouse RM only**:

- Panggil endpoint master/warehouse dengan filter `type=RAW_MATERIAL`
- BE service `create()` throws 400 untuk lokasi OUTLET (defensive).

---

## 5. State machine (Mermaid)

```mermaid
stateDiagram-v2
    [*] --> DRAFT: POST / (Manager, snapshot rm_stocks)
    DRAFT --> COUNTING: POST /:id/start (PIC ditunjuk)
    DRAFT --> CANCELLED: POST /:id/cancel (Manager)
    COUNTING --> COUNTING: PUT /:id/items/:item_id (PIC, Decimal 0.01) · APPROVED locked
    COUNTING --> COUNTING: POST /:id/items/add (PIC)
    COUNTING --> REVIEW: POST /:id/submit (PIC) · skip APPROVED items
    COUNTING --> CANCELLED: POST /:id/cancel (Manager)
    REVIEW --> REVIEW: POST /:id/items/:item_id/approve (Manager)
    REVIEW --> REVIEW: POST /:id/items/:item_id/reject (Manager)
    REVIEW --> COUNTING: POST /:id/return-for-recount (Manager) · revision++
    REVIEW --> APPROVED: POST /:id/approve-all (Manager, Decimal CORRECTION)
    REVIEW --> CANCELLED: POST /:id/cancel (Manager)
    APPROVED --> [*]: terminal final
    CANCELLED --> [*]: terminal
```

---

## 6. Error catalog

Lihat [README §6](./README.md#6-error-catalog) untuk daftar lengkap. Highlights RM-specific:

- 400 `"RM Count hanya untuk lokasi WAREHOUSE"` — disable submit pada UI kalau lokasi pilihan = OUTLET (defensive)
- 400 `"Maks 2 desimal"` — show inline error pada qty input

---

## 7. Role-aware UI guidance

Sama dengan FG revamped — lihat [FG frontend-integration §10](../fg/frontend-integration.md#10-role-aware-ui-guidance-revamp-2026-06-09).

Singkat:

- **Manager**: Create + dropdown PIC via `master/account?status=ACTIVE&exclude_role=DEVELOPER` · review (Approve/Reject + Return for Recount tombol gold saat ada REJECTED) · Approve All saat semua APPROVED + tanpa REJECTED.
- **PIC ditunjuk**: list auto-filter ke milikku · COUNTING page dengan input Decimal · item 🔒 locked tampil disabled.

---

## 8. Integration-ready gate

| Endpoint         | Docs |   FE Mirror   | Parse-test | Postman | Status |
| ---------------- | :--: | :-----------: | :--------: | :-----: | :----: |
| All 13 endpoints |  ✅  | 🚧 (FE belum) |     🚧     |   ✅    | 🚧 TBD |

Gate ✅ saat FE schema mirror dibuat + parse-test pass.

---

## 9. Referensi silang

- BE README: [`./README.md`](./README.md)
- FG mirror source: [`../fg/frontend-integration.md`](../fg/frontend-integration.md)
- Spec: [`../../../../../superpowers/specs/2026-06-09-rm-count-workflow-design.md`](../../../../../superpowers/specs/2026-06-09-rm-count-workflow-design.md)
- Mockup: [`../../../../../../../mock/rm-count.html`](../../../../../../../mock/rm-count.html)
- Master/account (dropdown PIC): [`../../../master/account/frontend-integration.md`](../../../master/account/frontend-integration.md)
- Konvensi: [`../../../../CONVENTIONS.md`](../../../../CONVENTIONS.md)
