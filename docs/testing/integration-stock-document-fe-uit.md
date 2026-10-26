# Integration stock documents FE UIT

Status: not run.
FE source of the controls in this document: branch `feature/pos-stock-documents`, commit `41964ead` (T8).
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
| U-01 | A1 | Open "Tambah Client" | Three scope check boxes; the third is "Dokumen stok (tulis)" with the text "Kirim dokumen stok FG dari POS: penjualan, refund, transfer, penerimaan, opname, saldo awal"; keyboard Tab reaches it and Space ticks it | Not run |
| U-02 | A1 | Open "Ubah Client" for F1, tick "Dokumen stok (tulis)", save | Toast success; the detail page lists the new scope; the PUT body `scopes` contains `integration:stock:write` | Not run |
| U-03 | A1 | Open the detail of F1 (before U-02), tab "Endpoint" | Card `POST /stock-documents` with the pill "Dokumen stok (tulis)" and "Client ini belum punya izin"; the note points to `docs/integration/README.md` and the OpenAPI download | Not run |
| U-04 | A1 | Open the detail of F2, tab "Endpoint", section "Aturan stok outlet" | No "belum punya izin" pill on the POST card; the first rule says that stock documents change the stock; the correction rule says that a back-dated document changes later months | Not run |
| U-05 | A2 | Open the detail of F2 | Docs panel readable; the edit action is hidden (UX only; the API answers 403 to a PUT) | Not run |

## Network proof

U-02: `PUT /api/app/integration-clients/uit_pos`, status 200, request body with `scopes`
including `integration:stock:write`.

## Viewports

Desktop 1440 px and mobile 390 px for the dialog and the docs panel. No horizontal page scroll.

## Cleanup

Suspend or delete the fixture clients F1 and F2 after the run.

## Sign-off

| Date | Tester | Commit | Result |
| --- | --- | --- | --- |
