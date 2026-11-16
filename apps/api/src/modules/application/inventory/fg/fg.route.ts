import { bodyLimit } from "hono/body-limit";
import { REPORT_MAX_BODY_BYTES } from "@erp/shared/report/report.schema";
import { PayloadTooLargeError } from "../../../../lib/errors.js";
import { RequestFGReportSchema } from "./fg.schema.js";
import { reportPrintHandler, reportCsvHandler } from "./fg.controller.js";
import { RequestFGGroupingChangeSchema } from "@erp/shared/inventory/fg/grouping/grouping.schema";
import { Hono } from "hono";
import { requirePerm } from "../../../../middleware/permission.js";
import { validate } from "../../../../lib/validator.js";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import {
    RequestFGSchema,
    QueryFGSchema,
    ParamFGSchema,
    RequestFGBulkForecastSchema,
    RequestFGBulkStatusSchema,
} from "./fg.schema.js";
import {
    listHandler,
    detailHandler,
    createHandler,
    updateHandler,
    changeStatusHandler,
    changeBulkStatusHandler,
    setForecastEligibilityHandler,
    softDeleteHandler,
    restoreHandler,
    cleanHandler,
    exportCsvHandler,
    exportRowsHandler,
} from "./fg.controller.js";
import type { RequestUser } from "../../../../types/index.js";
import sheetRoute from "./sheet/sheet.route.js";
import importRoute from "./import/import.route.js";
import fgStockRoute from "./stock/stock.route.js";
import builderRoute from "./builder/builder.route.js";
import rmRoleRoute from "./rm-role/rm-role.route.js";
import fgSupplierRoute from "./supplier/fg-supplier.route.js";

const fgRoute = new Hono<{ Variables: { user: RequestUser } }>();

fgRoute.post("/report/csv",
    requirePerm("inventory:fg:read"),
    bodyLimit({ maxSize: REPORT_MAX_BODY_BYTES, onError: () => { throw new PayloadTooLargeError("Report body exceeds 16 MiB."); } }),
    validate("json", RequestFGReportSchema),
    reportCsvHandler,
);

fgRoute.post("/report/print",
    requirePerm("inventory:fg:read"),
    bodyLimit({ maxSize: REPORT_MAX_BODY_BYTES, onError: () => { throw new PayloadTooLargeError("Report body exceeds 16 MiB."); } }),
    validate("json", RequestFGReportSchema),
    reportPrintHandler,
);


// Sub-routers — MUST be before /:slug
fgRoute.route("/builder", builderRoute);
fgRoute.route("/sheet", sheetRoute);
fgRoute.route("/import", importRoute);
fgRoute.route("/stock", fgStockRoute);
// POST and DELETE /:slug/rm-role (item master api.md "New endpoints"; replaces POST /:slug/paired-rm).
fgRoute.route("/", rmRoleRoute);
// GET and PUT /:slug/suppliers: supplier prices of an FG-only item (IM26).
fgRoute.route("/", fgSupplierRoute);

fgRoute.get(
    "/",
    requirePerm(PERMISSIONS.inventory.fgRead),
    validate("query", QueryFGSchema),
    listHandler,
);

fgRoute.post(
    "/",
    requirePerm(PERMISSIONS.inventory.fgWrite),
    validate("json", RequestFGSchema),
    createHandler,
);

// MUST be before /:slug
fgRoute.get(
    "/export",
    requirePerm(PERMISSIONS.inventory.fgRead),
    validate("query", QueryFGSchema),
    exportCsvHandler,
);

// JSON counterpart of /export for the FE print column-picker — MUST be before /:slug
fgRoute.get(
    "/export/print",
    requirePerm(PERMISSIONS.inventory.fgRead),
    validate("query", QueryFGSchema),
    exportRowsHandler,
);

fgRoute.patch(
    "/status/:slug",
    requirePerm(PERMISSIONS.inventory.fgWrite),
    validate("param", ParamFGSchema),
    validate("query", QueryFGSchema.pick({ status: true }).required()),
    changeStatusHandler,
);

fgRoute.patch(
    "/bulk/status",
    requirePerm(PERMISSIONS.inventory.fgWrite),
    bodyLimit({
        maxSize: 512 * 1024,
        onError: () => { throw new PayloadTooLargeError("Permintaan ubah status melebihi 512 KiB."); },
    }),
    validate("json", RequestFGBulkStatusSchema),
    changeBulkStatusHandler,
);

fgRoute.patch(
    "/forecast-eligibility",
    requirePerm(PERMISSIONS.inventory.fgWrite),
    validate("json", RequestFGBulkForecastSchema),
    setForecastEligibilityHandler,
);

// api.md "Permission matrix": restore matches Trash (inventory:fg:delete); the service also needs the
// delete key of every other active role after the item lock (IM5).
fgRoute.patch(
    "/restore/:slug",
    requirePerm(PERMISSIONS.inventory.fgDelete),
    validate("param", ParamFGSchema),
    restoreHandler,
);

fgRoute.delete(
    "/clean",
    requirePerm(PERMISSIONS.inventory.fgDelete),
    cleanHandler,
);

// Dynamic routes AFTER specific ones
fgRoute.get(
    "/:slug",
    requirePerm(PERMISSIONS.inventory.fgRead),
    validate("param", ParamFGSchema),
    detailHandler,
);

fgRoute.patch(
    "/:slug",
    requirePerm(PERMISSIONS.inventory.fgWrite),
    validate("param", ParamFGSchema),
    validate("json", RequestFGSchema.omit({ forecast_group: true }).partial().extend({ forecast_group_change: RequestFGGroupingChangeSchema.optional() }).strict()),
    updateHandler,
);

fgRoute.delete(
    "/:slug",
    requirePerm(PERMISSIONS.inventory.fgDelete),
    validate("param", ParamFGSchema),
    softDeleteHandler,
);

export default fgRoute;
