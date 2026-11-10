# Prodev FE UIT

Status: not run | 0 Pass, 0 Fail, 36 Not run, 4 Superseded on 2026-11-09.
FE source of the controls in this document: branch `feature/prodev-new-launching`, commit `9221a980`; cases U-33 to U-40
and the superseded rows: branch `feature/prodev-fg-from-reference`, commit `fa1492d2` (new FG from the reference, group adoption).
If a control or a message changes after that commit, mark the case
`TBD <!-- verify after FE implementation -->` and check it again.

## Scope and environment

- FE routes: `/prodev`, `/prodev/$id`. Changed screens: the PO Candidate panel, the PO detail
  and draft lines, the Forecast RM Recommendation, the sidebar, and the RBAC role editor.
- FE: Vite dev server on port 3001 (`bun run dev` in `apps/web`). API: the configured origin.
- Database: a disposable test database with its own test slot. Never use the development or
  production database for write cases.
- Storage, queue, or sheet targets the cases need: none.
- API contract: [api.md](../modules/prodev/api.md). Screens: [ui.md](../modules/prodev/ui.md).

## Actors and permissions

Use non-system accounts for every case. A system position passes every permission check, so
it cannot prove a 403, a hidden control, or a maker-checker rule. Give the keys through the
role of each account; do not hard-code a division or position name.

| Actor | Permission keys | Use |
| --- | --- | --- |
| A1 Prodev planner | `prodev:read`, `prodev:manage` | modal, forecast, corrections, draft Work Orders |
| A2 Prodev lead | `prodev:read`, `prodev:manage`, `prodev:finish` | "Selesai Proyeksi" |
| A3 Prodev reader | `prodev:read` | hidden actions, 403 |
| A4 no Prodev key | none of `prodev:*` | hidden sidebar group, route guard |
| A5 PO approver | `purchase:po:local:candidate-approve` and the PO read keys | PO Candidate source label, self-approval |
| A6 PPIC planner | `forecast:read` and the Forecast RM keys | "Cadangan Prodev" column |

## Fixtures

| ID | Data | How to create |
| --- | --- | --- |
| F1 | Reference group "Ref A" with 3 `ACTIVE` members (roles EDP, Body Mist, Tester) and 6 closed months of sales | seed or FG import, then FG issuance import |
| F2 | Superseded 2026-11-06: Prodev now creates the new FG (BR23). For the adoption cases: a group "MAG A" of 3 `NEW_LAUNCHING`, non-Others FG with codes `15GL-MAG`, `PU120E-MAG`, `V2E-MAG` | FG create while `ACTIVE`, group them, then set the status to `NEW_LAUNCHING` |
| F3 | Reference FG BOM: each F1 member has a Recipe with 2–5 RM | Recipe create |
| F4 | An `OPEN` Projection "New A" from F1 + F2, forecast run, one correction, one `DRAFT` and one `APPROVED` Prodev Work Order | UI steps U-05 to U-20, approval by A5 |
| F5 | A PO draft that holds the RM of the `APPROVED` Prodev Work Order of F4 | PO Candidate "Tambah ke draft" |

## Case matrix

| ID | Actor | Steps | Expected result | Result |
| --- | --- | --- | --- | --- |
| U-01 | A4 | Open the sidebar; open `/prodev` by URL | No "Prodev" group; the route guard blocks the page | Not run |
| U-02 | A3 | Open the sidebar | Group "Prodev" after PPIC with "Proyeksi New Launching"; menu search finds it by "prodev", "r&d", "new launching", "proyeksi", "produk baru" | Not run |
| U-03 | A3 | Open `/prodev` | Paged list (20 rows); columns Grup, Referensi, Launch, Horizon, Jumlah FG, Status, Diubah; no "Tambah Proyeksi" | Not run |
| U-04 | A1 | Type a search; pick Status "Open"; go to page 2; reload | `search`, `status`, `page` stay in the URL and the list keeps them after reload | Not run |
| U-05 | A1 | "Tambah Proyeksi"; step 1: group name "New A", reference group "Ref A" | Preview table shows the F1 members with role, status, and sales of 6 months; "Lanjut" active only when both fields are set | Superseded (2026-11-06: step 1 group mode; see U-33) |
| U-06 | A1 | Step 2 | One row per reference member; each row filled with the F2 FG of the same name and role; the extra FG is not filled | Superseded (2026-11-06: step 2 creates FG; see U-34 to U-38) |
| U-07 | A1 | Step 2: skip one row; pick the same FG in two rows | The skipped row is left out; a duplicate FG shows a row error and blocks "Lanjut" | Superseded (2026-11-06: step 2 creates FG; see U-34 to U-38) |
| U-08 | A1 | Step 2: "+ Tambah FG" with the extra FG and a manual reference FG | A new row with the chosen reference; "Lanjut" blocked while its reference is empty | Superseded (2026-11-06: step 2 creates FG; see U-34 to U-38) |
| U-09 | A1 | Step 3 | One tab per new FG; BOM copied from its reference FG; info "BOM disalin dari <FG referensi>. Periksa dan ubah bila berbeda." | Not run |
| U-10 | A1 | Step 3: add an RM, change a quantity, remove a line; "Kembali" then "Lanjut" | Edits stay; nothing is copied again | Not run |
| U-11 | A1 | Step 3: "Salin ulang dari referensi" on a non-empty BOM | `ConfirmDialog` "Salin ulang BOM?"; confirm replaces the lines; cancel keeps them; focus returns to the button | Not run |
| U-12 | A1 | Step 2: change the reference FG of a member whose BOM was edited | `ConfirmDialog` before the BOM is replaced | Not run |
| U-13 | A1 | Step 4: launch month, horizon 3; "Simpan" | Plan text shows the right month range; one POST `/api/app/prodev/projections` with 201; the detail opens | Not run |
| U-14 | A1 | Change a field, then close the modal | `ConfirmDialog` "Perubahan belum disimpan." | Not run |
| U-15 | A1 | Submit a group name that already exists | 409 message in the form; the modal stays open on its values | Not run |
| U-16 | A1 | Edit from two tabs; save in the first, then in the second | Second save returns 409 `STALE_VERSION`; message and reload | Not run |
| U-17 | A1 | Detail: tabs Ringkasan, Penjualan, BOM; reload on a tab | `tab` in the URL; copied sales per member and month; BOM per member; "Edit BOM" opens the modal at step 3 | Not run |
| U-18 | A1 | Forecast FG: "Run Forecast"; adjust one month's final forecast | Rows for the horizon months; the adjust dialog saves with the row `version`; a stale version gives 409 toast and reload | Not run |
| U-19 | A1 | Rekomendasi RM: search; bulk correction on 2 RM; clear one target | Target column shows the correction; clearing returns the computed target; paged 20 | Not run |
| U-20 | A1 | Pick "Periode WO"; select RM; "Buat Draft WO"; double-click the save | One request with one `idempotency_key`; one `DRAFT` Work Order per RM; the WO column shows the status | Not run |
| U-21 | A1 | Select a `DRAFT` Work Order; "Buang draft" | `ConfirmDialog` "Draft WO yang dipilih akan dihapus."; the row loses its draft; an `APPROVED` row offers no discard | Not run |
| U-22 | A3 | Open the detail | No Edit, Hapus, Run Forecast, adjust, correction, draft, or "Selesai Proyeksi" control; a direct PUT returns 403 | Not run |
| U-23 | A1 | Open a detail of `OPEN` F4 | No "Selesai Proyeksi" button (no `prodev:finish`) | Not run |
| U-24 | A2 | "Selesai Proyeksi" while a `DRAFT` Work Order exists | 409 toast; status stays `OPEN` | Not run |
| U-25 | A2 | Discard the draft; "Selesai Proyeksi" | `ConfirmDialog` "FG akan berstatus ACTIVE dan masuk forecast reguler."; status `FINISHED`; every control is read-only | Not run |
| U-26 | A1 | Hapus on a Projection with a Prodev Work Order; Hapus on one without | First: 409 toast. Second: `ConfirmDialog`, then the row leaves the list | Not run |
| U-27 | A5 | PO Candidate panel for the RM of F4 | Buckets show "General" and "Prodev · New A · <FG names>"; a Prodev bucket has no correction control | Not run |
| U-28 | A5 | Approve a Prodev Work Order that A5 created or last changed (single and bulk) | Single: 403 message. Bulk: that row `FAILED` with the self-approval message; the others pass | Not run |
| U-29 | A5 | PO Candidate panel for an RM without a Prodev bucket | No source label | Not run |
| U-30 | A5 | Open F5 (detail and draft lines) | The line shows "Termasuk Prodev: New A"; lines without a Prodev allocation show no note | Not run |
| U-31 | A6 | Forecast RM Recommendation with F4 `OPEN` | Column "Cadangan Prodev" shows; without any reservation above 0 the column is hidden | Not run |
| U-32 | A1 | RBAC role editor | Scope "Prodev" lists `prodev:read`, `prodev:manage`, `prodev:finish` | Not run |
| U-33 | A1 | "Tambah Proyeksi"; step 1 | Radio "Buat grup baru" / "Pakai grup New Launching yang sudah ada"; new mode asks "Nama grup baru", "Singkatan kode", "Gender" (default: gender of most reference members); adopt mode lists "MAG A · 3 FG", fills "Singkatan kode" MAG, and shows "Gender FG baru"; no adoptable group shows "Belum ada grup New Launching yang bisa dipakai." | Not run |
| U-34 | A1 | New group "Aurora", abbreviation AUR, reference "Ref A"; step 2 | One row per reference member with its code and name; each row has a "Kode FG baru" input with the suggestion `<prefix>-AUR` and "Baru · Aurora"; count "n/20 FG" | Not run |
| U-35 | A1 | Step 2: type one code twice; type a code that an FG already has; "Simpan" | Duplicate: "Kode FG sama dengan baris lain" on both rows. Taken code: 400 message on its row; nothing saved | Not run |
| U-36 | A1 | Adopt "MAG A" with reference "Ref A"; step 2 | The 3 FG fill the rows of their role, read-only with "Grup lama", "Ikut" on and locked; an FG whose role the reference lacks asks for a reference FG; other rows offer a new code | Not run |
| U-37 | A1 | Step 2 with an adopted group near 20 FG | Count "20/20 FG"; an off row cannot turn on; "Tambah FG baru" disabled with "Maksimal 20 FG per Proyeksi." | Not run |
| U-38 | A1 | Step 3 after U-36; "Simpan" | One BOM tab per member, adopted FG included, labeled by code; 201; the detail shows "Grup lama" next to the group name and "Dibuat Prodev" on each created member | Not run |
| U-39 | A1 | Edit the Projection of U-34; uncheck one created member; "Simpan" | Step 1 shows the saved abbreviation and gender; the member leaves; the FG page lists that FG as deleted (restorable) | Not run |
| U-40 | A1 | Delete the Projection of U-38 (no Work Order) | The adopted group "MAG A" stays with its 3 FG, `NEW_LAUNCHING`; the created FG are soft deleted | Not run |

## Network proof

Record the request method, path, status code, and request payload for each mutating case:
U-13, U-15, U-16, U-18, U-19, U-20, U-21, U-24, U-25, U-26, U-28, U-35, U-38, U-39, U-40.

## Viewports

Desktop 1440 px and mobile 390 px for the list, the detail, and each modal step. No horizontal
page scroll. The step 2 and step 3 tables scroll inside the dialog body.

## Cleanup

Delete the test Projections that have no Work Order. Reset the test database slot after the run.

## Sign-off

| Date | Tester | Commit | Result |
| --- | --- | --- | --- |
