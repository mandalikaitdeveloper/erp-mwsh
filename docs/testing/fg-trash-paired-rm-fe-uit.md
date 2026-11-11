# FG trash with paired RM FE UIT

Browser status is run: 5 of 5 cases pass. The user approved the browser run on 2026-11-11.
FE source is branch `feature/fg-trash-paired-rm`, commit `3e7cb58f`. API on `:3000` and Vite dev server on `:3001`, both from the feature worktree.
The run used the disposable worktree database `flamboyan_fgtrash_be` (seeded, plus a `UIT-` fixture), not the shared development database.

## Scope

Open Data Master → Daftar Produk at `/inventory/fg/`. See the [trash and restore API](../modules/inventory/fg/api.md#trash-and-restore) and the [dialog rules](../modules/inventory/fg/ui.md#delete-and-restore-confirm-dialogs).

Use a disposable test database for write cases. Use a non-system account for each permission case.

| Actor | Permission keys |
|---|---|
| FG deleter | `inventory:fg:read`, `inventory:fg:delete`, `inventory:rm:read` (for the RM list in U-02) |
| FG editor | `inventory:fg:read`, `inventory:fg:write`, `inventory:rm:read` (for the RM list in U-05) |

## Browser cases

| Case | Actor | Steps | Expected result | Result |
|---|---|---|---|---|
| U-01 | FG deleter | Open **Hapus** on an FG with a live paired RM that has a barcode. | The dialog adds `RM pasangan "<name>" (<barcode>) juga dipindah ke trash.` | Pass. The dialog shows `RM pasangan "UIT Bahan A" (BC-UIT-A-RM) juga dipindah ke trash.` |
| U-02 | FG deleter | Confirm the delete from U-01. Open the RM list. | The toast names the RM. The FG and the RM are in Trash. The RM list no longer shows the RM. | Pass. `DELETE /api/app/inventory/fg/uit-a` 200. The toast names the RM. The RM list shows no `UIT Bahan A`. |
| U-03 | FG deleter | Open **Hapus** on an FG without a paired RM, or with a paired RM already in Trash. | The dialog has no RM line. | Pass. No RM line for FG `UIT-B` (no paired RM) and FG `UIT-E` (paired RM in Trash). |
| U-04 | FG deleter | Delete an FG whose paired RM another live FG uses in its recipe. | The error toast lists the FG codes. Nothing moves to Trash. | Pass. `DELETE /api/app/inventory/fg/uit-c` 409. The toast lists `UIT-D`. `UIT-C` stays in the live list. |
| U-05 | FG editor | In Trash, open **Pulihkan** on the FG from U-02. Confirm. | The dialog adds `RM pasangan "<name>" juga dipulihkan.` Both are live again. | Pass. The dialog names `UIT Bahan A`. `PATCH /api/app/inventory/fg/restore/uit-a` 200. The RM is back in the live list. |

The requests are `DELETE /api/app/inventory/fg/:slug` and `PATCH /api/app/inventory/fg/restore/:slug`.

## Browser observations

- Screenshots: `/tmp/fg-trash-paired-rm/uit/shots/` (local, not committed).
- Console errors: the expected 401 of the refresh bootstrap, the expected 409 of U-04, and `GET /api/app/master/unit` 403 for both test accounts. The 403 is older behavior of the FG page for an account without the master permission.
- For the FG deleter account, the pinned Kode and Nama columns render clipped at 1440 px. The FG editor account renders them correctly. This branch changed only the dialog texts in `columns.tsx`, so this is older behavior. Follow-up: [#256](https://github.com/mandalikaitdeveloper/erp-flamboyan/issues/256).

## Automated evidence

- `apps/web/src/test/inventory/fg/fg-trash-dialog.test.tsx`: 7 tests for both dialog texts, with and without a barcode, and their absence.
- `apps/web/src/test/inventory/fg/use.fg-trash.test.tsx`: 4 tests for the toast, the 409 message, and the FG and RM cache refresh.
- `apps/web/src/test/forecast/rm/use.source-cache.test.tsx`: the FG delete and restore keep the RM forecast run status.
- `apps/api/src/test/inventory/fg/fg.trash-paired-rm.service.test.ts` (21 tests) and `fg.routes.test.ts` (56 tests) cover the API side.
