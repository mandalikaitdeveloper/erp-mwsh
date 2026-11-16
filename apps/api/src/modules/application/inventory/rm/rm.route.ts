import { bodyLimit } from "hono/body-limit";
import { REPORT_MAX_BODY_BYTES } from "@erp/shared/report/report.schema";
import { PayloadTooLargeError } from "../../../../lib/errors.js";
import { RequestRMReportSchema } from "./rm.schema.js";
import { reportPrintHandler, reportCsvHandler } from "./rm.controller.js";
import { Hono } from "hono";
import { requirePerm } from "../../../../middleware/permission.js";
import { validate } from "../../../../lib/validator.js";
import { RequestRMSchema, RequestRMSupplierRowsSchema, QueryRMSchema, ParamRMSchema, RequestRMBulkForecastSchema, RequestRMStatusSchema } from "./rm.schema.js";
import { rmWriteBodyLimit } from "../shared/write-body-limit.shared.js";
import {
    listHandler, detailHandler, createHandler, updateHandler, changeStatusHandler,
    softDeleteHandler, restoreHandler, forceDeleteHandler, cleanHandler,
    exportCsvHandler, exportRowsHandler, setForecastEligibilityHandler,
} from "./rm.controller.js";
import importRoute from "./import/import.route.js";
import sheetRoute from "./sheet/sheet.route.js";
import rmStockRoute from "./stock/stock.route.js";
import fgRoleRoute from "./fg-role/fg-role.route.js";
import type { RequestUser } from "../../../../types/index.js";

const rmRoute = new Hono<{ Variables: { user: RequestUser } }>();

rmRoute.post("/report/csv",
    requirePerm("inventory:rm:read"),
    bodyLimit({ maxSize: REPORT_MAX_BODY_BYTES, onError: () => { throw new PayloadTooLargeError("Report body exceeds 16 MiB."); } }),
    validate("json", RequestRMReportSchema),
    reportCsvHandler,
);

rmRoute.post("/report/print",
    requirePerm("inventory:rm:read"),
    bodyLimit({ maxSize: REPORT_MAX_BODY_BYTES, onError: () => { throw new PayloadTooLargeError("Report body exceeds 16 MiB."); } }),
    validate("json", RequestRMReportSchema),
    reportPrintHandler,
);


// Specific paths — MUST come before /:slug
rmRoute.route("/import", importRoute);
rmRoute.route("/sheet", sheetRoute);
rmRoute.route("/stock", rmStockRoute);
// POST and DELETE /:slug/fg-role (item master api.md "New endpoints").
rmRoute.route("/", fgRoleRoute);

rmRoute.get("/export",
    requirePerm("inventory:rm:read"),
    validate("query", QueryRMSchema),
    exportCsvHandler,
);

// JSON counterpart of /export for the FE print column-picker — MUST be before /:slug
rmRoute.get("/export/print",
    requirePerm("inventory:rm:read"),
    validate("query", QueryRMSchema),
    exportRowsHandler,
);

rmRoute.delete("/clean",
    requirePerm("inventory:rm:delete"),
    cleanHandler,
);

rmRoute.patch("/restore/:slug",
    requirePerm("inventory:rm:delete"),
    validate("param", ParamRMSchema),
    restoreHandler,
);

rmRoute.delete("/force/:slug",
    requirePerm("inventory:rm:delete"),
    validate("param", ParamRMSchema),
    forceDeleteHandler,
);

// IM3, IM5: the service also checks the write key of every other active role after the item lock.
rmRoute.patch("/status/:slug",
    requirePerm("inventory:rm:write"),
    validate("param", ParamRMSchema),
    validate("json", RequestRMStatusSchema),
    changeStatusHandler,
);

rmRoute.patch("/forecast-eligibility",
    requirePerm("inventory:rm:write"),
    validate("json", RequestRMBulkForecastSchema),
    setForecastEligibilityHandler,
);

// Collection routes
rmRoute.get("/",
    requirePerm("inventory:rm:read"),
    validate("query", QueryRMSchema),
    listHandler,
);

rmRoute.post("/",
    requirePerm("inventory:rm:write"),
    rmWriteBodyLimit,
    validate("json", RequestRMSchema),
    createHandler,
);

// Resource routes — /:slug last
rmRoute.put("/:slug",
    requirePerm("inventory:rm:write"),
    validate("param", ParamRMSchema),
    rmWriteBodyLimit,
    // H01: the update body is derived inline; its supplier rows have their own request cap (BR4).
    validate("json", RequestRMSchema.partial().extend({ suppliers: RequestRMSupplierRowsSchema.optional() })),
    updateHandler,
);

rmRoute.get("/:slug",
    requirePerm("inventory:rm:read"),
    validate("param", ParamRMSchema),
    detailHandler,
);

rmRoute.delete("/:slug",
    requirePerm("inventory:rm:delete"),
    validate("param", ParamRMSchema),
    softDeleteHandler,
);

export default rmRoute;
