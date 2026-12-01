# CODE review r1 — unit conversion, track fe

Reviewed SHA: 66e383e53 (branch `feature/uom-conversion-fe`, diff `971a65c6e..66e383e53`, 38 files) · Reviewer: claude:sonnet, effort medium (Orca workers, detached review worktree, 7 slices) · Builder: codex:gpt-6.1-terra · Date: 2026-12-01

The full replies are in the Orca run run_5590a9784aa4 (dispatches ctx_62fefc7acd93, ctx_e77d572098e1, ctx_f799375a624f, ctx_9417cabfede0, ctx_99d3f3b71830, ctx_0595ebd569da, ctx_9d7f258cb47f). Each finding below keeps the reviewer's evidence in short form.

| Slice | Verdict | Findings |
|---|---|---|
| 1 service, queries, hooks | REVISE | S1-F1 low |
| 2 route, unit page, list, columns | REVISE | S2-F1 medium, S2-F2..F4 low |
| 3 sheet, level rows, check, form schema, format | REVISE | S3-F1 medium, S3-F2..F5 low |
| 4 sheet test, item field, item queries and service | REVISE | S4-F1 medium, S4-F2..F3 low |
| 5 item converters and panels | REVISE | S5-F1 medium, S5-F2..F3 low |
| 6 converter tests, fixtures, delete conflict | APPROVED | S6-F1..F2 low |
| 7 stubbed item UI tests, security evidence | APPROVED | none |

## Findings and dispositions

| ID | Sev. | Rule | Finding (short) | Disposition |
|---|---|---|---|---|
| S1-F1 | low | FQ01 | No test of the delete error path into `errorAtom` (409 message, BR12, AC15) | accepted (fix-A) |
| S2-F1 | medium | FD04 | Konversi search writes the shared URL `search` on every key stroke, no debounce; the Satuan loader and query run with that filter | accepted (fix-A): own param `conversion_search`, debounced with `useDebouncedUrlInput`; the Satuan list keeps `search` |
| S2-F2 | low | FT02 | Component re-parses the URL with a local Zod object | accepted (fix-A): read the route search (`Route.useSearch()` or `useSearch({ from })`) |
| S2-F3 | low | FU08 | No tests for Lihat vs Ubah, Hapus hidden, empty state without create, header label per tab, error state | accepted (fix-A) |
| S2-F4 | low | DS-F02, FU01 | Empty-state button is a second primary; error state has no retry; columns rebuilt every render | accepted (fix-A): outline button, Alert with "Coba lagi", `useMemo` |
| S3-F1 | medium | FF07, FU05 | Enter in "Jumlah" submits the sheet form (save and close) | accepted (fix-A): Cek hitung outside the `<form>` or Enter runs the check; test |
| S3-F2 | low | FF05 | A stored parent stays when the base or an earlier child changes; server 422 path not mappable | accepted (fix-A): clear invalid later parents; test |
| S3-F3 | low | FU04 | Loading text instead of skeleton and spinner; unit lookup has no loading or error state | accepted (fix-A) |
| S3-F4 | low | FF01, FF02 | Plain FormField instead of `*Form` wrappers; no-op `.extend({})`; create form schema carries `version` | accepted (fix-A): `InputForm` for Nama, drop the no-op extend and `version` from the create form, comment the level-row exception |
| S3-F5 | low | testing | Missing tests: Buang, 409 branches, remove row and 19-level limit, load error retry, stale Cek hitung result after input change | accepted (fix-A): also hide a result whose inputs changed |
| S4-F1 | medium | FT05 | `useEffect` clears `unit_conversion_id` after a unit change | accepted (fix-B): clear it in the unit field change handler; remove the effect |
| S4-F2 | low | FF01 | Field builds Controller + Select instead of `SelectForm` | accepted (fix-B) |
| S4-F3 | low | testing | Sheet test 1 misnamed and does not isolate the duplicate and child = base rules; state reset not in `afterEach`; no "Muat lagi" or error tests for the item field | accepted (fix-A for the sheet test, fix-B for the item field) |
| S5-F1 | medium | FF05, N3 | An edit could clear a stored conversion when the list row lacks `unit_conversion` | **rejected**: the backend fills `unit_conversion` in the shared select for list and detail (`apps/api/src/modules/application/item/shared/item.shared.ts:67`, `:89`); list test `apps/api/src/test/item/item-unit-conversion.test.ts:269-270` asserts `{id, name}` and `null`. The mapper test is S5-F2 |
| S5-F2 / S6-F1 | low | FT03 | No mapper test for an item response that holds `unit_conversion` | accepted (fix-B) |
| S5-F3 | low | FT03 | `STEP_BY_FIELD` row for `unit_conversion_id` and the Tinjau id are untested | accepted (fix-B) |
| S6-F2 | low | FQ07 | Item list queryFn call list (page, take 100, `base_unit_id`) not asserted | accepted (fix-B) |

Open high or medium after the dispositions: 3 accepted mediums, fixed in fix-A and fix-B; round 2 reviews the delta.
