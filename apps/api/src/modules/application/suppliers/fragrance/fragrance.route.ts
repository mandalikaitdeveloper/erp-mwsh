import { bodyLimit } from "hono/body-limit";
import { REPORT_MAX_BODY_BYTES } from "@erp/shared/report/report.schema";
import { PayloadTooLargeError } from "../../../../lib/errors.js";
import { RequestFragranceReportSchema } from "./fragrance.schema.js";
import { reportPrintHandler, reportCsvHandler } from "./fragrance.controller.js";
import { Hono } from "hono";
import { requirePerm } from "../../../../middleware/permission.js";
import { validate } from "../../../../lib/validator.js";
import {
    RequestFragranceSchema,
    QueryFragranceSchema,
    QueryFragranceFieldsSchema,
    ParamFragranceSchema,
} from "./fragrance.schema.js";
import {
    listHandler,
    detailHandler,
    createHandler,
    updateHandler,
    softDeleteHandler,
    restoreHandler,
    cleanTrashHandler,
    exportHandler,
    exportRowsHandler,
} from "./fragrance.controller.js";
import fragImportRoute from "./import/import.route.js";
import sheetRoute from "./sheet/sheet.route.js";
import type { RequestUser } from "../../../../types/index.js";

const fragranceRoute = new Hono<{ Variables: { user: RequestUser } }>();

fragranceRoute.post("/report/csv",
    requirePerm("supplier:fragrance:read"),
    bodyLimit({ maxSize: REPORT_MAX_BODY_BYTES, onError: () => { throw new PayloadTooLargeError("Report body exceeds 16 MiB."); } }),
    validate("json", RequestFragranceReportSchema),
    reportCsvHandler,
);

fragranceRoute.post("/report/print",
    requirePerm("supplier:fragrance:read"),
    bodyLimit({ maxSize: REPORT_MAX_BODY_BYTES, onError: () => { throw new PayloadTooLargeError("Report body exceeds 16 MiB."); } }),
    validate("json", RequestFragranceReportSchema),
    reportPrintHandler,
);


fragranceRoute.get("/",
    requirePerm("supplier:fragrance:read"),
    validate("query", QueryFragranceSchema),
    listHandler,
);

fragranceRoute.post("/",
    requirePerm("supplier:fragrance:create"),
    validate("json", RequestFragranceSchema),
    createHandler,
);

// Static route HARUS sebelum dynamic /:slug — Hono top-down match
fragranceRoute.delete("/trash/clean",
    requirePerm("supplier:fragrance:delete"),
    cleanTrashHandler,
);

fragranceRoute.get("/export",
    requirePerm("supplier:fragrance:read"),
    validate("query", QueryFragranceFieldsSchema.omit({ page: true, take: true })),
    exportHandler,
);

// JSON counterpart of /export for the FE print column-picker — MUST be before /:slug
fragranceRoute.get("/export/print",
    requirePerm("supplier:fragrance:read"),
    validate("query", QueryFragranceFieldsSchema.omit({ page: true, take: true })),
    exportRowsHandler,
);

fragranceRoute.route("/import", fragImportRoute);
fragranceRoute.route("/sheet", sheetRoute);

fragranceRoute.get("/:slug",
    requirePerm("supplier:fragrance:read"),
    validate("param", ParamFragranceSchema),
    detailHandler,
);

fragranceRoute.put("/:slug",
    requirePerm("supplier:fragrance:update"),
    validate("param", ParamFragranceSchema),
    validate("json", RequestFragranceSchema.partial()),
    updateHandler,
);

fragranceRoute.delete("/:slug",
    requirePerm("supplier:fragrance:delete"),
    validate("param", ParamFragranceSchema),
    softDeleteHandler,
);

fragranceRoute.post("/:slug/restore",
    requirePerm("supplier:fragrance:restore"),
    validate("param", ParamFragranceSchema),
    restoreHandler,
);

export default fragranceRoute;
