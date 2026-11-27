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

Verify on `ca38c33dc` and later (frontend-verify, 2026-11-27):

- `bun run --cwd apps/web gate` → conventions 0 error (2 warn in untouched files), arch 10/10, `tsc` clean, logic 4020/4020.
- `bun run --cwd apps/web test:ui` → 298 files, 2921/2921 passed.
- `bun run --cwd apps/web build` → built; `routeTree.gen.ts` unchanged.
- `verify-greps.ts` → no hit (6a–6i, 1110 added lines).
- `check:security` → `security-quality: PASS (22 changed files, 1 security scope(s))`; evidence
  `docs/reviews/2026-11-27-warehouse-list-detail-layout-fe-security.md`, no finding.
- Browser verification (user said yes, 2026-11-27): Orca browser, web `:3011` + API `:3010` on the
  shared dev database, read-only. Account `qa-warehouse@flamboyan.local` on the `developer` role
  (system position, created on the user's request); it proves layout, not permission cases (L054).
  Checked at about 1100 px and 390 px: Daftar Aktif, Daftar Sampah, Detail tabs Stok, Transfer Stok,
  Jaringan Pasokan, Informasi. Page width 390/390 at 390 px (no page-level horizontal scroll).
- Live QA findings, fixed in `fix(warehouse): live QA layout fixes`: (1) the AKSI column with
  "Pulihkan" sat outside the visible table at about 1100 px → pin `name` left and `actions` right;
  (2) the Stok and Transfer Stok cards had double top padding → `gap-0 py-0` on the card;
  (3) outlet names were truncated in Jaringan Pasokan → wrap them. Retest screenshots confirm all three.
- Live QA round 2 (2026-11-27). Phone (iPhone 15 emulation, stopped early on the user's request):
  (4) the Stok filters were content-wide because `CardHeader` has `items-start` → `items-stretch`;
  (5) the active detail tab "Informasi" was cut at the right edge → the tab row wraps. Desktop: filter
  Peran Stok (URL `stock_role`), sort by GUDANG (URL `sortBy=name`), row menu → Ubah Gudang dialog
  (closed, no save), Hapus confirm (Batal, no delete), Detail QC (no Transfer Stok tab, no
  Toleransi SO), Detail Produksi (HOLD column, Ubah Toleransi and Ubah Gudang Pemasok dialogs closed
  without save), reload keeps `?tab=network`, back link → Daftar Gudang. (6) The Warehouse form
  dialog said "Edit Gudang" and "UPDATE" → "Ubah Gudang" / "Gudang Baru" and "Simpan" / "Tambah".
  Not changed: below 768 px `DataTable` turns off column pins for every list (`use-column-pinning.ts`);
  the stock column "UPDATE TERAKHIR" matches the outlet stock tables and stays for one cross-module change.

Notes: T1 wrote `warehouse-detail-tabs.ts` before its logic test (the test passed on its first run).
The first full `test:ui` run found `src/test/reports/master-trash-tools.test.tsx`, which still asserted
the old Gudang Trash buttons; the Gudang case moved to its own test of the new layout.

QA report: n/a — Fast refactor, presentation only

Lessons: L329 (flex-col CardHeader needs items-stretch; Card padding). L074 already covers the shared test that the scoped run missed.
