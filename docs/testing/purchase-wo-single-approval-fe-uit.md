# Purchase WO Single Approval FE UIT

Status: not run | 0 Pass, 0 Fail, 12 Not run on 2026-11-02.
FE source of the controls in this document: branch `feature/wo-single-approval`, commit `8ff8f716`.
If a control or a message changes after that commit, mark the case
`TBD <!-- verify after FE implementation -->` and check it again.

The Vitest UI suite covers each case below with mocked hooks (README → Acceptance). This document
is the browser run on real data. It has not run: a browser run needs the user's approval.

## Scope and environment

- FE routes: `/forecast/rm` (Rekomendasi tab), `/purchase/draft/<category>`, `/purchase/po/<category>`,
  `/purchase/po/$slug`, `/purchase/po/approvals`.
- FE: Vite dev server on port 3001 (`bun run dev` in `apps/web`). API: the configured origin.
- Database: a disposable test database with its own test slot. Never use the development or
  production database for write cases.
- Storage, queue, or sheet targets the cases need: none.
- API contract: [api.md](../modules/purchase/wo-single-approval/api.md). UI: [ui.md](../modules/purchase/wo-single-approval/ui.md).
- Run the matrix twice where the case says so: once with `PURCHASE_PO_APPROVAL_ENABLED=true`, once
  with `false`. Restart the API after each change of the flag.

## Actors and permissions

Use non-system accounts for every case. A system position passes every permission check, so
it cannot prove a 403, a hidden control, or a maker-checker rule. Give the keys through the
role of each account; do not hard-code a division or position name. `<c>` is `local` for the run.

| Actor | Permission keys | Use |
| --- | --- | --- |
| A1 planner | `purchase:po:<c>:read`, `purchase:po:<c>:candidate-approve` | U-01, U-02, U-03 |
| A2 purchasing staff | `purchase:po:<c>:read`, `purchase:po:<c>:write`, `purchase:po:<c>:order` | U-04, U-05, U-06, U-07, U-09 |
| A3 publisher | A2 keys and `purchase:po:<c>:publish` | U-08 |
| A4 approver | `purchase:po:<c>:read`, `purchase:po:<c>:approve`; higher Position than A2 in the same Division | U-10 |
| A5 PO editor | `purchase:po:<c>:read`, `purchase:po:<c>:amend` | U-11, U-12 |
| A6 read-only | `purchase:po:<c>:read` | U-02 |

## Fixtures

| ID | Data | How to create |
| --- | --- | --- |
| F1 | 150 DRAFT Work Orders of category `<c>` in one open period, plus 3 of another category | Seed RM rows and forecast Work Orders on the test database |
| F2 | 3 DRAFT WOs of `<c>`; one has a stale `version` (change it in another tab first) | From F1 |
| F3 | WO of 100 for one RM; another PO holds 30 of it | Approve the WO, create a draft PO allocating 30 |
| F4 | DRAFT PO of A2 with one WO line of 80 and `manual_reason` "Sisa stok gudang kurang" | Create from the draft screen with F3 |
| F5 | DRAFT PO without delivery date and without a VAT choice | Create a manual draft |
| F6 | ORDERED PO with `no_additional_charges = true` and no charges | Submit a complete draft with the flag off |
| F7 | One PO in `PENDING_APPROVAL` | Submit a complete draft with the flag on, then turn the flag off |

## Case matrix

| ID | AC | Actor | Steps | Expected result | Result |
| --- | --- | --- | --- | --- | --- |
| U-01 | AC24 | A1 | On `/forecast/rm` Rekomendasi with F1, click "Pilih semua", then try one more checkbox | 100 rows selected; the other checkboxes are disabled; the note "Maksimal 100 baris per approve" shows; the request has 100 rows | Not run |
| U-02 | AC25 | A1, A6 | Open the Recommendation table and the Purchase Draft candidate panel as A6, then as A1 | A6 sees no row checkbox and no "Approve terpilih". A1 sees both on each screen | Not run |
| U-03 | AC25 | A1 | Select one row of `<c>`, then a row of the other category; select the F2 rows and click "Approve terpilih (3)" | The other-category row is disabled. Toast "2 disetujui, 1 gagal"; two rows show `Approved`; the stale row keeps its checkbox and shows its message inline | Not run |
| U-04 | AC28 | A2 | Open F4 in the editor; set the line quantity to 70, then to 80 | `wo_open_qty` is 70. At 70 the "Alasan qty beda WO" field hides; at 80 it shows with the stored reason | Not run |
| U-05 | AC36 | A2 | Open F4, change only the line notes, save, reload | The detail still shows "Sisa stok gudang kurang" for the line | Not run |
| U-06 | AC10 | A2 | Open "Terbitkan PO" or "Ajukan approval" on F5 | The checklist marks "Tanggal kirim" and "PPN" missing; the submit button is disabled | Not run |
| U-07 | AC10 | A2 | In the F5 editor turn "Non-PPN" on, then off | The PPN message hides when on and shows again when off | Not run |
| U-08 | AC21 | A2, A3 | Flag off: open a complete draft as A2, then as A3 | A2: the button is hidden and the note "Anda tidak punya akses menerbitkan PO" shows. A3: "Terbitkan PO" publishes the PO as `ORDERED`; the timeline says "Terbit tanpa approval" | Not run |
| U-09 | AC21 | A2 | Flag off, no pending PO: open a DRAFT detail and the sidebar | No "Menunggu Persetujuan" step, no approve or "Minta Koreksi PO" control, no approval inbox menu | Not run |
| U-10 | AC21 | A4 | Flag off with F7: open the sidebar and F7 | The approval inbox shows F7; approve and "Minta Koreksi PO" show and work | Not run |
| U-11 | AC9 | A5 | Open the F4 detail after it is ordered, then print it | Each line with a reason shows it under the quantity; the print shows it in the line notes | Not run |
| U-12 | AC45 | A5 | Open "Ubah PO" on F6: add a charge; reset; turn only "Non-PPN" on and save | Adding a charge turns "Tanpa biaya tambahan" off and sends the charge with `no_additional_charges = false`. "Non-PPN" alone enables save and sends only `vat_exempt = true` | Not run |

## Network proof

The request method, path, status code, and the request payload for each mutating case:
U-01 and U-03 `POST /api/app/purchase/po/candidates/general/local/work-order/approve-bulk`,
U-05 `PUT /api/app/purchase/po/:slug`, U-07 `PATCH /api/app/purchase/po/:slug/financials`,
U-08 `POST /api/app/purchase/po/:slug/submit` (with `idempotency_key`),
U-10 `POST /api/app/purchase/po/:slug/approve` (with `idempotency_key`),
U-12 `PATCH /api/app/purchase/po/:slug/amend`.

## Viewports

Desktop 1440 px and mobile 390 px for each screen. No horizontal page scroll.

## Cleanup

Reset the test database after the run (`bun run --cwd apps/api test:setup`). Set the flag back to its deployment value.

## Sign-off

| Date | Tester | Commit | Result |
| --- | --- | --- | --- |
