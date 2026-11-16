# FG paired RM link FE UIT

> Item master (2026-11): the screens and controls tested here changed or were removed (pair dialogs, paired stock setting, `FAVOURITE`). This record is history. The current UIT is [item-master-fe-uit.md](item-master-fe-uit.md).

Status: 6 Pass, 0 Fail, 5 Not run on 2026-11-12 (U-01 to U-11). U-12 to U-18 (pair at create, delete option): 6 Pass, 1 Not run (U-16 needs a non-system account).
FE source of the controls in this document: branch `feature/rm-fg-paired-link`, commit `c36a1d73`.
Source of U-12 to U-18: branch `feature/fg-pair-create-delete-option`, commit `ea9a67db` (FE code unchanged since `7fb6193f`).
If a control or a message changes after that commit, mark the case
`TBD <!-- verify after FE implementation -->` and check it again.

## Scope and environment

- FE route: `/inventory/fg` → row action **Edit Produk** → section **RM Pasangan**. Also the Edit RM dialog on `/inventory/rm`.
- U-12 to U-18: `/inventory/fg` → **Tambah Produk** → section **RM Pasangan**, and row action **Hapus Produk**.
- FE: Vite dev server on port 3001 (`bun run dev` in `apps/web`). API: `bun src/server.ts` in `apps/api` on port 3000.
- Database: the worktree development database `flamboyan_fgpair`, seeded with `SEED_TARGET_DB=flamboyan_fgpair bun run seed`. It is a disposable database of this worktree, not the shared development database.
- Storage, queue, or sheet targets: none (the RM sheet sync is off in development).
- API contract: [api.md](../modules/inventory/fg/api.md#paired-rm-link).

## Actors and permissions

The 2026-11-12 run used the seeded development account (system position). A system position passes every permission check, so the permission cases U-08 to U-10 are covered by component tests (`apps/web/src/test/inventory/fg/paired-rm-section.test.tsx`) and the backend route tests, and stay `Not run` here.

| Actor | Permission keys | Use |
| --- | --- | --- |
| A1 pair editor | `inventory:fg:write`, `inventory:rm:write`, `forecast:recipe:write`, `inventory:rm:read` | U-01 to U-07 |
| A2 no RM read | A1 without `inventory:rm:read` | U-09 |
| A3 FG editor only | `inventory:fg:write` | U-08 |

## Fixtures

| ID | Data | How to create |
| --- | --- | --- |
| F1 | FG `KTB-GOR` (unit PCS) and unpaired RM with barcode `KTB-GOR` (unit PCS) | Seed |
| F2 | FG `PW110P-GOR` (unit PCS) and no RM with that barcode | Seed |
| F3 | FG `KTL-GOR` and `V2P-GOR` for the mobile viewport (same shapes as F1 and F2) | Seed |
| F5 | A new FG code, for example `UIT-PAIR-01`, and an unpaired RM with barcode `UIT-PAIR-01` (unit PCS); for U-15 an unpaired RM `UIT Unit KG` with barcode `UIT-PAIR-02` (unit KG) | Create the RM in Tambah RM before the case (the 2026-11-12 run inserted them in the worktree database) |
| F6 | An FG with a live paired RM that no other FG uses | The U-13 and U-14 results |
| F4 | An RM with the FG code as barcode but another unit | Change the RM unit of a seeded pair candidate in Edit RM before the pair |

## Case matrix

| ID | Actor | Steps | Expected result | Result |
| --- | --- | --- | --- | --- |
| U-01 | A1 | Open Edit FG for F1 | Section shows **RM dengan barcode KTB-GOR ditemukan: <name>** with **Hubungkan**, the picker, and no **Buat RM dari FG** (AC8) | Pass |
| U-02 | A1 | Click **Hubungkan** on the proposal | Confirm **Hubungkan RM <name>?** with the recipe note; **Batal** and **Hubungkan** | Pass |
| U-03 | A1 | Confirm U-02 | Toast; the section shows the RM read only; the RM is paired and in the recipe with quantity 1 | Pass |
| U-04 | A1 | Open Edit FG for F2 | Section shows the picker and **Buat RM dari FG** (AC9) | Pass |
| U-05 | A1 | Click **Buat RM dari FG**, confirm | Confirm **Buat RM dari PW110P-GOR?** names the unit; after it the section shows the new RM read only; the RM list shows it | Pass |
| U-06 | A1 | Pick another unpaired RM in the picker and confirm | The confirm names the RM; the pair is saved (AC10) | Not run |
| U-07 | A1 | Open Edit FG for F4 | **RM <name> ditemukan, tetapi unitnya berbeda**; no link and no create (AC16) | Not run |
| U-08 | A3 | Open Edit FG for F2 | Section shows **Belum ada RM pasangan.** and no action (AC12) | Not run |
| U-09 | A2 | Open Edit FG for F2 | Only **Buat RM dari FG** shows (AC12) | Not run |
| U-10 | A1 | In Edit RM of a paired RM, change the unit and save; then turn on **Others** and save | The unit field shows **Unit tidak bisa diubah: produk ini punya pasangan FG/RM**; then **Others** shows **RM pasangan FG tidak bisa dijadikan Others** (AC14) | Not run |
| U-11 | A1 | Open Edit FG for F1 and F2 on a 390 px viewport | Buttons wrap to full width; long RM names wrap; no horizontal scroll | Pass |
| U-12 | A1 | Open **Tambah Produk** | Section **RM Pasangan** shows **Tanpa RM pasangan**; the create sends no `paired_rm` | Pass |
| U-13 | A1 | Fill a new code, choose **Buat RM dari FG**, save | One `POST /inventory/fg` with `paired_rm: {"mode":"NEW"}` → 201; the new RM has the FG name, unit, and code as barcode, and is in the recipe with quantity 1 (AC17) | Pass |
| U-14 | A1 | Fill the F5 code, choose **Hubungkan RM yang ada**, click **Pakai RM ini**, save | **RM dengan barcode UIT-PAIR-01 ditemukan: <name>**; the save pairs that RM (PC1) | Pass |
| U-15 | A1 | Link an RM that another FG holds, or one with another unit, and save | The message shows under **RM Pasangan**; no FG is created (AC18) | Pass |
| U-16 | A3 | Open **Tambah Produk** | No **RM Pasangan** section (PC1) | Not run |
| U-17 | A1 | **Hapus Produk** on F6, keep **Hapus RM pasangan juga** on, confirm | The FG and its RM go to Trash (AC19) | Pass |
| U-18 | A1 | **Hapus Produk** on F6, turn the option off, confirm | The text changes to **RM pasangan "<name>" tetap aktif dan dilepas dari produk ini.**; the request has `trash_paired_rm=false`; the toast names the released RM; the RM stays live and unpaired (AC20) | Pass |

## Network proof

- U-03: `POST /api/app/inventory/fg/ktb-gor/paired-rm` body `{"mode":"EXISTING","rm_slug":"kertas-tester-besar-gorgeous-tuberose-150"}` → 200. Activity log `Paired FG KTB-GOR with RM <id> (KTB-GOR)` (the seeded recipe already held the RM, so no `; added to recipe`).
- U-05: `POST /api/app/inventory/fg/pw110p-gor/paired-rm` body `{"mode":"NEW"}` → 200. Activity log `Paired FG PW110P-GOR with RM <id> (PW110P-GOR); created RM; added to recipe`.
- Database after U-03 and U-05: both pairs have unit PCS on both sides; each recipe has the RM with quantity 1.

- U-13: `POST /api/app/inventory/fg` body with `"paired_rm":{"mode":"NEW"}` → 201. The new RM has the FG name, unit PCS, and the code as barcode; the recipe holds it with quantity 1.
- U-14: the same POST with `"paired_rm":{"mode":"EXISTING","rm_slug":"uit-pair-01b"}` → 201 after **Pakai RM ini**.
- U-15: the same POST with the KG RM → 422; the block shows **Unit RM harus sama dengan unit produk**; no FG `UIT-PAIR-02` exists.
- U-17: `DELETE /api/app/inventory/fg/uit-pair-new-2?trash_paired_rm=true` → 200; the RM is in Trash; toast **Produk dipindah ke trash. RM pasangan "UIT Pair New" ikut dipindah ke trash.**
- U-18: `DELETE /api/app/inventory/fg/uit-pair-link-2?trash_paired_rm=false` → 200; the RM is live with no `paired_fg_id`; toast **Produk dipindah ke trash. RM pasangan "UIT Pair Link RM B" tetap aktif dan dilepas dari produk ini.**

## Viewports

Desktop 1440 px and mobile 390 px. Screenshots of the run: `/tmp/fg-paired-rm/shots/` (`d-02` to `d-07`, `m-02`, `m-03`), scratch output, not committed. U-12 to U-18: `/tmp/fg-pcd/shots/` (`d-12` to `d-18`, `m-12`, `m-14`; the 390 px page keeps `scrollWidth` 390).

## Cleanup

The run changed only the worktree development database `flamboyan_fgpair`. Drop it with the worktree.

## Sign-off

| Date | Tester | Commit | Result |
| --- | --- | --- | --- |
| 2026-11-12 | claude:claude-opus-5-5 (Playwright, Chromium for Testing) | c36a1d73 | 6 Pass, 5 Not run (permission and edit cases need non-system accounts; component tests cover them) |
| 2026-11-12 | claude:claude-opus-5-5 (Playwright, Chromium for Testing) | ea9a67db | U-12 to U-18: 6 Pass, 1 Not run (U-16 needs a non-system account; `create-paired-rm.test.tsx` covers it) |
