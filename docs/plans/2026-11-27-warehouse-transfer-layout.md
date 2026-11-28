# Plan: warehouse transfer layout

Date: 2026-11-27 · Branch: `refactor/warehouse-detail-layout` (flow §2.0) · Tier: Fast · Job: refactor
Modules: [warehouse/transfer](../modules/warehouse/transfer/README.md)

## Brief

- Goal: the Transfer Stok screens do not follow the screen patterns the Gudang screens now use.
  The list has a two-row tab bar and no table toolbar. The detail shows facts as plain
  "Label: value" text, has no status pill and no section navigation. The forms lay out lines as
  loose grids.
- Expected result: the list is a list report, the detail is an object page with section anchors,
  and the create, edit, prepare, and receive pages are object pages in edit mode with line tables
  (`frontend-design`, Fiori patterns). Data, endpoints, permissions, and status rules stay the same.
- Non-goals: no contract, endpoint, permission, or workflow change. No change to the print output,
  the approval policy card, or the Selisih dialog fields.

## Design

List (`floorplans.md` → List report; reference `features/warehouse/components/index.tsx`): `h1`
"Transfer Stok" + one primary · status tabs in one scrollable row with counts · filter row: search
with icon, `SelectFilter` Jenis / Gudang Asal / Gudang Tujuan, "Atur Ulang" (not "Reset") · toolbar
"Transfer Stok (n)", reload, column settings · columns keep their order, "Selisih terbuka" becomes a
warning pill · empty states with headline and description (DS-G06) · skeleton only on first load.

Detail (`floorplans.md` → Object page; reference `components/layout/object-page.tsx`, PO detail):
`ObjectPageHeader`: back link "Kembali ke Daftar Transfer", title = document number, status pill,
subtitle "Gudang asal → Gudang tujuan · Jenis" · key facts: Dibuat oleh, Tanggal, Dikirim oleh,
Catatan · actions keep today's status and scope rules; the forward action of the status is the one
primary (DRAFT "Ajukan" becomes primary) · section anchors Barang, Penerimaan, Selisih, Riwayat
(only present sections) · quantities through `formatQuantity`, right-aligned.

Forms (`object-and-form.md`): back link + `h1`; group "Informasi Transfer" and group "Barang" with
a column header; a line removal is "Keluarkan" (DS-W: removes an unsaved line), ghost, not solid
destructive; available stock as helper text, not inside the label · Prepare and Receive use a
`Table` with right-aligned numbers and the input in the last column.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| build | T1 | claude:sonnet-5.5 | 75fd74ddd | `bun run --cwd apps/web test:ui src/test/warehouse/transfer` + `tsc` | 0 | list report layout; no lesson |
| build | T2 | claude:sonnet-5.5 | d527c1171 | same | 0 | object page header and sections; no lesson |
| build | T3 | claude:sonnet-5.5 | 26502e2d9 | same | 0 | form, prepare, receive layout, ui.md wireframes; no lesson |
| security | FE | claude:sonnet-5.5 | – | `bun run check:security` | 0 | `docs/reviews/2026-11-27-warehouse-transfer-layout-fe-security.md` |
| T1 | fe | FE | D (UI) | `features/warehouse/transfer/components/transfer-list.tsx`, `transfer-list-table.tsx`, `src/test/warehouse/transfer/**` list tests | `frontend-ui` | `bun run --cwd apps/web test:ui src/test/warehouse/transfer` + `typecheck` | – |
| T2 | fe | FE | D (UI) | `transfer-detail.tsx`, `transfer-detail-sections.tsx`, detail tests | `frontend-ui` | same | – |
| T3 | fe | FE | D (UI) | `transfer-form.tsx`, `transfer-prepare.tsx`, `transfer-receive.tsx`, form tests; `docs/modules/warehouse/transfer/ui.md` wireframes; then `frontend-verify` and the Fast security check; hand-off: the user (merge) | `frontend-ui` | same + web gate, full `test:ui`, `check:security` | T1, T2 |

## Execution Context

- Plan approved: user, 2026-11-27 (Plan stop, flow §5); QA data: one transfer from Draf to Siap Kirim on the dev database (user choice), no send
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline. When the Main executor is not this session, hand the plan mini to that
  executor's session; it runs inline there. A plan mini never goes to the `orchestrator`
- Main executor: claude:sonnet-5.5 (user choice at the Plan stop; an Orca worker session in this worktree)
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

Lessons: no lesson

Verify (run in this session, final code):

- `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate` → exit 0 (conventions 0 error, arch 10 passed, tsc clean, logic 450 files / 4020 tests passed).
- `bun run --cwd apps/web test:ui` → 298 files / 2928 tests passed.
- `bun .agents/skills/frontend-verify/scripts/verify-greps.ts` → no hit.
- After the last commit (hide number spinners): `tsc` clean and `test:ui src/test/warehouse/transfer` 102 tests passed.

Live QA (Orca browser, dev database `flamboyan`, QA account, desktop width):

- List `/warehouse/transfer`: empty state with headline and description, one-row tabs with counts, filter row, toolbar. Fixed: filter width cut the placeholders.
- Form `/warehouse/transfer/new`: back link, groups "Informasi Transfer" and "Barang", column header, "Keluarkan", helper text "Stok tersedia: n". Fixed: group action wrapped under the title; number spinners hid the value.
- Detail at Draf, Packing List, Disiapkan, Menunggu Persetujuan Kirim: header, status pill, facts, anchors, one primary action per status (Ajukan, Siapkan, Ajukan Persetujuan, Setujui). Not fixed: the last column "Selisih" of the Barang table needs a horizontal scroll at 1112 px (the table scrolls inside its card, DS-L05).
- Prepare page: checked in the browser. Receive page: tests only (as the brief says).
- The QA account cannot approve its own preparation (server message "Penyiap barang tidak dapat menyetujui persiapannya sendiri"). The transfer stays at Menunggu Persetujuan Kirim. Siap Kirim was not reached.

QA writes on the dev database `flamboyan` (the user can remove them later):

1. Supply relation: Produksi (`grm-prd`) supplies Kandangan (`grm-kdn`), through Detail Gudang → Jaringan Pasokan → Gudang yang Dipasok. The coordinator relayed the user approval. Table `warehouse_supplies`, one row.
2. Transfer `TRF-202611-00001` (RM, Produksi → Kandangan, A10M-F, 2 Baik), status Menunggu Persetujuan Kirim.

Follow-up fixes (user browser check at 1112 px):

- Detail "Barang" table: the column "Barang" is sticky left and "Selisih" (with "Selesaikan Selisih") is sticky right, with `bg-muted` head, `bg-card` body, and a border. Column order and numbers are unchanged. Screenshot of the detail confirms "SELISIH" visible while "Hilang" scrolls under it.
- List filter row: grid tracks `repeat(auto-fit, minmax(13rem, 1fr))`. Screenshot confirms "Semua Jenis", "Semua Gudang Asal", and "Semua Gudang Tujuan" are fully readable.
- Re-run: `test:ui src/test/warehouse` 21 files / 196 tests, `src/test/reports` pass, web `check` 0 error, `verify-greps` no hit. No database write.

Not done: no Kirim, Catat Penerimaan, Hapus, or Batalkan was clicked. No push.

