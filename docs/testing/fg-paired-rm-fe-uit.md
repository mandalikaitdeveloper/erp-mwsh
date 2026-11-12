# FG paired RM link FE UIT

Status: 6 Pass, 0 Fail, 5 Not run on 2026-11-12.
FE source of the controls in this document: branch `feature/rm-fg-paired-link`, commit `c36a1d73`.
If a control or a message changes after that commit, mark the case
`TBD <!-- verify after FE implementation -->` and check it again.

## Scope and environment

- FE route: `/inventory/fg` → row action **Edit Produk** → section **RM Pasangan**. Also the Edit RM dialog on `/inventory/rm`.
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

## Network proof

- U-03: `POST /api/app/inventory/fg/ktb-gor/paired-rm` body `{"mode":"EXISTING","rm_slug":"kertas-tester-besar-gorgeous-tuberose-150"}` → 200. Activity log `Paired FG KTB-GOR with RM <id> (KTB-GOR)` (the seeded recipe already held the RM, so no `; added to recipe`).
- U-05: `POST /api/app/inventory/fg/pw110p-gor/paired-rm` body `{"mode":"NEW"}` → 200. Activity log `Paired FG PW110P-GOR with RM <id> (PW110P-GOR); created RM; added to recipe`.
- Database after U-03 and U-05: both pairs have unit PCS on both sides; each recipe has the RM with quantity 1.

## Viewports

Desktop 1440 px and mobile 390 px. Screenshots of the run: `/tmp/fg-paired-rm/shots/` (`d-02` to `d-07`, `m-02`, `m-03`), scratch output, not committed.

## Cleanup

The run changed only the worktree development database `flamboyan_fgpair`. Drop it with the worktree.

## Sign-off

| Date | Tester | Commit | Result |
| --- | --- | --- | --- |
| 2026-11-12 | claude:claude-opus-5-5 (Playwright, Chromium for Testing) | c36a1d73 | 6 Pass, 5 Not run (permission and edit cases need non-system accounts; component tests cover them) |
