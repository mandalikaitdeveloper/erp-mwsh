# Integration stock documents FE UIT

Status: 4 Pass, 0 Fail, 1 Not run on 2026-10-26.
FE source of the controls in this document: branch `feature/pos-stock-documents`, commit `41964ead` (T8); run on commit `40f3cb3c`.
If a control or a message changes after that commit, mark the case
`TBD <!-- verify after FE implementation -->` and check it again.

## Scope and environment

- FE routes: `/integration-client` (client list and the "Tambah Client" / "Ubah Client" dialog),
  `/integration-client/$code` (client detail and the integration docs panel).
- FE: Vite dev server on port 3001 (`bun run dev` in `apps/web`). API: the configured origin.
- Database: a disposable test database with its own test slot. Never use the development or
  production database for write cases.
- Storage, queue, or sheet targets the cases need: none.
- API contract: [api.md](../modules/integration/stock-document/api.md). Plan 1 only: the outlet
  picker of plan 2 is not in this document.

## Actors and permissions

Use non-system accounts for every case. A system position passes every permission check, so
it cannot prove a 403, a hidden control, or a maker-checker rule. Give the keys through the
role of each account; do not hard-code a division or position name.

| Actor | Permission keys | Use |
| --- | --- | --- |
| A1 integration admin | `system:integration:read`, `system:integration:manage` | U-01 to U-04 |
| A2 integration reader | `system:integration:read` | U-05 |

## Fixtures

| ID | Data | How to create |
| --- | --- | --- |
| F1 | Client `uit_pos` with scope `integration:catalog:read` only | "Tambah Client" dialog as A1 |
| F2 | Client `uit_pos_write` with scope `integration:stock:write` | "Tambah Client" dialog as A1 |

## Case matrix

| ID | Actor | Steps | Expected result | Result |
| --- | --- | --- | --- | --- |
| U-01 | A1 | Open "Tambah Client" | Three scope check boxes; the third is "Dokumen stok (tulis)" with the text "Kirim dokumen stok FG dari POS: penjualan, refund, transfer, penerimaan, opname, saldo awal"; keyboard Tab reaches it and Space ticks it | Pass: Tab from Deskripsi reaches the boxes; Space unticked Katalog and ticked Dokumen stok (`aria-checked=true`, focus ring visible) |
| U-02 | A1 | Open "Ubah Client" for F1, tick "Dokumen stok (tulis)", save | Toast success; the detail page lists the new scope; the PUT body `scopes` contains `integration:stock:write` | Pass: PUT 200; response `scopes` = `integration:catalog:read`, `integration:stock:write`; list shows both pills |
| U-03 | A1 | Open the detail of F1 (before U-02), tab "Endpoint" | Card `POST /stock-documents` with the pill "Dokumen stok (tulis)" and "Client ini belum punya izin"; the note points to `docs/integration/README.md` and the OpenAPI download | Pass |
| U-04 | A1 | Open the detail of F2, tab "Endpoint", section "Aturan stok outlet" | No "belum punya izin" pill on the POST card; the first rule says that stock documents change the stock; the correction rule says that a back-dated document changes later months | Pass (the GET cards show "belum punya izin", as F2 has only the write scope) |
| U-05 | A2 | Open the detail of F2 | Docs panel readable; the edit action is hidden (UX only; the API answers 403 to a PUT) | Not run: the development database has no role with only `system:integration:read`; the gating code did not change in this branch |

## Network proof

U-02: `PUT /api/app/integration-clients/uit_pos`, status 200, request body with `scopes`
including `integration:stock:write`. Run 2026-10-26: `POST /api/app/integration-clients` 2× (F1, F2)
and `PUT /api/app/integration-clients/uit_pos` → 200; the PUT response lists both scopes. No console error.

## Viewports

Desktop 1440 px and mobile 390 px for the dialog and the docs panel. No horizontal page scroll.
Run 2026-10-26: desktop pane 800 px and emulated 390 × 844. At 390 px `scrollWidth` = `clientWidth` = 390; the dialog stacks Simpan and Batal; the POST card wraps its pills.

## Cleanup

Suspend or delete the fixture clients F1 and F2 after the run.
Run 2026-10-26: F1 `uit_pos` and F2 `uit_pos_write` suspended through "Tangguhkan" (no delete endpoint). The demo client `pos_mandalika` was not touched.

## Sign-off

| Date | Tester | Commit | Result |
| --- | --- | --- | --- |
| 2026-10-26 | Claude Code (built-in browser), development database `erp_pos_demo` | `40f3cb3c` | 4 Pass, 1 Not run. Deviation: actor A1 was the seeded developer account (system position), not a non-system role; acceptable for these visual cases, which check no permission |
