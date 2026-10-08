import { bodyLimit } from "hono/body-limit";
import { REPORT_MAX_BODY_BYTES } from "@erp/shared/report/report.schema";
import { PayloadTooLargeError } from "../../../../../lib/errors.js";
import { RequestFGIssuanceReportSchema, RequestFGIssuanceRekapReportSchema } from "./issuance.schema.js";
import { reportPrintHandler, reportCsvHandler, reportRekapPrintHandler, reportRekapCsvHandler } from "./issuance.controller.js";
import { Hono } from "hono";
import { requirePerm } from "../../../../../middleware/permission.js";
import { validate } from "../../../../../lib/validator.js";
import {
    RequestFGIssuanceSchema, QueryFGIssuanceSchema, QueryFGIssuanceRekapSchema,
    RequestFGIssuanceLockSchema,
} from "./issuance.schema.js";
import {
    listHandler, rekapHandler, bulkUpsertHandler, lockHandler,
    exportCsvHandler, exportRekapCsvHandler,
} from "./issuance.controller.js";
import type { RequestUser } from "../../../../../types/index.js";
import importRoute from "./import/import.route.js";

const issuanceRoute = new Hono<{ Variables: { user: RequestUser } }>();

issuanceRoute.post("/report/print",
    requirePerm("inventory:fg-issuance:read"),
    bodyLimit({ maxSize: REPORT_MAX_BODY_BYTES, onError: () => { throw new PayloadTooLargeError("Report body exceeds 16 MiB."); } }),
    validate("json", RequestFGIssuanceReportSchema),
    reportPrintHandler,
);

issuanceRoute.post("/report/csv",
    requirePerm("inventory:fg-issuance:export"),
    bodyLimit({ maxSize: REPORT_MAX_BODY_BYTES, onError: () => { throw new PayloadTooLargeError("Report body exceeds 16 MiB."); } }),
    validate("json", RequestFGIssuanceReportSchema),
    reportCsvHandler,
);

issuanceRoute.post("/rekap/report/print",
    requirePerm("inventory:fg-issuance:read"),
    bodyLimit({ maxSize: REPORT_MAX_BODY_BYTES, onError: () => { throw new PayloadTooLargeError("Report body exceeds 16 MiB."); } }),
    validate("json", RequestFGIssuanceRekapReportSchema),
    reportRekapPrintHandler,
);

issuanceRoute.post("/rekap/report/csv",
    requirePerm("inventory:fg-issuance:export"),
    bodyLimit({ maxSize: REPORT_MAX_BODY_BYTES, onError: () => { throw new PayloadTooLargeError("Report body exceeds 16 MiB."); } }),
    validate("json", RequestFGIssuanceRekapReportSchema),
    reportRekapCsvHandler,
);

issuanceRoute.route("/import", importRoute);

issuanceRoute.get("/rekap/export",
    requirePerm("inventory:fg-issuance:export"),
    validate("query", QueryFGIssuanceRekapSchema, 400),
    exportRekapCsvHandler,
);

issuanceRoute.get("/export",
    requirePerm("inventory:fg-issuance:export"),
    validate("query", QueryFGIssuanceSchema, 400),
    exportCsvHandler,
);

issuanceRoute.get("/rekap",
    requirePerm("inventory:fg-issuance:read"),
    validate("query", QueryFGIssuanceRekapSchema, 400),
    rekapHandler,
);

issuanceRoute.post("/lock",
    requirePerm("inventory:fg-issuance:lock"),
    validate("json", RequestFGIssuanceLockSchema, 400),
    lockHandler,
);

issuanceRoute.get("/",
    requirePerm("inventory:fg-issuance:read"),
    validate("query", QueryFGIssuanceSchema, 400),
    listHandler,
);

issuanceRoute.put("/",
    requirePerm("inventory:fg-issuance:write"),
    validate("json", RequestFGIssuanceSchema, 400),
    bulkUpsertHandler,
);

issuanceRoute.delete("/", (c) => c.notFound());

export default issuanceRoute;
