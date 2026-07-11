# Inventory Transaction — Frontend Integration (parent)

Modul transaction terdiri dari beberapa sub-modul; setiap sub-modul punya `frontend-integration.md` sendiri yang berisi kontrak BE→FE detail (request/response examples, error mapping, state diagram).

## Sub-modul

- [Transfer · FG FE Integration](./transfer/fg/frontend-integration.md)
- [Transfer · RM FE Integration](./transfer/rm/frontend-integration.md)
- [Issuance FE Integration](./issuance/frontend-integration.md)
- [Count · FG FE Integration](./count/fg/frontend-integration.md) — 🚧 FE belum dibangun (BE ready)
- [Adjustment · RM FE Integration](./adjustment/rm/frontend-integration.md) — 📋 Spec approved · 🚧 BE/FE TBD

## Pattern umum

### Auth

Semua endpoint pakai Bearer PASETO:

```http
Authorization: Bearer <access_token>
```

Token diperoleh via `/auth/login`. Refresh-token rotation via `/auth/refresh` (httpOnly cookie). Tidak ada CSRF (Bearer-only).

### Response envelope

Sukses:

```json
{ "query": { /* optional, kalau list */ }, "status": "success", "data": <T> }
```

Error:

```json
{ "status": "error", "message": "..." }
```

422 validation (Zod) → message berisi detail field error.

### Status code yang dipakai sub-modul transaction

- `200` — read / update / status-change
- `201` — create
- `400` — business rule violated (transisi state invalid, stock insufficient, dst)
- `403` — forbidden (role mismatch, e.g. non-MANAGER on approve/reject)
- `404` — entity tidak ditemukan
- `409` — conflict (active session, stock drift, duplicate)
- `422` — body/query validation gagal

### CSV export

- Content-Type: `text/csv; charset=utf-8`
- Content-Disposition: `attachment; filename=<modul>-export-YYYYMMDD-HHmmss.csv`
- Encoding: UTF-8 dengan BOM (`0xEF 0xBB 0xBF`)
- Line ending: CRLF (`\r\n`)
- Header row di baris pertama (sama dengan kolom import — round-trip ready)

### Doc number format

`<PREFIX>-<YYYYMM>-<NNNN>` (contoh: `FGT-202605-0042`). Barcode: `<PREFIX><12 digit>` (contoh: `FGT000000000042`).
