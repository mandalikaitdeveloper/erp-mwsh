# L129 — DataTable page sizes above the query take cap

Date: 2026-11-11 · Area: frontend · Source: user · Status: active
Keywords: pageLength, take, too_big, page-size, DataTable, DataTablePagination, VALIDATION_ERROR

## Symptom

On `/forecast/discontinue`, a page size of 250 or 500 returned 400 `VALIDATION_ERROR` with `too_big`, `maximum: 100`, path `take`. The user found it in use.

## Cause

`DataTablePagination` offers `[10, 25, 50, 100, 250, 500]` by default (`apps/web/src/components/ui/table/data-table-pagination.tsx:26`). The Discontinue tabs passed no `pageLength`, but `@erp/shared` capped `take` at 100. Other screens with a 100 cap pass `pageLength={[10, 25, 50, 100]}`.

## Rule

Give a DataTable a pageLength whose largest choice is at most the query take cap.

## Guard

None yet. Follow-up: a `frontend-ui` DataTable rule line, or an arch test that compares each DataTable `pageLength` with its query `take` cap.

## Evidence

Branch `bugfix/discontinue-page-size`: `31738683` (cap raised to 500 by user decision), tests `a4ea935c`, `5369b1d3`; plan `docs/plans/2026-11-11-discontinue-page-size.md`.
