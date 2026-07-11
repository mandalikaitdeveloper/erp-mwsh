# Inventory / Monitoring — Frontend Integration (Module Level)

**Module-level doc (tipis).** Konvensi se-modul + path mirror table + index per-scope. Kontrak per-scope lengkap (schema mirror, service, hooks, flow) ditulis di tiap `<scope>/frontend-integration.md`. **Tidak duplikasi** Zod/service/hook full code di sini.

**Backend module path**: `api/src/modules/application/inventory/monitoring/`
**FE feature path**: `app/src/features/inventory/monitoring/`
**Base path**: `/api/app/inventory/monitoring`
**Status FE**: 🚧 TBD — semua sub-scope FE belum dibuat (BE 100% selesai).

> Monitoring = grouping routing untuk sub-modul stock (FG + RM). Tidak ada endpoint di level `/monitoring`; semua fitur live di sub-scope (`fg/{stock, movement, stock/import}` + `rm/{stock, movement, stock/import}`).

---

## Konvensi se-modul (FE)

| Aspek | Aturan |
| :--- | :--- |
| **queryKey root** | `["inventory.monitoring.<side>.<feature>", ...]` — `<side>` ∈ `{fg, rm}`, `<feature>` ∈ `{stock, movement, "stock.import"}`. Contoh: `["inventory.monitoring.fg.stock"]`, `["inventory.monitoring.rm.movement"]`, `["inventory.monitoring.fg.stock.import","preview", id]`. |
| **Auth** | PASETO Bearer (`Authorization: Bearer <accessToken>`). 401 → refresh sekali (interceptor global). Tidak ada CSRF. Lihat [`../../../AUTH.md`](../../../AUTH.md). |
| **Response envelope** | `{ status: "success", data, requestId, ... }` — pakai `apiFetch` helper yang sudah unwrap `.data`. Lihat [`../../../CONVENTIONS.md`](../../../CONVENTIONS.md). |
| **Error envelope** | `{ status: "error", message, code?, requestId }` — toast `message`, treat `404 Not Found` sebagai recoverable di hook delete. Lihat [`../../../ERROR_HANDLING.md`](../../../ERROR_HANDLING.md). |
| **Decimal qty (RM)** | RM `qty` di BE = `Decimal(18,2)`, di JSON jadi `number` JS (verify saat impl — bisa string). FE formatter: 2 desimal, lokal `id-ID`. |
| **Negative qty allowed (FG)** | `FGStock.qty` boleh < 0 (oversold flag). FE wajib badge "oversold" bila `qty < 0`. RM tidak; tapi BE tidak block — UI defensive. |
| **Lokasi enum** | FG stock/movement/import → WH FG (kind=WAREHOUSE+FINISH_GOODS) OR OUTLET. RM → WH RM only. Pre-filter dropdown lokasi di FE; backend tetap validate. |
| **Import wizard** | Sub-scope `stock/import` pakai wizard 4-step (upload→preview→pilih lokasi→execute+poll). Deviasi dari 5-split standar — lihat per-scope hook doc. |
| **Polling status** | Job status import refetch 2s sampai `state ∈ {completed, failed}`. Tab dengan polling aktif harus pause saat user pindah tab (gunakan `useDocumentVisibility` atau equivalent). |

---

## Path mirror table

| Scope | Backend | Frontend (rencana) | Status FE |
| :--- | :--- | :--- | :---: |
| FG Stock | `inventory/monitoring/fg/stock/` | `inventory/monitoring/fg/stock/` | 🚧 TBD |
| FG Movement | `inventory/monitoring/fg/movement/` | `inventory/monitoring/fg/movement/` | 🚧 TBD |
| FG Stock Import | `inventory/monitoring/fg/stock/import/` | `inventory/monitoring/fg/stock/import/` | 🚧 TBD |
| RM Stock | `inventory/monitoring/rm/stock/` | `inventory/monitoring/rm/stock/` | 🚧 TBD |
| RM Movement | `inventory/monitoring/rm/movement/` | `inventory/monitoring/rm/movement/` | 🚧 TBD |
| RM Stock Import | `inventory/monitoring/rm/stock/import/` | `inventory/monitoring/rm/stock/import/` | 🚧 TBD |

---

## Index per-scope

> FG Stock + FG Movement saat ini didokumentasikan **monolithic** di [`./fg/README.md`](./fg/README.md) + [`./fg/frontend-integration.md`](./fg/frontend-integration.md) (tabel Scope & Fitur cover keduanya). RM identik di [`./rm/README.md`](./rm/README.md) + [`./rm/frontend-integration.md`](./rm/frontend-integration.md). Sub-scope `stock/import` punya doc terpisah karena pola async wizard berbeda dari CRUD biasa.

### FG side

| Sub-scope | BE doc | FE kontrak | Integration-ready |
| :--- | :--- | :--- | :---: |
| Stock (list/summary/adjust) | [`./fg/README.md`](./fg/README.md) §1-3 | [`./fg/frontend-integration.md`](./fg/frontend-integration.md) | 🚧 FE TBD |
| Movement (list/correct) | [`./fg/README.md`](./fg/README.md) §1, §3.6 | [`./fg/frontend-integration.md`](./fg/frontend-integration.md) | 🚧 FE TBD |
| **Stock Import** (preview/execute/status) | [`./fg/stock/import/README.md`](./fg/stock/import/README.md) | [`./fg/stock/import/frontend-integration.md`](./fg/stock/import/frontend-integration.md) | 🚧 FE TBD |

### RM side

| Sub-scope | BE doc | FE kontrak | Integration-ready |
| :--- | :--- | :--- | :---: |
| Stock (list/summary/adjust) | [`./rm/README.md`](./rm/README.md) §1-3 | [`./rm/frontend-integration.md`](./rm/frontend-integration.md) | 🚧 FE TBD |
| Movement (list/correct) | [`./rm/README.md`](./rm/README.md) §1 | [`./rm/frontend-integration.md`](./rm/frontend-integration.md) | 🚧 FE TBD |
| **Stock Import** (preview/execute/status) | [`./rm/stock/import/README.md`](./rm/stock/import/README.md) | [`./rm/stock/import/frontend-integration.md`](./rm/stock/import/frontend-integration.md) | 🚧 FE TBD |

---

## Integration-ready gate (§C DoD)

Setiap endpoint baru → cek 5 kriteria DoD: (1) terdokumentasi di per-scope FE doc · (2) diff FE schema vs BE Zod = 0 · (3) parse test response asli lolos `safeParse()` · (4) opsional MSW mock · (5) entry Postman ada. Detail kriteria di skill `module-documentation`. Status per endpoint dievaluasi di table per-scope di `frontend-integration.md` tiap sub-scope.

---

## Referensi

- Module index: [`./README.md`](./README.md)
- Konvensi global: [`../../../CONVENTIONS.md`](../../../CONVENTIONS.md) · [`../../../ERROR_HANDLING.md`](../../../ERROR_HANDLING.md) · [`../../../AUTH.md`](../../../AUTH.md) · [`../../../DATABASE.md`](../../../DATABASE.md)
- Modul lain: [`../fg/README.md`](../fg/README.md) (master FG) · [`../rm/README.md`](../rm/README.md) (master RM) · [`../../outlet/README.md`](../../outlet/README.md) · [`../../warehouse/README.md`](../../warehouse/README.md)
- Spec: [`../../../superpowers/specs/2026-05-29-stock-fg-rm-monitoring-mvp-design.md`](../../../superpowers/specs/2026-05-29-stock-fg-rm-monitoring-mvp-design.md) · [`../../../superpowers/specs/2026-05-29-fg-rm-stock-import-design.md`](../../../superpowers/specs/2026-05-29-fg-rm-stock-import-design.md)
