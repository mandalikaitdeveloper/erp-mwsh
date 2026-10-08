import { bodyLimit } from "hono/body-limit";
import { REPORT_MAX_BODY_BYTES } from "@erp/shared/report/report.schema";
import { PayloadTooLargeError } from "../../../../../lib/errors.js";
import { RequestRMIssuanceReportSchema, RequestRMIssuanceRekapReportSchema } from "./issuance.schema.js";
import { reportPrintHandler, reportCsvHandler, reportRekapPrintHandler, reportRekapCsvHandler } from "./issuance.controller.js";
import { Hono } from "hono";
import { requirePerm } from "../../../../../middleware/permission.js";
import { validate } from "../../../../../lib/validator.js";
import {
    RequestRMIssuanceSchema, QueryRMIssuanceSchema, QueryRMIssuanceRekapSchema,
    RequestRMIssuanceLockSchema,
} from "./issuance.schema.js";
import {
    listHandler, rekapHandler, bulkUpsertHandler, lockHandler,
    exportCsvHandler, exportRekapCsvHandler,
} from "./issuance.controller.js";
import importRoute from "./import/import.route.js";
import type { RequestUser } from "../../../../../types/index.js";

const rmIssuanceRoute = new Hono<{ Variables: { user: RequestUser } }>();

rmIssuanceRoute.post("/report/print",
    requirePerm("inventory:rm-issuance:read"),
    bodyLimit({ maxSize: REPORT_MAX_BODY_BYTES, onError: () => { throw new PayloadTooLargeError("Report body exceeds 16 MiB."); } }),
    validate("json", RequestRMIssuanceReportSchema),
    reportPrintHandler,
);

rmIssuanceRoute.post("/report/csv",
    requirePerm("inventory:rm-issuance:export"),
    bodyLimit({ maxSize: REPORT_MAX_BODY_BYTES, onError: () => { throw new PayloadTooLargeError("Report body exceeds 16 MiB."); } }),
    validate("json", RequestRMIssuanceReportSchema),
    reportCsvHandler,
);

rmIssuanceRoute.post("/rekap/report/print",
    requirePerm("inventory:rm-issuance:read"),
    bodyLimit({ maxSize: REPORT_MAX_BODY_BYTES, onError: () => { throw new PayloadTooLargeError("Report body exceeds 16 MiB."); } }),
    validate("json", RequestRMIssuanceRekapReportSchema),
    reportRekapPrintHandler,
);

rmIssuanceRoute.post("/rekap/report/csv",
    requirePerm("inventory:rm-issuance:export"),
    bodyLimit({ maxSize: REPORT_MAX_BODY_BYTES, onError: () => { throw new PayloadTooLargeError("Report body exceeds 16 MiB."); } }),
    validate("json", RequestRMIssuanceRekapReportSchema),
    reportRekapCsvHandler,
);

rmIssuanceRoute.route("/import", importRoute);

rmIssuanceRoute.get("/rekap/export",
    requirePerm("inventory:rm-issuance:export"),
    validate("query", QueryRMIssuanceRekapSchema, 400),
    exportRekapCsvHandler,
);

rmIssuanceRoute.get("/export",
    requirePerm("inventory:rm-issuance:export"),
    validate("query", QueryRMIssuanceSchema, 400),
    exportCsvHandler,
);

rmIssuanceRoute.get("/rekap",
    requirePerm("inventory:rm-issuance:read"),
    validate("query", QueryRMIssuanceRekapSchema, 400),
    rekapHandler,
);

rmIssuanceRoute.post("/lock",
    requirePerm("inventory:rm-issuance:lock"),
    validate("json", RequestRMIssuanceLockSchema, 400),
    lockHandler,
);

rmIssuanceRoute.get("/",
    requirePerm("inventory:rm-issuance:read"),
    validate("query", QueryRMIssuanceSchema, 400),
    listHandler,
);

rmIssuanceRoute.put("/",
    requirePerm("inventory:rm-issuance:write"),
    validate("json", RequestRMIssuanceSchema, 400),
    bulkUpsertHandler,
);

rmIssuanceRoute.delete("/", (c) => c.notFound());

export default rmIssuanceRoute;
