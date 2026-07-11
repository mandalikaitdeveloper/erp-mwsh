# FE Integration — Inventory / FG / Sheet Sync

> **FE status (2026-06-04):** ✅ Diimplementasi di `app/src/features/inventory/fg/sheet/` + `components/fg-sheet-{link-button,sync-drawer}.tsx`. Test Vitest+RTL hijau. Tombol "Sheet" + drawer "Sync Issues" terpasang di header `FGList`; context-menu row punya item "Resync". Diff FE↔BE schema = 0.

> Kontrak BE→FE untuk 2 endpoint resync. Backend: [`./README.md`](./README.md). Spec: [`../../../../superpowers/specs/2026-06-04-fg-sheet-sync-design.md`](../../../../superpowers/specs/2026-06-04-fg-sheet-sync-design.md).
> **Status:** ✅ Endpoint BE siap dipakai. FE menyusul.

Sync DB → Google Sheet otomatis terjadi di background pada `create/update/softDelete/restore/hardDelete` FG. **FE tidak perlu** memicu apapun untuk mutasi normal — server side sudah enqueue. FE hanya perlu surface 2 endpoint resync untuk admin/ops bila sheet drift.

---

## 1. Endpoint summary

| # | Method | Path | Body | Resp (status) | Kegunaan FE |
| :- | :--- | :--- | :--- | :--- | :--- |
| 1 | POST | `/api/app/inventory/fg/sheet/resync/:id` | — | 202 `ResponseEnqueueFGSheetSyncDTO` | tombol "Resync ke Sheet" di row context menu FG |
| 2 | POST | `/api/app/inventory/fg/sheet/resync-failed` | — | 202 `ResponseResyncFailedFGSheetDTO` | tombol "Resync semua kegagalan" di admin panel |

**Header:** `Authorization: Bearer <accessToken>` (auth gate diwarisi dari `inventory/fg`). Body kosong di kedua endpoint.

---

## 2. Response shapes

```ts
type ResponseEnqueueFGSheetSyncDTO = {
  fgId: number;
  jobId: string;       // "upsert:42" atau "delete:42"
  state: "queued";
};

type ResponseResyncFailedFGSheetDTO = {
  enqueued: number;    // berapa job dienqueue ulang
  total: number;       // total unresolved sebelum aksi (cap 1000/call)
};
```

Wrapper standar `ApiResponse.sendSuccess`:

```json
{
  "status": 202,
  "message": "Success",
  "data": { "fgId": 42, "jobId": "upsert:42", "state": "queued" }
}
```

---

## 3. Error states

| HTTP | Pesan | Penyebab | Yang FE lakukan |
| :--- | :--- | :--- | :--- |
| 400 | `"Validation failed"` | `:id` bukan integer | guard di FE (router param) — seharusnya tidak terjadi |
| 404 | `"Finish Goods tidak ditemukan"` | FG.id tidak ada di DB | toast error; FE bisa refetch list |
| 503 | `"Sheet sync nonaktif"` | env `FG_SHEET_SYNC_ENABLED=false` | tombol resync **harus disabled** & beri tooltip "Sync sheet nonaktif" — query feature flag (lihat §5) |
| 401 / 403 | gate auth | token absen / non-ACTIVE | redirect login / show forbidden |

---

## 4. UX recommendations

- **Resync 1 FG** (`POST /resync/:id`): tampilkan di context menu row FG (3-dot) sebagai item **"Resync ke Sheet"**. Konfirmasi singkat (modal Yes/No) karena ini aksi admin. On 202: toast `"Job sync dienqueue (jobId: upsert:42)"`. Tidak ada polling lanjutan — sheet update eventual.
- **Resync semua failure** (`POST /resync-failed`): tombol di settings/admin panel "Sync issues". Setelah 202: tampilkan `${enqueued}/${total} dienqueue ulang`. Bila `total=0`: toast `"Tidak ada kegagalan sync"`.
- **Disable state**: bila pernah dapat 503, simpan flag client-side untuk disable kedua tombol sampai user refresh / hit feature-flag endpoint lagi.
- **Tidak ada polling status** — beda dengan FG import. Untuk konfirmasi sheet ter-update, user buka spreadsheet langsung. Bila FE butuh verifikasi, tunggu sampai endpoint `GET /sheet/failures` ditambah (di-defer; lihat README §1 Out of scope).

---

## 5. Feature flag (rekomendasi)

Belum ada endpoint dedicated. Sementara, FE bisa **probe** dengan single dry-call `POST /resync/<id_FG_apapun>` lalu interpretasi response 503 → disabled. Atau: tambah info `FG_SHEET_SYNC_ENABLED` ke `/api/app/auth/me` response saat fase BE-6 (catat di [TODO §FE](./TODO.md)).

---

## 6. Gate FE-readiness (§C)

| Endpoint | Spec final (BE) | Test BE hijau | Postman ready | Status |
| :-- | :--: | :--: | :--: | :--: |
| `POST /sheet/resync/:id` | ✅ | ✅ | ✅ | 🟢 Ready |
| `POST /sheet/resync-failed` | ✅ | ✅ | ✅ | 🟢 Ready |

> Endpoint **siap dipakai FE** (FE: ✅ done).

---

## 7. Referensi silang

- Backend: [`./README.md`](./README.md) · TODO: [`./TODO.md`](./TODO.md)
- Spec: [`../../../../superpowers/specs/2026-06-04-fg-sheet-sync-design.md`](../../../../superpowers/specs/2026-06-04-fg-sheet-sync-design.md)
- Parent: [`../README.md`](../README.md) · FE integration parent: [`../frontend-integration.md`](../frontend-integration.md)
- Skill FE: `frontend-dev-flow`, `frontend-ui-design`.
