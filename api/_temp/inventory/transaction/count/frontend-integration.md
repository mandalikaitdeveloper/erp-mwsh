# Inventory Transaction · Count — Frontend Integration (parent)

Modul Count = stock opname workflow. Per-entity scope di-document di `<scope>/frontend-integration.md` masing-masing.

## Sub-scope

- [Count · FG FE Integration](./fg/frontend-integration.md) — ✅ BE ready · 🚧 FE belum dibangun

## Pattern umum (Count)

Konvensi global → [Inventory Transaction parent FE doc](../frontend-integration.md). Yang spesifik untuk Count:

### State machine

```
DRAFT → COUNTING → REVIEW → APPROVED
   │       │         │          │
   └─→ CANCELLED ←───┘          │
                                ▼ reopen() (DEVELOPER only)
                          (back to COUNTING)
```

FE perlu render state-aware UI:
- DRAFT → tombol "Start Counting" + read-only items list
- COUNTING → input qty_physical per item + "Add Row" + "Submit"
- REVIEW → admin actions: per-item approve/reject + bulk "Approve All"
- APPROVED → read-only + tombol "Reopen" (DEVELOPER only) + "Export CSV"
- CANCELLED → read-only

### Lock UX

Lokasi yang sedang opname akan menolak Transfer FG (source/dest) dengan 409. FE harus surface ini secara informatif (notification dengan link ke session opname yang aktif).

### Line-by-line approval

`POST /approve-all` baru bisa dipanggil saat **semua** items status=APPROVED. FE harus validasi di UI sebelum mengaktifkan tombol Approve All (kalau ada COUNTED/REJECTED tersisa, BE return 400 dengan jumlah).

### Reopen (admin only)

Endpoint `POST /:id/reopen` digate dengan `requireRole("DEVELOPER")`. FE harus hide tombol untuk non-admin (atau show + handle 403 dengan toast).
