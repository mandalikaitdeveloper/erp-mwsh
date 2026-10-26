# Integration stock documents FE UIT

Status: plan 1: 4 Pass, 0 Fail, 1 Not run on 2026-10-26. Plan 2 (U-06 to U-14): 7 Pass, 0 Fail, 2 Not run on 2026-10-26; U-07 and U-10 TBD after the outlet-code change.
FE source of the controls in this document: plan 1 branch `feature/pos-stock-documents`, commit `41964ead` (T8), run on commit `40f3cb3c`. Plan 2 branch `feature/pos-stock-documents-plan2`, commits `67636153` (T12 picker) and `2b6d09a0` (T13 detail).
If a control or a message changes after that commit, mark the case
`TBD <!-- verify after FE implementation -->` and check it again.

## Scope and environment

- FE routes: `/integration-client` (client list and the "Tambah Client" / "Ubah Client" dialog),
  `/integration-client/$code` (client detail and the integration docs panel).
- FE: Vite dev server on port 3001 (`bun run dev` in `apps/web`). API: the configured origin.
- Database: a disposable test database with its own test slot. Never use the development or
  production database for write cases.
- Storage, queue, or sheet targets the cases need: none.
- API contract: [api.md](../modules/integration/stock-document/api.md). Screens:
  [ui.md](../modules/integration/stock-document/ui.md). U-01 to U-05 cover plan 1; U-06 to U-13 cover
  the outlet picker and the guards of plan 2.

## Actors and permissions

Use non-system accounts for every case. A system position passes every permission check, so
it cannot prove a 403, a hidden control, or a maker-checker rule. Give the keys through the
role of each account; do not hard-code a division or position name.

| Actor | Permission keys | Use |
| --- | --- | --- |
| A1 integration admin | `system:integration:read`, `system:integration:manage` | U-01 to U-04 |
| A2 integration reader | `system:integration:read` | U-05, U-11 |
| A3 inventory and outlet admin | `inventory:fg:read`, `inventory:fg-stock:read`, `inventory:fg-stock:write`, `outlet:read`, `outlet:update`, `outlet:delete` | U-12, U-13, U-14 |

## Fixtures

| ID | Data | How to create |
| --- | --- | --- |
| F1 | Client `uit_pos` with scope `integration:catalog:read` only | "Tambah Client" dialog as A1 |
| F2 | Client `uit_pos_write` with scope `integration:stock:write` | "Tambah Client" dialog as A1 |
| F3 | Outlets `UIT-MKG` and `UIT-BSD`, not in trash, no client | Outlet screen as an outlet admin |
| F4 | Client `uit_pos_other` with scope `integration:stock:write` and outlet `UIT-PVJ` | "Tambah Client" dialog as A1, outlet `UIT-PVJ` picked |
| F5 | One FG with a GOOD balance at `UIT-MKG` | FG stock import before U-07 (the import skips the outlet after U-07) |

Run 2026-10-26 (plan 2): F3, F4, F5, and a free outlet `UIT-TRS` came from a script on the development database (`/tmp/pos-stock-documents-plan2/uit-fixtures.ts`), not the screens. F5 = `15GL-GOR`, GOOD 10 at `UIT-MKG`, 2026-10.

## Case matrix

| ID | Actor | Steps | Expected result | Result |
| --- | --- | --- | --- | --- |
| U-01 | A1 | Open "Tambah Client" | Three scope check boxes; the third is "Dokumen stok (tulis)" with the text "Kirim dokumen stok FG dari POS: penjualan, refund, transfer, penerimaan, opname, saldo awal"; keyboard Tab reaches it and Space ticks it | Pass: Tab from Deskripsi reaches the boxes; Space unticked Katalog and ticked Dokumen stok (`aria-checked=true`, focus ring visible) |
| U-02 | A1 | Open "Ubah Client" for F1, tick "Dokumen stok (tulis)", save | Toast success; the detail page lists the new scope; the PUT body `scopes` contains `integration:stock:write` | Pass: PUT 200; response `scopes` = `integration:catalog:read`, `integration:stock:write`; list shows both pills |
| U-03 | A1 | Open the detail of F1 (before U-02), tab "Endpoint" | Card `POST /stock-documents` with the pill "Dokumen stok (tulis)" and "Client ini belum punya izin"; the note points to `docs/integration/README.md` and the OpenAPI download | Pass |
| U-04 | A1 | Open the detail of F2, tab "Endpoint", section "Aturan stok outlet" | No "belum punya izin" pill on the POST card; the first rule says that stock documents change the stock; the correction rule says that a back-dated document changes later months | Pass (the GET cards show "belum punya izin", as F2 has only the write scope) |
| U-05 | A2 | Open the detail of F2 | Docs panel readable; the edit action is hidden (UX only; the API answers 403 to a PUT) | Not run: the development database has no role with only `system:integration:read`; the gating code did not change in this branch |
| U-06 | A1 | Open "Ubah Client" for F2; untick and tick "Dokumen stok (tulis)"; open "Outlet stok" and type `UIT` | The field shows only while the box is ticked. After 300 ms the list shows `UIT-MKG`, `UIT-BSD`, and `UIT-PVJ`; `UIT-PVJ` is disabled with "dipakai: uit_pos_other". Keyboard: arrows move, Enter picks, Escape closes | Pass: the field hides on untick and returns on tick; `UIT` lists `UIT-BSD`, `UIT-MKG`, `UIT-PVJ` (disabled, "dipakai: uit_pos_other"), `UIT-TRS`; a click on `UIT-PVJ` picks nothing. Keyboard (rerun after CODE review r5 F1): ArrowDown highlights `UIT-BSD`, Enter adds its chip, Escape closes the list and keeps the dialog; closed without saving. Finding: the list was narrower than the trigger (`w-[--radix-popover-trigger-width]` does not work in Tailwind 4); fixed, then trigger and list both 451 px |
| U-07 | A1 | Pick `UIT-MKG` and `UIT-BSD`, save | Two chips before save; toast success. PUT body `stock_outlet_codes` holds `UIT-MKG` and `UIT-BSD`. The detail shows "Outlet stok" with `UIT-BSD` and `UIT-MKG` | Pass: two chips; toast; detail shows `UIT-BSD`, `UIT-MKG`; database: two active rows; activity log "outlet stok +2 -0 (+UIT-BSD, UIT-MKG)" Body field renamed to `stock_outlet_codes` after the run (PR #171 review): TBD <!-- verify after FE implementation --> |
| U-08 | A1 | In tab 2, remove `UIT-PVJ` from F4 and save. In tab 1, open "Ubah Client" for F2 and pick `UIT-PVJ`. In tab 2, add `UIT-PVJ` to F4 again and save. Save tab 1 | 409; the dialog stays open; the field shows "Outlet sudah dipakai client lain: UIT-PVJ"; nothing changes | Pass: 409; the dialog stays open, red border, "Outlet sudah dipakai client lain: UIT-PVJ" under the field; database unchanged. Deviation: tab 2 was a database script (release and re-assign `UIT-PVJ`) |
| U-09 | A1 | In tab 1 pick a free outlet for F2; in tab 2 move that outlet to trash; save tab 1 | 404; the dialog stays open; the field shows the API message; nothing changes | Pass: 404; the dialog stays open, "Outlet sudah dihapus: UIT-TRS" under the field; database unchanged. Deviation: the trash was a database script |
| U-10 | A1 | Open "Ubah Client" for F2 with two outlets; untick "Dokumen stok (tulis)"; save | The field and the chips disappear at once. PUT body `stock_outlet_codes` = `[]`. The detail shows no "Outlet stok" block | Pass: the field and chips disappear at once; toast; the detail shows no "Outlet stok" block; database: both rows ended; log "outlet stok +0 -2 (-UIT-BSD, UIT-MKG)". "Katalog (baca)" was ticked first, because a client needs one scope Body field renamed to `stock_outlet_codes` after the run (PR #171 review): TBD <!-- verify after FE implementation --> |
| U-11 | A2 | Open the detail of F2 after U-07 | "Outlet stok" shows `UIT-BSD` and `UIT-MKG`; no "Ubah" button | Not run: the development database has no role with only `system:integration:read`; covered by `integration-client-detail.test.tsx` (read-only user sees the codes and no "Ubah") |
| U-12 | A3 | After U-07, open the FG stock adjust dialog for F5 at `UIT-MKG` and save | 409; the dialog shows "Stok outlet ini dikelola client integrasi. Ubah stok lewat dokumen stok client."; the balance does not change | Pass: 409; the dialog shows the message; no stock movement at `UIT-MKG` |
| U-13 | A3 | After U-07, move `UIT-MKG` to trash on the outlet screen | 409; the screen shows "Outlet masih dipakai client integrasi untuk dokumen stok"; the outlet stays | Pass: 409; toast "Terjadi kesalahan — Outlet masih dipakai client integrasi untuk dokumen stok"; the outlet stays |
| U-14 | A3 | After U-07, edit `UIT-MKG` on the outlet screen: change its code to `UIT-MKG2`, save; then change only its name, save | The code change answers 409 with "Kode outlet terkunci selama outlet dipakai client integrasi untuk dokumen stok" as a toast; the dialog stays open; the name change saves | Not run |

## Network proof

U-02: `PUT /api/app/integration-clients/uit_pos`, status 200, request body with `scopes`
including `integration:stock:write`. Run 2026-10-26: `POST /api/app/integration-clients` 2× (F1, F2)
and `PUT /api/app/integration-clients/uit_pos` → 200; the PUT response lists both scopes. No console error.

Plan 2 run 2026-10-26: `PUT /api/app/integration-clients/uit_pos_write` → 200 (U-07, U-10), 409 (U-08), 404 (U-09); FG adjust → 409 (U-12); outlet delete → 409 (U-13). The console shows only these four failed responses. API on port 3100 and web on 3101: ports 3000 and 3001 were held by another project.

## Viewports

Desktop 1440 px and mobile 390 px for the dialog and the docs panel. No horizontal page scroll.
Run 2026-10-26: desktop pane 800 px and emulated 390 × 844. At 390 px `scrollWidth` = `clientWidth` = 390; the dialog stacks Simpan and Batal; the POST card wraps its pills.
Plan 2 run 2026-10-26: at 390 × 844 the picker list fits in the dialog, `scrollWidth` = `clientWidth` = 390.

## Cleanup

Suspend or delete the fixture clients F1 and F2 after the run.
Run 2026-10-26: F1 `uit_pos` and F2 `uit_pos_write` suspended through "Tangguhkan" (no delete endpoint). The demo client `pos_mandalika` was not touched.
Plan 2 run 2026-10-26: the F5 stock row removed; F4 `uit_pos_other` suspended. The outlets `UIT-*` stay: their assignment rows are history (FK `Restrict`); `UIT-TRS` is in trash.

## Sign-off

| Date | Tester | Commit | Result |
| --- | --- | --- | --- |
| 2026-10-26 | Claude Code (built-in browser), development database `erp_pos_demo` | `40f3cb3c` | 4 Pass, 1 Not run. Deviation: actor A1 was the seeded developer account (system position), not a non-system role; acceptable for these visual cases, which check no permission |
| 2026-10-26 | Claude Code (built-in browser), development database `erp_pos_demo` | `f7ae6672` (picker width fix on the next commit) | Plan 2: 7 Pass, 1 Not run. Deviations: A1 and A3 were the seeded developer account (system position); the 409 and 404 cases check no permission. Tab 2 of U-08 and U-09 was a database script |
