# RM supplier limit FE UIT

Status: 5 Pass, 0 Fail, 3 Not run on 2026-11-13.
FE source of the controls in this document: branch `feature/rm-supplier-array-limit`, commit `357c7b1f`.
If a control or a message changes after that commit, mark the case
`TBD <!-- verify after FE implementation -->` and check it again.

## Scope and environment

- FE routes: `/inventory/rm` (RM form dialog, create and edit), `/inventory/fg/builder` (step 3 "Bahan Baku").
- FE: Vite dev server on port 3011 with `VITE_API_URL=http://localhost:3010`. API: this branch on port 3010 with `CORS_ORIGINS=http://localhost:3011`. Ports 3000 and 3001 were in use by another checkout.
- Database: `flamboyan_supplimit`, the development database of this worktree only, seeded with `bun run --cwd apps/api seed`. It holds no data of another checkout.
- Storage, queue, or sheet targets the cases need: none.
- API contract: [api.md](../modules/inventory/rm-supplier-limit/api.md).
- Tool: Playwright (Chromium, headless) through `.agents/skills/frontend-testing/scripts/browser_session.py`.

## Actors and permissions

| Actor | Permission keys | Use |
| --- | --- | --- |
| A1 Developer (seeded system account) | system position: passes every permission check | U-01 to U-05 |
| A2 non-system account with `inventory:fg:write`, `inventory:rm:write`, `forecast:recipe:write`, `supplier:read` only | no `supplier:create` | U-07 (not run) |

The run used only A1. This change adds no permission rule, so U-01 to U-05 prove the row limit,
not a permission. A case that needs a limited account stays "Not run" (L054).

## Fixtures

| ID | Data | How to create |
| --- | --- | --- |
| F1 | RM `atomizer-10ml-magnet-mandalika-gorgeous-tuberose` with 7 supplier links | The seed gives it 1 link; 6 links to other general suppliers were inserted with SQL into `supplier_materials` |

## Case matrix

| ID | Actor | Steps | Expected result | Result |
| --- | --- | --- | --- | --- |
| U-01 | A1 | `/inventory/rm` → "Tambah Bahan Baku" → click "Tambah supplier" 5 times | The text "Maksimal 5 supplier per bahan baku." shows from 0 rows. The button is enabled at 0 to 4 rows and disabled at 5 rows (AC8) | Pass |
| U-02 | A1 | In U-01, remove one row | 4 rows; the button is enabled again | Pass |
| U-03 | A1 | `/inventory/rm` → row action "Edit Bahan Baku" on F1 | 7 rows load; the text "Bahan baku ini punya 7 supplier. Maksimal 5: hapus supplier untuk menambah yang lain." shows; the button is disabled (AC9) | Pass |
| U-04 | A1 | In U-03, click "Simpan" without a change | `PUT` answers 200; the dialog closes; F1 still has 7 links in the database (AC9) | Pass |
| U-05 | A1 | `/inventory/fg/builder` → fill code, name, size, UOM → check "Buat RM pasangan" → "Selanjutnya" twice → add 5 rows with "Supplier tersedia" and "Supplier baru" → remove row 1 | The text shows. Both buttons are enabled at 0 to 4 rows, disabled at 5 rows, and enabled again after the remove (AC8) | Pass |
| U-06 | A1 | RM edit with a stale form: another writer removes links, then save more rows than `max(5, stored links)` | 422; the message "Maksimal <n> supplier untuk bahan baku ini" shows on the supplier section | Not run |
| U-07 | A2 | FG builder step 3 | Only "Supplier tersedia" shows; it follows the same limit | Not run |
| U-08 | A1 | FG builder with more than 100 supplier rows in total, then "Selanjutnya" to the end | "Total supplier dalam satu produk maksimal 100" shows on the recipe step | Not run |

U-06 and U-08 have tests below the browser: the service and route tests (AC5, AC6) and the
resolver test `builder-state.test.ts` (BR3). They do not prove the rendered message.

## Network proof

| Case | Method and path | Status | Payload |
| --- | --- | --- | --- |
| U-04 | `PUT /api/app/inventory/rm/atomizer-10ml-magnet-mandalika-gorgeous-tuberose` | 200 | the unchanged form values with 7 supplier rows |

U-01, U-02, U-03, and U-05 send no mutating request.

## Viewports

| Screen | 1440x900 | 390x844 |
| --- | --- | --- |
| RM create dialog at 5 rows | text and disabled button visible | text and disabled button visible; the row table scrolls inside its container |
| RM edit dialog with 7 links | 7 rows, count text, disabled button | not captured |
| FG builder step 3 at 5 rows | text and both disabled buttons visible | text and both disabled buttons visible |

No page error in the browser during the run. Screenshots: `/tmp/erp-browser-evidence/`
(`c1-rm-create-5-rows-1440.png`, `c1-rm-create-5-rows-390.png`, `c2-rm-edit-7-links-1440.png`,
`c3-builder-5-rows-1440.png`, `c3-builder-5-rows-390.png`); not committed.

## Cleanup

The fixture lives in `flamboyan_supplimit`, which belongs to this worktree. Drop the database
when the worktree is removed. U-05 submitted nothing.

## Sign-off

| Date | Tester | Commit | Result |
| --- | --- | --- | --- |
| 2026-11-13 | claude:claude-fable-5-2 (Playwright) | 357c7b1f | 5 Pass, 0 Fail, 3 Not run |
