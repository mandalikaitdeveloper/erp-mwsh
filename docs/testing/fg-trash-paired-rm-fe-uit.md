# FG trash with paired RM FE UIT

Browser status is not run. The user has not approved a browser run for this change.
FE source is branch `feature/fg-trash-paired-rm`, merge commit `5ad30f11`.

## Scope

Open Data Master → Daftar Produk at `/inventory/fg/`. See the [trash and restore API](../modules/inventory/fg/api.md#trash-and-restore) and the [dialog rules](../modules/inventory/fg/ui.md#delete-and-restore-confirm-dialogs).

Use a disposable test database for write cases. Use a non-system account for each permission case.

| Actor | Permission keys |
|---|---|
| FG deleter | `inventory:fg:read`, `inventory:fg:delete` |
| FG editor | `inventory:fg:read`, `inventory:fg:write` |

## Browser cases

| Case | Actor | Steps | Expected result | Result |
|---|---|---|---|---|
| U-01 | FG deleter | Open **Hapus** on an FG with a live paired RM that has a barcode. | The dialog adds `RM pasangan "<name>" (<barcode>) juga dipindah ke trash.` | Not run |
| U-02 | FG deleter | Confirm the delete from U-01. Open the RM list. | The toast names the RM. The FG and the RM are in Trash. The RM list no longer shows the RM. | Not run |
| U-03 | FG deleter | Open **Hapus** on an FG without a paired RM, or with a paired RM already in Trash. | The dialog has no RM line. | Not run |
| U-04 | FG deleter | Delete an FG whose paired RM another live FG uses in its recipe. | The error toast lists the FG codes. Nothing moves to Trash. | Not run |
| U-05 | FG editor | In Trash, open **Pulihkan** on the FG from U-02. Confirm. | The dialog adds `RM pasangan "<name>" juga dipulihkan.` Both are live again. | Not run |

The requests are `DELETE /api/app/inventory/fg/:slug` and `PATCH /api/app/inventory/fg/restore/:slug`.

## Automated evidence

- `apps/web/src/test/inventory/fg/fg-trash-dialog.test.tsx`: 7 tests for both dialog texts, with and without a barcode, and their absence.
- `apps/web/src/test/inventory/fg/use.fg-trash.test.tsx`: 4 tests for the toast, the 409 message, and the FG and RM cache refresh.
- `apps/web/src/test/forecast/rm/use.source-cache.test.tsx`: the FG delete and restore keep the RM forecast run status.
- `apps/api/src/test/inventory/fg/fg.trash-paired-rm.service.test.ts` (21 tests) and `fg.routes.test.ts` (56 tests) cover the API side.
