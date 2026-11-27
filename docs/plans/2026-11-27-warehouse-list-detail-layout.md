# Plan: warehouse list and detail layout

Date: 2026-11-27 · Branch: `refactor/warehouse-detail-layout` (flow §2.0) · Tier: Fast · Job: refactor
Modules: [warehouse](../modules/warehouse/supply/README.md)

## Brief

- Goal: the Gudang list and the Gudang detail are hard to read. The detail stacks five cards
  with no navigation, and the list shows low-value facts in cards.
- Expected result: the list is a list report and the detail is an object page with tabs, as
  `frontend-design` (Fiori patterns) defines them. Data, endpoints, and permissions stay the same.
- Non-goals: no contract, endpoint, permission, or form-field change. The Transfer and Stock
  Opname screens stay as they are.

## Design

List (`floorplans.md` → List report; reference `features/inventory/fg/components/index.tsx`):
title "Gudang" + one primary "Tambah Gudang" · view tabs "Aktif | Sampah" · filter row: search,
Tipe, Peran Stok (the hook already has `stockRoleFilter`), "Atur Ulang" only while a filter is
active · toolbar: "Gudang (n)", reload, column settings; Trash: "Kosongkan Sampah" only ·
`DataTable` paged (mode 1, as today): Gudang (name bold + slug, link) · Tipe · Peran Stok ·
Alamat · Diperbarui · row menu "Pilih aksi" (Edit Gudang, separator, Hapus Gudang); Trash: direct
"Pulihkan" · four empty texts (DS-G06). Coordinates leave the list.

Detail (`floorplans.md` → Object page): back link · title + status pill · actions "Ubah" and a
menu with "Hapus" (Trash: "Pulihkan") · key facts: Tipe, Peran Stok, Toleransi SO (+ "Ubah"),
Jaringan Pasokan count · tabs in the URL (`?tab=`): Stok (default) · Transfer Stok (n) ·
Jaringan Pasokan (Dipasok dari → Gudang ini → Gudang yang Dipasok + Outlet yang Disuplai) ·
Informasi (Alamat, Koordinat, Dibuat, Diperbarui). Tabs follow today's visibility rules. One
term "Sampah" (DS-W01); stock sub-tabs use `WAREHOUSE_TYPE_LABELS`.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | FE | D (route + UI) | `app/(application)/warehouse/$slug/index.tsx`, `features/warehouse/components/detail*.tsx`, `features/warehouse/components/warehouse-supply-section.tsx`, `features/warehouse/transfer/components/warehouse-transfer-section.tsx`, `features/warehouse/stock/components/stock-section.tsx`, `docs/modules/warehouse/supply/ui.md` | `frontend-ui` | `bun run --cwd apps/web test:ui src/test/warehouse` + `bun run --cwd apps/web typecheck` | – |
| T2 | fe | FE | D (UI) | `features/warehouse/components/index.tsx`, `features/warehouse/components/warehouse-card-grid.tsx` → `table/columns.tsx` + `row-actions.tsx`, `src/test/warehouse/components/warehouse-list.test.tsx` | `frontend-ui` | `bun run --cwd apps/web test:ui src/test/warehouse/components` + `typecheck` | – |
| T3 | fe | FE | verify | – | `frontend-verify` | web gate, `test:ui`, Fast security check; hand-off: the user (merge) | T1, T2 |

## Execution Context

- Plan approved: user, 2026-11-27 (Plan stop, flow §5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline. When the Main executor is not this session, hand the plan mini to that
  executor's session; it runs inline there. A plan mini never goes to the `orchestrator`
- Main executor: claude:opus-5.5
- Code reviewer: none (Fast refactor)
- Review cap: –
- Finish: stop before push
- Team mode: solo
- Positions: SA=n/a; ARC=Mikael Aditya N; BE=n/a; FE=Mikael Aditya N; QA=n/a

## Ledger

Format: `docs/ai-development-flow.md` §7. Each position adds a `self-review <code>` row before
its hand-off.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|

## Record

QA report: n/a — Fast refactor, presentation only

Lessons: none — pending
