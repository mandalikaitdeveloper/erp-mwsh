# FG bulk status FE UIT

Browser status is not run. The user selected automated verification on 2026-11-11.
FE source is branch `feature/fg-bulk-status`, commit `90821a05` after the main merge.

## Scope

Open Data Master → Daftar Produk at `/inventory/fg/`. See the [bulk status API](../modules/inventory/fg/api.md).

Use a disposable test database for write cases. Use a non-system account for each permission case.

| Actor | Permission keys |
|---|---|
| FG editor | `inventory:fg:read`, `inventory:fg:write` |
| FG reader | `inventory:fg:read` |

## Browser cases

| Case | Actor | Steps | Expected result | Result |
|---|---|---|---|---|
| U-01 | FG editor | Check an FG on each of two pages. Confirm Favorit. | The checked FG reach Favorit. The dialog closes and shows the changed count. | Not run |
| U-02 | FG reader | Check an FG. | The report actions appear. The bulk status action is hidden. | Not run |
| U-03 | FG editor | Include a protected FG. Confirm a different status. | The batch stops. The dialog identifies the protected FG. | Not run |
| U-04 | FG editor | Cancel the dialog before confirmation. | The dialog closes and preserves the checked selection. | Not run |
| U-05 | FG editor | Open the list and dialog at 1440 px and 390 px. | Selection actions wrap as needed. The dialog controls remain accessible. | Not run |

The mutation request is `PATCH /api/app/inventory/fg/bulk/status`. Inspect the status code and the checked slugs in the request body.

## Automated evidence

- The focused FG list component suite passed 11 tests after the main merge.
- The FG and report component suites passed 152 tests.
- The tests cover permission, Trash, selection across pages, duplicate submission, cancellation, blockers, and errors.
- The API route and service suites passed 114 tests after the shared row lock change.
