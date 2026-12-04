# Table report tests (CSV and print)

Test-first scope: `docs/conventions/testing-policy.md`. Existing evidence to copy:
`apps/api/src/test/reports/master-reports.{service,routes}.test.ts`,
`apps/web/src/test/reports/master-reports.service.test.ts`, `master-reports.test.tsx`,
`issuance-csv-actions.test.tsx`.

## Shared contract (`packages/shared`)

- `Request<X>ReportSchema`: ALL without `selected_ids`; SELECTED with 1–50,000 unique ids;
  rejects mixed scope, empty or duplicate ids, duplicate columns, unknown columns, and paging
  fields (`page`, `take`, `visibleColumns`).
- `Response<X>ReportSchema`: rejects an unknown column key and `total !== rows.length`.

## Backend (`apps/api/src/test/<module>/` or `apps/api/src/test/reports/`)

Service (real test database, T04):
1. ALL returns every row of the filter, not one page.
2. SELECTED returns only the selected rows, in the requested sort, with the id tie-break.
3. Over 50,000 rows → 400 before any row is read. Assert with a count above the cap, not by
   inserting 50,001 rows when a spy on `count` is enough.
4. A selected id outside the filter → 409.
5. No permitted column → 400.
6. CSV: starts with the BOM (`﻿`), lines end with CRLF, a cell `=HYPERLINK(...)` comes back
   escaped, a cell with a comma or quote is quoted.
7. Round trip: export → parse CSV → `<X>ImportRowSchema.safeParse(row)` succeeds for every row.

Routes (`app.request`, T02): 200 with `text/csv; charset=utf-8` and `attachment`; 401; 403
without the key; 413 over 16 MiB; 422 on a strict-schema failure; the activity log row exists
after a call.

`src/lib/table-report.ts` has its own test: `apps/api/src/test/lib/table-report.test.ts`.

Run: `bun run --cwd apps/api test src/test/reports/` (or the module folder).

## Frontend (`apps/web/src/test/<module>/` or `apps/web/src/test/reports/`)

- Service (FQ07): `vi.mock("@/lib/api")`; `apiFetchBlob` called once with
  `("/<base>/report/csv", { method: "POST", json })`; the print call parses the response and
  rejects a bad shape.
- Request builder: drops `page`, `take`, `visibleColumns`; keeps known columns only; ALL has no
  `selected_ids`; SELECTED deduplicates ids.
- Hook: a second click while pending sends no request; an `ApiClientError` sets the error
  message; success revokes the object URL (stub `URL.createObjectURL` and
  `URL.revokeObjectURL`).
- Selection: a filter change clears the selection; a page change keeps it.
- Shared helpers: `src/test/lib/{print-report,table-report}.test.ts`. Extend them only when you
  change the helper.
- Component test (`test:ui`) only for gating: the button is absent without the key (FQ02, FQ04).

Run: `bun run --cwd apps/web test:logic src/test/<module>`.

## Manual and UIT

- Open the CSV once in Excel or Numbers on macOS: accents and the first column header read
  correctly (BOM).
- QA report black box cases (`docs/qa/`, only when `docs/qa/README.md` requires a report): ALL with a filter, SELECTED across pages,
  selection reset after a filter change, user without the key, over-cap message, stale
  selection message.
- Ask the user before any browser run (FQ06).
