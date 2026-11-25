import { bodyLimit } from "hono/body-limit";
import { REPORT_MAX_BODY_BYTES } from "@erp/shared/report/report.schema";
import { PayloadTooLargeError } from "../../../lib/errors.js";
import { RequestSupplierReportSchema } from "./supplier.schema.js";
import { reportPrintHandler, reportCsvHandler } from "./supplier.controller.js";
import { Hono } from "hono";
import { requirePerm } from "../../../middleware/permission.js";
import { validate } from "../../../lib/validator.js";
import {
    RequestSupplierSchema,
    QuerySupplierSchema,
    QuerySupplierFieldsSchema,
    ParamSupplierSchema,
} from "./supplier.schema.js";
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
} from "./supplier.controller.js";
import fragranceRoute from "./fragrance/fragrance.route.js";
import importRoute from "./import/import.route.js";
import sheetRoute from "./sheet/sheet.route.js";
import type { RequestUser } from "../../../types/index.js";

const supplierRoute = new Hono<{ Variables: { user: RequestUser } }>();

supplierRoute.post("/report/csv",
    requirePerm("supplier:read"),
    bodyLimit({ maxSize: REPORT_MAX_BODY_BYTES, onError: () => { throw new PayloadTooLargeError("Report body exceeds 16 MiB."); } }),
    validate("json", RequestSupplierReportSchema),
    reportCsvHandler,
);

supplierRoute.post("/report/print",
    requirePerm("supplier:read"),
    bodyLimit({ maxSize: REPORT_MAX_BODY_BYTES, onError: () => { throw new PayloadTooLargeError("Report body exceeds 16 MiB."); } }),
    validate("json", RequestSupplierReportSchema),
    reportPrintHandler,
);


// Fragrance sub-module — mount sebelum dynamic /:slug routes
supplierRoute.route("/fragrance", fragranceRoute);
supplierRoute.route("/import", importRoute);
supplierRoute.route("/sheet", sheetRoute);

supplierRoute.get(
    "/",
    requirePerm("supplier:read"),
    validate("query", QuerySupplierSchema),
    listHandler,
);

supplierRoute.post(
    "/",
    requirePerm("supplier:create"),
    validate("json", RequestSupplierSchema),
    createHandler,
);

// Static routes MUST be registered before dynamic /:slug
supplierRoute.delete(
    "/trash/clean",
    requirePerm("supplier:delete"),
    cleanTrashHandler,
);

supplierRoute.get(
    "/export",
    requirePerm("supplier:read"),
    validate("query", QuerySupplierFieldsSchema.omit({ page: true, take: true })),
    exportHandler,
);

// JSON counterpart of /export for the FE print column-picker — MUST be before /:slug
supplierRoute.get(
    "/export/print",
    requirePerm("supplier:read"),
    validate("query", QuerySupplierFieldsSchema.omit({ page: true, take: true })),
    exportRowsHandler,
);

// Dynamic /:slug routes
supplierRoute.get(
    "/:slug",
    requirePerm("supplier:read"),
    validate("param", ParamSupplierSchema),
    detailHandler,
);

supplierRoute.put(
    "/:slug",
    requirePerm("supplier:update"),
    validate("param", ParamSupplierSchema),
    validate("json", RequestSupplierSchema.partial()),
    updateHandler,
);

supplierRoute.delete(
    "/:slug",
    requirePerm("supplier:delete"),
    validate("param", ParamSupplierSchema),
    softDeleteHandler,
);

supplierRoute.post(
    "/:slug/restore",
    requirePerm("supplier:restore"),
    validate("param", ParamSupplierSchema),
    restoreHandler,
);

export default supplierRoute;
