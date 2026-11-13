# CODE review r2 — Master Trash labels

- Reviewed commit: `18c182a417cb93e781531a9836d25b56127bc106`.
- Reviewer: Claude Code 2.1.310, Sonnet, effort medium, read-only.

Verdict: REVISE

## Summary

Finding 2 is closed. Finding 3's disposition holds. Finding 1 is only partly closed. The four lists you migrated now use "Kosongkan Sampah" for the button, dialog and toast. FG and RM still use "Bersihkan Trash" in their success toast and error text. The new confirm text also overstates the cleanup scope for Outlet and FG, and for Warehouse when a trashed warehouse is still referenced.

## Findings

**1. Medium, [Certain]: the cleanup toast title still says "Bersihkan Trash" in FG and RM.**
- `apps/web/src/features/inventory/rm/use.rm.ts:139` sets the title to "Bersihkan Trash". Line 145 has the error text "Gagal bersihkan trash".
- `apps/web/src/features/inventory/fg/use.fg.ts:233` also sets "Bersihkan Trash".
- `apps/web/src/test/inventory/fg/use.fg-clean.test.tsx:38` asserts that title, which locks the old label in.
- The four migrated hooks (`use.supplier.ts`, `use.fragrance.ts`, `use.outlet.ts`, `use.warehouse.ts`) now say "Kosongkan Sampah". A user therefore sees "Kosongkan Sampah" on the button and "Bersihkan Trash" in the toast for FG and RM.
- The r1 finding named the toast title in each `use.*.ts`. The label is not consistent across the six lists, so finding 1 cannot be called closed.
- Fix: rename the FG and RM success titles to "Kosongkan Sampah". Update the FG test to match. Align the RM error text.

**2. Low, [Certain]: the new confirm description overstates the scope for Outlet, Warehouse and FG.**
- The four new descriptions say the cleanup covers the whole Sampah. The old text said the action could not be undone. The new text drops that warning.
- Outlet: `outlet.service.ts:265` skips trashed outlets that have stock-location assignment rows. "Seluruh Sampah" is not accurate.
- Warehouse: `warehouse.service.ts:287` aborts with a 409 Conflict when any trashed warehouse is still referenced by an outlet. The cleanup is all or nothing.
- FG: the clean service skips records that have a finalized forecast, per the `skipped_count` in `fg.controller.ts:138`. I did not read the FG dialog text.
- DS-B06 asks the dialog to confirm the full scope. Saying "all" is wrong where the backend skips or rejects some records.
- Fix: keep the "outside the filter" wording. Add that records still in use are kept (Outlet, FG) or block the cleanup (Warehouse). Restore a short irreversibility sentence, for example "Tindakan ini tidak bisa dibatalkan."

**3. Low, [Likely]: the r1 record contains a closure section written before this review.**
- `docs/reviews/2026-11-12-master-trash-tools-port-code-branch-r1.md:61-65` has a "Disposition" section that declares findings 1 and 2 closed.
- That is the record I was asked to check. Finding 1 is not fully closed (see above). A reviewer record should not carry the author's closure claim.
- Fix: remove it. Record the r2 closure in a separate r2 file.

## Coverage

- **Finding 1, four migrated lists:** Button, pending text, dialog title, confirm label and toast title all use "Kosongkan Sampah" in Supplier, Fragrance, Outlet and Warehouse. I confirmed this with a grep for the old and new strings. The only remaining "Bersihkan Trash" in `apps/web/src` is in FG and RM (finding 1).
- **Finding 1, rule text:** `DESIGN.md:646`, `design.rules.json:484` and `list-and-table.md:61` all say "on the right with the list controls". They agree with each other and with the card-header placement. `data-table.md` stays consistent through `trashAction`.
- **Finding 2:** The mock returns `rmView.trash ? { trash: true } : {}`. The non-Trash state matches main.
- **Finding 3:** Still advisory. I did not re-derive it.
- **Permissions:**
  - `/clean` routes use `warehouse:delete`, `outlet:delete`, `inventory:rm:delete` and `PERMISSIONS.inventory.fgDelete`.
  - The RM and FG UI gates on `canDelete`. The diff adds no new permission key.
  - `master-trash-tools.test.tsx` covers the `canDelete=false` case for the four migrated lists.
- **Tests:** The test edits are label-only, and the FG and RM tests still use the old and new names consistently inside their own files, except for the FG toast assertion.

## Limitations

- I ran no tests or gates, as instructed. I could not verify the 66 UI tests or the four label tests that failed before the change and passed after.
- I did not open the Supplier and Fragrance route files. Their `requirePerm` key for the clean route is unchecked. I only confirmed the controllers and services.
- I did not read the FG dialog description or the FG and RM confirm text beyond RM `index.tsx:117-130`.
- I did not check the merge with `ae3e27db` beyond the clean-merge statement you gave.
- The legacy mentions in `apps/api/docs/.../fg/frontend-integration.md:568` and `docs/superpowers/` are history. I did not treat them as findings.

## Disposition

- Finding 1 is accepted. All six lists now use the same cleanup notification title and fallback error copy.
- Finding 2 is accepted. The confirmations describe backend exclusions or references that stop cleanup. FG also names stock history in the skipped count message.
- Finding 3 is accepted. The r1 record points to r2 for the final label and scope audit.
- All four FG cleanup hook tests and 48 targeted component tests passed.
