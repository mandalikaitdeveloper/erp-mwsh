# FE Integration — Inventory / RM / Sheet Sync

> **FE status (2026-06-06):** ✅ Diimplementasi di `app/src/features/inventory/rm/sheet/` + `components/rm-sheet-{link-button,sync-drawer}.tsx`. Test Vitest+RTL hijau (13/13). Tombol "Sync Sheet" dropdown (Buka Spreadsheet + Sync Issues) terpasang di header `RMList`; per-row "Resync" action ditambah di `columns.tsx` (active mode, disabled bila barcode kosong / sheet sync disabled). Diff FE↔BE schema = 0.

> Kontrak BE→FE untuk 2 endpoint resync. Backend: [`./README.md`](./README.md). Spec: [`../../../../superpowers/specs/2026-06-06-rm-sheet-sync-design.md`](../../../../superpowers/specs/2026-06-06-rm-sheet-sync-design.md).

Sync DB → Google Sheet otomatis terjadi di background pada `create/update/softDelete/restore/hardDelete` RM. **FE tidak perlu** memicu apapun untuk mutasi normal — server side sudah enqueue. FE hanya perlu surface 2 endpoint resync untuk admin/ops bila sheet drift, plus per-row "Resync" untuk recovery 1 RM.

---

## 1. Endpoint summary

| # | Method | Path | Body | Resp (status) | Kegunaan FE |
| :- | :--- | :--- | :--- | :--- | :--- |
| 1 | POST | `/api/app/inventory/rm/sheet/resync/:id` | — | 202 `ResponseEnqueueRMSheetSyncDTO` | tombol "Resync" per-row di RMList table |
| 2 | POST | `/api/app/inventory/rm/sheet/resync-failed` | — | 202 `ResponseResyncFailedRMSheetDTO` | tombol di dropdown "Sync Sheet" → drawer "Sync Issues" |

**Header:** `Authorization: Bearer <accessToken>` (auth gate diwarisi dari `inventory/rm`). Body kosong di kedua endpoint.

---

## 2. Response shapes

```ts
type ResponseEnqueueRMSheetSyncDTO = {
  rawMaterialId: number;
  jobId: string;       // BullMQ job id, fallback "upsert-42" / "delete-42" kalau enqueue return null
  state: "queued";
};

type ResponseResyncFailedRMSheetDTO = {
  enqueued: number;    // berapa job dienqueue ulang
  total: number;       // total unresolved sebelum aksi (cap 1000/call)
};
```

Wrapper standar `ApiResponse.sendSuccess`:

```json
{
  "status": 202,
  "message": "Success",
  "data": { "rawMaterialId": 42, "jobId": "upsert-42", "state": "queued" }
}
```

---

## 3. Error states

| HTTP | Pesan | Penyebab | Yang FE lakukan |
| :--- | :--- | :--- | :--- |
| 400 | `"Validation failed"` | `:id` bukan integer | guard di FE (router param) — seharusnya tidak terjadi |
| 404 | `"Raw material tidak ditemukan"` | RM.id tidak ada di DB | toast error; FE bisa refetch list |
| 503 | `"Sheet sync nonaktif"` | env `RM_SHEET_SYNC_ENABLED=false` | flip `sheetSyncDisabledAtom` → tombol disable + tooltip "Sheet sync nonaktif" |
| 401 / 403 | gate auth | token absen / non-ACTIVE | redirect login / show forbidden |

---

## 4. FE file layout

```
app/src/features/inventory/rm/
  sheet/
    sheet.schema.ts    # Zod mirror BE 1:1 + DTO types
    sheet.service.ts   # resyncOne(id), resyncFailed() via apiFetch
    use.sheet.ts       # useRMSheetSync (mutations + sheetSyncDisabledAtom 503 latch)
  components/
    rm-sheet-link-button.tsx   # tombol/menu-item → buka URL Google Sheet (HTTPS-validated)
    rm-sheet-sync-drawer.tsx   # drawer "Resync semua kegagalan" + display enqueued/total + 503 banner
```

Integrasi di `components/index.tsx` (`RMList`) dan `components/table/columns.tsx` (per-row action).

---

## 5. UX recommendations

- **Resync 1 RM** (`POST /resync/:id`): tombol "Resync" di kolom AKSI row (active mode). Disabled kalau `!row.barcode` (sesuai aturan BE worker), atau `sheet.disabled === true`. Tooltip eksplisit menjelaskan alasan disabled. On 202: toast `"Job dienqueue (jobId: upsert-42)"`.
- **Resync semua failure** (`POST /resync-failed`): tombol "Resync semua kegagalan" di drawer "Sync Issues" (trigger dari header dropdown "Sync Sheet"). Setelah 202: tampilkan `${enqueued}/${total} job dienqueue ulang`. Bila `total=0`: toast `"Tidak ada kegagalan sync"`.
- **Buka Spreadsheet** (link button): URL dari `VITE_GOOGLE_RM_SHEET_URL` env client-side. Validasi HTTPS — non-HTTPS / kosong → button disabled + tooltip "URL Google Sheet belum dikonfigurasi". `target="_blank"` + `rel="noopener noreferrer"`.
- **503 latch**: `sheetSyncDisabledAtom` (Jotai). Diset `true` saat pertama kali dapat 503 dari `resyncOne` atau `resyncFailed`. Kedua tombol header + per-row Resync auto-disabled selama atom true.
- **Tidak ada polling status** — beda dengan RM import. Untuk konfirmasi sheet ter-update, user buka spreadsheet langsung.

---

## 6. Feature flag (rekomendasi)

Belum ada endpoint dedicated. Sementara, FE pakai **503 latch** — sekali dapat 503 dari resync endpoint, atom flip ke disabled untuk sesi tersebut. Alternatif post-launch: tambah info `RM_SHEET_SYNC_ENABLED` ke `/api/app/auth/me` response (catat di [TODO §FE](./TODO.md)).

---

## 7. Gate FE-readiness (§C)

| Endpoint | Spec final (BE) | Test BE hijau | Test FE hijau | Status |
| :-- | :--: | :--: | :--: | :--: |
| `POST /sheet/resync/:id` | ✅ | ✅ | ✅ | 🟢 Ready |
| `POST /sheet/resync-failed` | ✅ | ✅ | ✅ | 🟢 Ready |

> Endpoint **siap dipakai FE** (FE: ✅ done).

---

## 8. Referensi silang

- Backend: [`./README.md`](./README.md) · TODO: [`./TODO.md`](./TODO.md)
- Spec: [`../../../../superpowers/specs/2026-06-06-rm-sheet-sync-design.md`](../../../../superpowers/specs/2026-06-06-rm-sheet-sync-design.md)
- Plan: [`../../../../superpowers/plans/2026-06-06-rm-sheet-sync.md`](../../../../superpowers/plans/2026-06-06-rm-sheet-sync.md)
- Parent: [`../README.md`](../README.md) · FE integration parent: [`../frontend-integration.md`](../frontend-integration.md)
- Sibling FG sheet FE: [`../../fg/sheet/frontend-integration.md`](../../fg/sheet/frontend-integration.md)
- Skill FE: `frontend-dev-flow`, `frontend-schema-dto`, `frontend-service`, `frontend-query-hooks`, `frontend-ui-design`, `frontend-testing`.
