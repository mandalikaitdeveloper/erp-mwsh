# Master unit global lookup read FE UIT

Browser status: run, 3 of 3 cases pass (2026-11-13, user approved the browser run for issue #256).
The frontend code did not change. These cases check that the existing screens load unit choices
for an account without `master:unit:read`. Source: commit `2e51b69a` plus the T4 docs; API on
`:3000` and Vite on `:3001` from the branch worktree; disposable database `flamboyan_fgpin256`
(seeded, 3 units); viewport 1440 × 900.
Plan: [2026-11-13-master-unit-global-read](../plans/2026-11-13-master-unit-global-read.md). Module docs: [master/unit](../modules/master/unit/README.md).

## Accounts

Use a disposable database and non-system accounts.

| Actor | Permission keys |
|---|---|
| RM reader (seeded `staff-purchasing`, role changed in the disposable database) | `inventory:fg:read`, `inventory:fg:delete`, `inventory:rm:read` |
| FG editor (seeded `kepala-purchasing`, role changed in the disposable database) | `inventory:fg:read`, `inventory:fg:write`, `inventory:rm:read` |

Neither account holds a `master:unit:*` key.

## Browser cases

| Case | Actor | Steps | Expected result | Result |
|---|---|---|---|---|
| U-01 | RM reader | Open Daftar RM. Open the filter **Satuan Bahan Baku**. | The filter lists the units. The network panel shows `GET /api/app/master/unit` 200. | Pass. `GET /api/app/master/unit` 200; the filter lists `KG`, `ML`, `PCS` (3 of 3 units). |
| U-02 | FG editor | Open Daftar Produk. Open **Tambah Produk**. Open the unit field. | The field lists the units. No 403 in the console. | Pass. Opening the dialog sends `GET /api/app/master/unit` 200; no 403. |
| U-03 | RM reader | Open `/master/unit` directly. | The route guard redirects to `/`; the unit screen stays closed. | Pass. The page lands on `http://localhost:3001/`. |

## Automated evidence

- `apps/api/src/test/master/unit/unit.routes.test.ts`: list 200 without a permission, 401 on six endpoints, 403 on detail and writes.
- `packages/shared/src/master/unit/unit.schema.test.ts`: `search` max 100.
- Browser run of 2026-11-13 before the fix (issue #256): the RM list got `GET /api/app/master/unit` 403 for both test accounts.
- Screenshots: `/tmp/fg-pin-256/shots/uit-u01-rm-filter.png`, `uit-u02-fg-form.png` (local, not committed).
