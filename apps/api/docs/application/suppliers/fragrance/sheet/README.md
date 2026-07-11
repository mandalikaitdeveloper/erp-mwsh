# Sub-module: Suppliers / Fragrance / Sheet Sync

## 0. Meta

| | |
|---|---|
| **Base path** | `/api/app/suppliers/fragrance/sheet` |
| **Source** | `src/modules/application/suppliers/fragrance/sheet/` |
| **Tests** | `src/test/suppliers/fragrance/sheet/` |
| **Prisma model** | `SupplierSheetSyncFailure` (shared, filter `is_fragrance = true`) |
| **Worker** | `src/worker.ts` → `createSupplierFragranceSheetSyncWorker()` |
| **Queue** | BullMQ `supplier-fragrance-sheet-sync` |
| **Lib reuse** | `src/lib/google-sheets.ts` + `../../sheet/sheet.utils.js` (mapper/ranges/headers non-fragrance) |
| **Spec** | `docs/superpowers/specs/2026-07-02-supplier-fragrance-sheet-sync-design.md` |
| **Plan** | `docs/superpowers/plans/2026-07-02-supplier-fragrance-sheet-sync.md` |
| **Sibling non-fragrance** | [`../../sheet/README.md`](../../sheet/README.md) |
| **Parent fragrance** | [`../README.md`](../README.md) |

Sync **DB → Google Sheet** (outbound only) untuk supplier **fragrance** (`is_fragrance = true`). Fase 2 dari suppliers sheet sync — mirror penuh perilaku non-fragrance dengan **polarity flip**. Semua mekanik (layout A–H, lookup chain SLUG→CODE→PHONE→append, self-healing SLUG, jobId dedupe, retry 3×, off-by-default, cleanTrash/import no-emit) identik sibling — baca [`../../sheet/README.md`](../../sheet/README.md) untuk detail; dokumen ini mencatat **delta** saja.

> **Catatan khusus:**
> 1. **Polarity `is_fragrance = true`** di semua guard — satu karakter `!` beda dari non-fragrance. Cross-contamination test wajib setiap perubahan.
> 2. **Failure table SHARED** dengan non-fragrance, dipisah kolom `is_fragrance` — `resyncFailed` fragrance hanya scan `is_fragrance: true`, non-fragrance hanya `false`.
> 3. **Schema re-export** dari `../../sheet/sheet.schema.js` — review setiap kali schema sibling berubah.
> 4. **Utils reuse** — TIDAK ada mapper/ranges fragrance sendiri; ubah layout = ubah di sibling (efek ke dua tab).
> 5. **Enable flag independen** — fragrance bisa aktif tanpa non-fragrance aktif, dan sebaliknya.

---

## 1. Delta vs non-fragrance

| Aspek | Non-fragrance | Fragrance |
|---|---|---|
| Guard `handle` upsert | `supplier.is_fragrance` → throw | `!supplier.is_fragrance` → throw `"... is non-fragrance — out of fragrance sheet scope"` |
| Guard `resyncOne` | `!row \|\| row.is_fragrance` → 404 | `!row \|\| !row.is_fragrance` → 404 |
| `resyncFailed` where | `{ resolved_at: null, is_fragrance: false }` | `{ resolved_at: null, is_fragrance: true }` |
| `resyncFailed` orphan | `!s \|\| s.is_fragrance` | `!s \|\| !s.is_fragrance` |
| `recordFailure` | flag default `false` | `is_fragrance: true` eksplisit |
| Env enable | `SUPPLIER_SHEET_SYNC_ENABLED` | `SUPPLIER_FRAGRANCE_SHEET_SYNC_ENABLED` |
| Env sheet | `GOOGLE_SUPPLIER_SHEET_ID` / `GOOGLE_SUPPLIER_TAB_NAME` (`SUPPLIERS`) | `GOOGLE_SUPPLIER_FRAGRANCE_SHEET_ID` / `GOOGLE_SUPPLIER_FRAGRANCE_TAB_NAME` (`FRAGRANCE`) |
| Queue | `supplier-sheet-sync` | `supplier-fragrance-sheet-sync` |
| Permission | `supplier:update` | `supplier:fragrance:update` |
| Hooks | `supplier.service.ts` | `fragrance.service.ts` (create/update/restore → upsert, softDelete → delete) |
| Activity log | `Resync supplier sheet ...` | `Resync fragrance supplier sheet ...` |

## 2. DTO / Schema (SSOT — re-export)

**Source:** `src/modules/application/suppliers/fragrance/sheet/sheet.schema.ts`

```ts
// Re-exports supplier sheet schema — review setiap kali ../../sheet/sheet.schema.ts berubah.
// Pisah jika fragrance memerlukan payload berbeda di masa depan.
export {
    SupplierSheetSyncJobSchema        as SupplierFragranceSheetSyncJobSchema,
    type SupplierSheetSyncJobDTO      as SupplierFragranceSheetSyncJobDTO,
    ParamSupplierSheetSchema          as ParamSupplierFragranceSheetSchema,
    type ParamSupplierSheetDTO        as ParamSupplierFragranceSheetDTO,
    type ResponseEnqueueSupplierSheetSyncDTO  as ResponseEnqueueSupplierFragranceSheetSyncDTO,
    type ResponseResyncFailedSupplierSheetDTO as ResponseResyncFailedSupplierFragranceSheetDTO,
} from "../../sheet/sheet.schema.js";
```

Payload/response shape identik sibling: job `{action, supplierId, slug}`; response enqueue `{slug, jobId, state:"queued"}`; resync-failed `{enqueued, total}`.

## 3. Routing

| # | Method | Path | Perm | Resp (status) | Error utama |
|---|---|---|---|---|---|
| 1 | POST | `/suppliers/fragrance/sheet/resync/:slug` | `supplier:fragrance:update` | **202** | 400, 404 (missing/non-fragrance), 503 |
| 2 | POST | `/suppliers/fragrance/sheet/resync-failed` | `supplier:fragrance:update` | **202** | 503 |

**Urutan registrasi:** `fragrance.route.ts` mount `/sheet` setelah `/import`, **sebelum** handler `/:slug`.

## 4. Database

Kolom fase 2 pada model shared (full model → [sibling §6](../../sheet/README.md#6-database--index)):

```prisma
is_fragrance      Boolean   @default(false)

@@index([is_fragrance, resolved_at])
```

Migration: `supplier_sheet_sync_failure_is_fragrance` (dev + test DB). Row existing otomatis `false`.

## 5. Env vars

```
SUPPLIER_FRAGRANCE_SHEET_SYNC_ENABLED=false
GOOGLE_SUPPLIER_FRAGRANCE_SHEET_ID=
GOOGLE_SUPPLIER_FRAGRANCE_TAB_NAME=FRAGRANCE
```

Spreadsheet sama dengan non-fragrance (tab beda) ATAU spreadsheet terpisah — keputusan ops via env. Share ke SA email (Editor) sebelum aktivasi.

## 6. Error catalog

| HTTP | Message | Trigger |
|---|---|---|
| 400 | `"Validation failed"` | `:slug` whitespace |
| 401/403 | auth gate | tanpa Bearer / non-ACTIVE / tanpa `supplier:fragrance:update` |
| 404 | `"Supplier tidak ditemukan"` | slug tidak ada ATAU **non-fragrance** (guard polarity) |
| 503 | `"Sheet sync nonaktif"` | `SUPPLIER_FRAGRANCE_SHEET_SYNC_ENABLED=false` |

Worker-only tambahan: `Supplier <id> is non-fragrance — out of fragrance sheet scope`. Sisanya (header mismatch, not found, Google API) identik sibling.

## 7. Testing

**Lokasi:** `src/test/suppliers/fragrance/sheet/` (5 file):

| File | Cakupan |
|---|---|
| `sheet.service.handle.test.ts` | mirror sibling + **polarity: upsert non-fragrance → throw** |
| `sheet.service.resync.test.ts` | mirror + polarity 404 + **cross-contamination: failure `is_fragrance: false` tidak disentuh** + orphan polarity |
| `sheet.worker.test.ts` | `recordFailure` set `is_fragrance: true`; exhausted-only; truncate 4000; resolve target saja |
| `sheet.route.test.ts` | 202×2, 400, 404, 503×2, 401×2, 403×2 (perm fragrance) |
| `fragrance.service.sheet-hook.test.ts` | 4 mutasi emit queue fragrance; cleanTrash no emit; **cross-contamination: enqueue non-fragrance tidak pernah terpanggil** |

Sisi non-fragrance: `src/test/suppliers/sheet/sheet.service.resync.test.ts` punya test kebalikan (failure `is_fragrance: true` tidak disentuh non-frag resyncFailed).

```bash
NODE_ENV=test bun test --serial src/test/suppliers/
```

## 8. Checklist tambah fitur

- [ ] Perubahan schema sibling (`../../sheet/sheet.schema.ts`) → review re-export masih valid.
- [ ] Perubahan layout/mapper di `../../sheet/sheet.utils.ts` → efek ke DUA tab; update template Google keduanya.
- [ ] Mutasi baru di `fragrance.service.ts` → hook `enqueueSupplierFragranceSheetSync` post-commit.
- [ ] Setiap ubah guard polarity → jalankan cross-contamination tests dua sisi.
- [ ] Update doc ini + sibling + `frontend-integration.md` + Postman `Suppliers → Fragrance → Sheet Sync`.
- [ ] `bun run gate` bersih · `bun test src/test/suppliers/` hijau.

## 9. Referensi silang

- **Frontend integration:** [`./frontend-integration.md`](./frontend-integration.md)
- **Sibling non-fragrance (detail mekanik penuh):** [`../../sheet/README.md`](../../sheet/README.md)
- **Parent fragrance:** [`../README.md`](../README.md) · **Root suppliers:** [`../../README.md`](../../README.md)
- **Spec:** `docs/superpowers/specs/2026-07-02-supplier-fragrance-sheet-sync-design.md` · **Plan:** `docs/superpowers/plans/2026-07-02-supplier-fragrance-sheet-sync.md`
- **Skill:** `backend-dev-flow`, `backend-database`, `backend-schema-dto`, `backend-service`, `backend-controller-routes`, `backend-type-safety`, `backend-testing`, `module-documentation`
