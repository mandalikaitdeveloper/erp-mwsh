# Rekap Fitur Inventory — ERP Mandalika

**Dibuat:** 2026-06-12  
**Status:** Living document — update saat ada fitur baru

Inventory module adalah **inti pengelolaan stok** ERP. Dibagi 4 domain besar: Master Data, Monitoring, Transaksi, dan Periode.

---

## Domain 1 — Master Data (Catalog)

Siapa pakai: Admin/Operator saat setup awal dan maintenance catalog.

### 1.1 Unit (Satuan)
Satuan ukur shared antara FG dan RM (pcs, kg, liter, dll.). CRUD + soft-delete + FK-guard (tidak bisa hapus jika masih dipakai RM/FG).

**Path:** `GET|POST|PUT|DELETE /api/app/inventory/units`

### 1.2 FG (Finish Good)
Catalog produk jadi. Tiap FG punya size, type, barcode, unit.
- **Size & Type** = lookup master — rename/hapus terpisah, tapi FG juga bisa inline-create saat data entry.
- **Import async** = upload CSV/XLSX → preview → eksekusi background (BullMQ). Mode: skip (jaga existing) atau update (timpa).
- **Sheet sync** = Google Sheets → DB, scheduled/on-demand.

**Flow master FG:**
```
Admin upload CSV → Preview (validasi) → Execute (background) → Done
       atau
Admin isi form manual → Create/Update FG → Tersimpan
```

**Path:** `/api/app/inventory/fg`, `/api/app/inventory/fg/sizes`, `/api/app/inventory/fg/types`, `/api/app/inventory/fg/import`

### 1.3 RM (Raw Material)
Catalog bahan baku. Punya category, supplier, unit, barcode, kurs harga.
- **Category** = lookup CRUD.
- **Supplier** = master pemasok lengkap — CRUD + FK-guard (hard delete, tidak bisa hapus bila dipakai RM).
- **Import async** = identik pattern FG import.
- **Sheet sync** = identik pattern FG sheet.

**Path:** `/api/app/inventory/rm`, `/api/app/inventory/rm/categories`, `/api/app/inventory/rm/suppliers`, `/api/app/inventory/rm/import`

---

## Domain 2 — FG Issuance (Pengeluaran Bulanan)

Siapa pakai: Admin/Accounting, input bulanan untuk kebutuhan **forecasting**.

Bukan ledger stok fisik — ini **catatan berapa FG keluar per channel per bulan** (OFFLINE / ONLINE / B2B / dll.). Input manual atau import CSV.

**Flow:**
```
Admin pilih bulan + FG + channel → Input qty → Simpan
Admin (opsional) → Lock row/periode → Tidak bisa diubah lagi
Forecast engine (Phase 3) → Konsumsi data ini
```

**Cutover:** periode ≤ Juni 2026 hanya ada type `ALL`; periode setelahnya harus per-channel.

**Path:** `/api/app/inventory/fg/issuance`, `/api/app/inventory/fg/issuance/import`

---

## Domain 3 — Monitoring Stock

Siapa pakai: Operator gudang/outlet, Manajer — lihat kondisi stok saat ini.

### 3.1 FG Stock
View stok FG per lokasi (WH FG + Outlet). Bisa adjust langsung (IN/OUT) untuk koreksi cepat — tapi diblok bila ada Count/Adjustment aktif di lokasi itu.

### 3.2 RM Stock
Identik FG Stock, khusus lokasi WH RM. Qty Decimal (bahan baku bisa 0.5 kg dll).

### 3.3 Movement Ledger (FG & RM)
Histori **semua pergerakan stok** — immutable. Tiap transaksi (transfer, count, adjustment, adjust manual) catat satu row. Koreksi tidak hapus row lama — buat row `CORRECTION` baru + link ke row asli.

**Stock import bulk** = upload CSV stok awal per lokasi → preview → eksekusi async.

**Path:** `/api/app/inventory/monitoring/fg/stock`, `/api/app/inventory/monitoring/fg/movement`, `/api/app/inventory/monitoring/rm/stock`, `/api/app/inventory/monitoring/rm/movement`

---

## Domain 4 — Transaksi

Sub-domain transaksional dengan **state machine** dan **lock mutual exclusion**. Satu lokasi tidak bisa punya lebih dari satu transaksi aktif secara bersamaan.

### 4.1 Transfer FG

Perpindahan FG antar lokasi dengan **approval + bukti foto 3 tahap**.

**Rute:**
- WH FG ↔ WH FG (antar gudang)
- WH FG → Outlet (distribusi ke outlet)

**State machine (8 state):**
```
PENDING → APPROVED → SHIPMENT (foto packed)
                   → RECEIVED (tiba)
                   → FULFILLMENT (foto diterima)
                   → COMPLETED / PARTIAL / MISSING / REJECTED
+ CANCELLED (bisa dari mana saja)
```

Tiap item punya `qty_requested` → `qty_packed` → `qty_fulfilled`. REJECTED = terminal (Return module belum ada).

**Path:** `/api/app/inventory/transaction/transfer/fg`

### 4.2 Transfer RM

Identik Transfer FG, khusus WH RM ↔ WH RM. Qty Decimal. Toleransi selisih 0.0001.

**Path:** `/api/app/inventory/transaction/transfer/rm`

### 4.3 Count — Stock Opname FG (Gudang)

Rekonsiliasi stok fisik vs sistem di lokasi **WH FG**. PIC (penanggung jawab) ditunjuk per sesi.

**State machine:**
```
DRAFT → COUNTING (PIC mulai hitung)
     → REVIEW (Manager periksa)
     → APPROVED (commit ke stok) ✓
     + CANCELLED
     + return-for-recount (REVIEW → COUNTING, revisi)
```

Approval **per item**. Lock: saat sesi aktif di suatu lokasi → semua transfer/adjust/import di lokasi itu diblok 409.

**Path:** `/api/app/inventory/transaction/count/fg`

### 4.4 Count — Stock Opname RM (Gudang)

Mirror dari Count FG, untuk WH RM. Qty Decimal.

**Path:** `/api/app/inventory/transaction/count/rm`

### 4.5 Count — Stock Opname Outlet

Count di lokasi **OUTLET** dengan integrasi POS (MOKA). Outlet terus berjualan saat opname.

**State machine:**
```
DRAFT → COUNTING (PIC hitung fisik)
     → RECONCILING (import CSV MOKA → qty_pos_sold)
     → REVIEW (Manager periksa variance)
     → APPROVED (commit delta ke stok) ✓
     + CANCELLED
```

**Formula:** `qty_expected = qty_system_start - qty_pos_sold` → `variance = qty_physical - qty_expected`. POS tidak diblok — yang diblok hanya transfer in/out dan adjust manual.

**Path:** `/api/app/inventory/transaction/count/outlet`

### 4.6 Adjustment — Stock Adjustment (Koreksi Formal)

Koreksi stok formal dengan **approval Manager** dan **nomor dokumen** (ADJ-YYYYMM-NNN). Approval-gated, lebih rigorous dari quick-adjust monitoring.

**State machine:**
```
DRAFT → PENDING (submit) → APPROVED (commit stok) ✓
                         → REJECTED → DRAFT (revisi, revision_count++)
+ CANCELLED (dari DRAFT/PENDING/REJECTED)
```

Stok berubah hanya saat **APPROVED**. **Drift guard** saat approve: cek stok terkini vs `qty_before`. Jika drift → 409, harus revisi.

| Domain | Path | Entity | Qty Type | Status |
|---|---|---|---|---|
| RM | `/api/app/inventory/transaction/adjustment/rm` | RawMaterial | Decimal (maks 2 desimal) | ✅ Live |
| FG (Gudang) | `/api/app/inventory/transaction/adjustment/fg` | FinishGood | Integer | ✅ Live |
| Outlet | `/api/app/inventory/transaction/adjustment/outlet` | FinishGood | Integer | ✅ Live |

---

## Domain 5 — Period Close (Tutup Periode)

Siapa pakai: Admin/Accounting — setiap akhir bulan setelah Stock Opname selesai.

Menutup periode inventori per lokasi per bulan. Sistem **snapshot** (foto) stok semua item di lokasi saat tutup. Snapshot frozen permanen — tidak bisa di-reopen.

**Flow:**
```
Stock Opname APPROVED di lokasi X untuk bulan Y
       ↓
Admin call POST /close (bulan, lokasi)
       ↓
Sistem snapshot qty semua FG/RM di lokasi X → InventoryPeriod + StockSnapshot
       ↓
History period tersedia: GET /:location_id/snapshot?year=&month=
                         GET /:location_id/movements?year=&month=
```

Tutup periode **tidak memblok** transaksi masa depan — snapshot hanya titik waktu.

**Path:** `/api/app/inventory/period`

---

## Lock Mutual Exclusion Matrix

Aturan kritis — satu lokasi tidak bisa punya lebih dari satu operasi aktif:

| Operasi aktif di lokasi | Transfer | Adjust (monitoring) | Count | Adjustment (formal) |
|---|---|---|---|---|
| **Count aktif** | ❌ BLOK | ❌ BLOK | — | ❌ BLOK |
| **Adjustment aktif** | ❌ BLOK | ❌ BLOK | ❌ BLOK | — |
| **Transfer in-progress** | — | ✅ boleh | ❌ BLOK | ❌ BLOK |

---

## Status Implementasi

| Fitur | BE | FE |
|---|---|---|
| Unit, FG, RM, Size, Type, Category, Supplier | ✅ | 🔵 TBD |
| FG/RM Import async | ✅ | 🔵 TBD |
| FG/RM Sheet sync | ✅ | 🔵 TBD |
| FG Issuance + Import | ✅ | 🔵 TBD |
| Monitoring FG/RM Stock + Movement | ✅ | 🔵 TBD |
| FG/RM Stock Import bulk | ✅ | 🔵 TBD |
| Transfer FG + RM | ✅ | 🔵 TBD |
| Count FG + RM | ✅ | 🔵 TBD |
| Count Outlet | ✅ | 🔵 TBD |
| Adjustment RM | ✅ | 🔵 TBD |
| Adjustment FG (Gudang) | ✅ | 🔵 TBD |
| Adjustment Outlet | ✅ | 🔵 TBD |
| Period Close | ✅ BE (design-first) | 🔵 TBD |
