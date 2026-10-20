# Print and Report — Backend

Canonical implementation: `apps/api/src/modules/application/suppliers/` (`supplier.route.ts`,
`supplier.controller.ts`, `supplier.service.ts` → `reportRows`). It is the smallest dataset that
uses every part of the contract. Document print data: `qc/handover/` (`printData`).

## Shared schema (contract task)

```ts
// packages/shared/src/<module>/<scope>.schema.ts
import { createReportRequestSchema, ResponseTableReportSchema } from "../report/report.schema.js";

export const X_REPORT_COLUMN_KEYS = ["code", "name", /* … */] as const;
const xReportColumns = z.enum(X_REPORT_COLUMN_KEYS);
const xReportQuery = z.object({ /* filters + sortBy (z.enum) + sortOrder; no page/take */ }).strict();

export const RequestXReportSchema = createReportRequestSchema(z.string().trim().min(1), xReportQuery, xReportColumns);
export type RequestXReportDTO = z.input<typeof RequestXReportSchema>;

export const ResponseXReportSchema = ResponseTableReportSchema.superRefine((report, context) => {
  report.columns.forEach((column, index) => {
    if (!xReportColumns.safeParse(column.key).success) context.addIssue({ code: "custom", path: ["columns", index, "key"], message: "Unknown column" });
  });
});
export type ResponseXReportDTO = z.infer<typeof ResponseXReportSchema>;
```

- The request DTO uses `z.input`; the response DTO uses `z.infer` (`docs/modules/table-reports.md`).
- The query schema holds JSON numbers and booleans. No `z.coerce` (H02).
- No `page`, `take`, `visibleColumns`, or legacy selection keys in the report query.

## Route

```ts
xRoute.post("/report/print",
    requirePerm("x:read"),                       // or a dedicated "x:export" key
    bodyLimit({ maxSize: REPORT_MAX_BODY_BYTES, onError: () => { throw new PayloadTooLargeError("Report body exceeds 16 MiB."); } }),
    validate("json", RequestXReportSchema),
    reportPrintHandler,
);
```

- Put the report routes **before** any `/:slug` route in the same router.
- `bodyLimit` comes before `validate`, so an oversize body returns 413, not 422 (S06).
- CSV uses the same request at `/report/csv` → `export-csv`.

## Controller

```ts
export const reportPrintHandler = async (c: Context) => {
    const request = getValidated<RequestXReportDTO>(c, "json");
    const data = await xService.reportRows(request);
    await logActivity(c, "CREATE", `Report x: print, scope=${request.scope}, columns=${request.columns?.length ?? "default"}`);
    return sendSuccess(c, data, 200);
};
```

The activity line holds metadata only: dataset, format, scope, and column count. No ids, no rows.

## Service

```ts
export const reportRows = async (request: RequestXReportDTO): Promise<ResponseXReportDTO> => prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SET TRANSACTION READ ONLY`;
    // 1. resolve allowed columns (permission projection when the dataset has one)
    // 2. count in id batches of 1,000 → assertReportSize(total)
    // 3. SELECTED: total !== selected.length → assertSelectedMembership(selected, [])
    // 4. read rows in batches; SELECTED → assertSelectedMembership(selected, foundIds)
    // 5. order: whitelisted column + unique tie-break ("slug" ASC); Prisma.sql only
    // 6. map rows to exactly the returned column keys; null for empty cells
    return { title, columns, rows, total: rows.length };
}, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, maxWait: 10_000, timeout: 120_000 });
```

Rules in this layer:
- **Count first** (S18). `assertReportSize(count)` from `src/lib/table-report.ts` throws 400 above
  `REPORT_MAX_ROWS`. Count expanded rows (for example recipe ingredients) before you load them.
- **Membership** (S18). `assertSelectedMembership(selected, found)` throws 409 when an id is gone
  or outside the current filter. Never silently drop ids.
- **No query per row** (D09). Use `in` batches of 1,000 ids or one `ANY(${ids}::text[])` query.
- **Raw SQL** only with `Prisma.sql` and a whitelisted sort column (D04, D05).
- **No columns allowed** → `BadRequestError("Tidak ada kolom laporan yang diizinkan.")`.
- A permission that hides columns (forecast columns on master FG/RM) is checked in the service,
  not only in the route (S05).

## Document print data

Use a separate endpoint only when the print needs data that the detail DTO does not hold, or a
separate permission. Example: `qc/handover/handover.route.ts`.

```ts
handoverRoute.get("/:slug/print-data",
    requirePerm(PERMISSIONS.qc.handoverRead),
    requirePerm(PERMISSIONS.qc.handoverPrint),
    validate("param", ParamQCHandoverSchema),
    printDataHandler,
);
```

- The service applies the same owner and scope checks as the detail read (S05).
- The DTO holds server values for names, approvers, times, and the status (S10). The frontend
  never builds a signature name from client state.
- A print-data GET changes no data, so it writes no activity log. The PO print reads the detail
  DTO it already has and needs no endpoint.

## Tests

- Service (`apps/api/src/test/reports/*.service.test.ts` or `src/test/<module>/`): ALL returns
  every filtered row in order; SELECTED returns only the selected rows; a stale id → 409; a count
  above the cap → 400; a forbidden column set → 400.
- Route (`*.routes.test.ts`): 200 with the envelope, 401, 403 for a user without the key, 413 for a
  body above 16 MiB, 422 for mixed scope or duplicate ids.
- `src/lib/table-report.ts` has its own test: `apps/api/src/test/lib/table-report.test.ts`.
