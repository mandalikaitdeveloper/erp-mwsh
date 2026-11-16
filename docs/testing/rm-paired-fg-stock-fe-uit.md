# RM paired FG stock FE UIT

> Item master (2026-11): the screens and controls tested here changed or were removed (pair dialogs, paired stock setting, `FAVOURITE`). This record is history. The current UIT is [item-master-fe-uit.md](item-master-fe-uit.md).

Status: not run. Browser checks need the user's go-ahead (FQ06); the automated UI and logic tests of T6 and T7 pass.
FE source of the controls in this document: branch `feature/rm-paired-fg-stock`, commit `a7352959` (merge of the fe track `bf523092`).
If a control or a message changes after that commit, mark the case
`TBD <!-- verify after FE implementation -->` and check it again.

## Scope and environment

- FE routes: `/inventory/fg/` (Create FG and Edit FG dialogs), `/inventory/fg/builder` (step Produk), `/forecast/rm` (Master RM; with `group`: Rekomendasi RM and Planning; Work Order dialog).
- FE: Vite dev server on port 3001 (`bun run dev` in `apps/web`). API: the configured origin.
- Database: a disposable database with its own test slot, restored from a recent dump so `KEM-GIF` has RM stock 0 and FG stock 890. Never use the development or production database for write cases.
- Storage, queue, or sheet targets: none.
- API contract: [forecast api.md](../modules/forecast/paired-fg-stock/api.md), [FG api.md](../modules/inventory/fg/api.md#paired-fg-stock-setting).

## Actors and permissions

Use non-system accounts for every case.

| Actor | Permission keys | Use |
| --- | --- | --- |
| A1 FG editor | `inventory:fg:read`, `inventory:fg:write` (no `inventory:fg:forecast:write`) | U-01 to U-05 |
| A2 FG reader | `inventory:fg:read` | U-06 |
| A3 Forecast user | `forecast:read`, `forecast:rm:read` | U-07 to U-11 |

## Fixtures

| ID | Data | How to create |
| --- | --- | --- |
| F1 | FG `KEM-GIF` (ACTIVE) paired with RM `KEM-GIF`; RM stock 0, FG stock 890; used by `GS15-*` recipes | restored dump |
| F2 | An unpaired ACTIVE FG | Create FG in U-01 |

## Case matrix

| ID | Actor | Steps | Expected result | Result |
| --- | --- | --- | --- | --- |
| U-01 | A1 | Open Tambah Produk; fill the required fields; turn on **Hitung stok FG di Rekomendasi RM**; click **Simpan Produk** | Section **Rekomendasi RM** shows after "Parameter Perencanaan" (that section stays hidden for A1); switch starts off; hint **Berlaku setelah FG punya RM pasangan.** shows; the request body has `count_fg_stock_in_rm_planning: true`; 201 | Not run |
| U-02 | A1 | Open Edit FG for the FG of U-01 | The switch is on; the hint shows (no paired RM) | Not run |
| U-03 | A1 | Open Edit FG for `KEM-GIF`; turn the switch on; click **Update Produk**; reopen | The switch is on after reopen; no hint (paired); activity log names the change | Not run |
| U-04 | A1 | FG Builder step Produk: switch on, **Buat RM pasangan** unchecked, then checked | Hint shows while unchecked and hides when checked | Not run |
| U-05 | A1 | Edit FG for an FG with the setting on; change only the name; save | The setting stays on | Not run |
| U-06 | A2 | Open the FG list and an FG | No edit action; the section cannot be changed | Not run |
| U-07 | A3 | Rekomendasi RM, group of `KEM-GIF`, period of the fixture | Net Stock sub-line shows **Stok: 890 (RM 0 + FG 890)**; recommendation lower than with the setting off | Not run |
| U-08 | A3 | Planning view of the same row | "Stok" column 890 with sub-text **RM 0 + FG 890**; Net Stock sub-line shows the sum only | Not run |
| U-09 | A3 | Open the Work Order dialog of the row | Stock line shows the sum with "(RM 0 + FG 890)" | Not run |
| U-10 | A3 | Master RM (no group), period not read only | No sub-text; Need Purchase = Final Forecast Bulan 1 − 890 | Not run |
| U-11 | A3 | Print preview and CSV of the Recommendation and Planning | Stock column holds 890 only, no "(RM … + FG …)" text | Not run |
| U-12 | A3 | A TESTER anchor member row | Unchanged: its own label and "Stok FG pasangan" column | Not run |

## Network proof

Record method, path, status, and payload for U-01, U-03, U-05 (`POST /api/app/inventory/fg`, `PATCH /api/app/inventory/fg/:slug`) and the builder submit in U-04 (`POST /api/app/inventory/fg/builder`).

## Viewports

Desktop 1440 px and mobile 390 px for each screen. No horizontal page scroll; the tables scroll in their box.

## Cleanup

Delete the FG of U-01 and turn the `KEM-GIF` setting off again on the disposable database.

## Sign-off

| Date | Tester | Commit | Result |
| --- | --- | --- | --- |
