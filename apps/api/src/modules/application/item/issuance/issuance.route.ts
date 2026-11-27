import { Hono, type MiddlewareHandler } from "hono";
import { bodyLimit } from "hono/body-limit";
import { REPORT_MAX_BODY_BYTES } from "@erp/shared/report/report.schema";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { PayloadTooLargeError } from "../../../../lib/errors.js";
import { validate } from "../../../../lib/validator.js";
import { requirePerm } from "../../../../middleware/permission.js";
import { rateLimiter } from "../../../../middleware/rate.limit.js";
import importRoute from "./import/import.route.js";
import { createIssuanceHandlers } from "./issuance.controller.js";
import { clientIpIdentity } from "./issuance-report.shared.js";
import {
    QueryItemIssuanceEntrySchema,
    QueryItemIssuanceItemsSchema,
    QueryItemIssuanceRekapSchema,
    QueryItemIssuanceSchema,
    RequestItemIssuanceLockSchema,
    RequestSaveItemIssuanceFgSchema,
    RequestItemIssuanceRekapReportFgSchema,
    RequestItemIssuanceRekapReportRmSchema,
    RequestItemIssuanceReportFgSchema,
    RequestItemIssuanceReportRmSchema,
    RequestSaveItemIssuanceRmSchema,
} from "./issuance.schema.js";

// S06: the body limit comes before `validate`, so a body over 16 MiB answers 413 first.
const reportBodyLimit = bodyLimit({
    maxSize: REPORT_MAX_BODY_BYTES,
    onError: () => { throw new PayloadTooLargeError("Report body exceeds 16 MiB."); },
});

// Security F2, S15: each report reads up to 50,000 rows; 30 per account per minute and 30 per client IP per minute
// (rules.md S15: per account and per IP). NODE_ENV=test skips both (L190).
const limitReportsPerAccount = rateLimiter({ namespace: "item-issuance-report", maxRequests: 30, interval: 60, temporaryBlockDuration: 0, enableBlocking: false });
const limitReportsPerIp = rateLimiter({ namespace: "item-issuance-report-ip", maxRequests: 30, interval: 60, temporaryBlockDuration: 0, enableBlocking: false, identify: clientIpIdentity });
const limitReports: MiddlewareHandler = async (c, next) => {
    await limitReportsPerAccount(c, async () => { await limitReportsPerIp(c, next); });
};

// Each type has its own keys (BR14). Static paths come before `/`; the `/` routes match one path only.
const item = PERMISSIONS.item;

const fgHandlers = createIssuanceHandlers("FG");
const fgIssuanceRoute = new Hono();
fgIssuanceRoute.post("/report/csv", requirePerm(item.fgIssuanceExport), limitReports, reportBodyLimit, validate("json", RequestItemIssuanceReportFgSchema), fgHandlers.reportCsv);
fgIssuanceRoute.post("/report/print", requirePerm(item.fgIssuanceRead), limitReports, reportBodyLimit, validate("json", RequestItemIssuanceReportFgSchema), fgHandlers.reportPrint);
fgIssuanceRoute.post("/rekap/report/csv", requirePerm(item.fgIssuanceExport), limitReports, reportBodyLimit, validate("json", RequestItemIssuanceRekapReportFgSchema), fgHandlers.rekapReportCsv);
fgIssuanceRoute.post("/rekap/report/print", requirePerm(item.fgIssuanceRead), limitReports, reportBodyLimit, validate("json", RequestItemIssuanceRekapReportFgSchema), fgHandlers.rekapReportPrint);
fgIssuanceRoute.get("/rekap", requirePerm(item.fgIssuanceRead), validate("query", QueryItemIssuanceRekapSchema), fgHandlers.rekap);
fgIssuanceRoute.get("/entry", requirePerm(item.fgIssuanceWrite), validate("query", QueryItemIssuanceEntrySchema), fgHandlers.entry);
fgIssuanceRoute.get("/items", requirePerm(item.fgIssuanceWrite), validate("query", QueryItemIssuanceItemsSchema), fgHandlers.items);
fgIssuanceRoute.post("/lock", requirePerm(item.fgIssuanceLock), validate("json", RequestItemIssuanceLockSchema), fgHandlers.lock);
fgIssuanceRoute.get("/", requirePerm(item.fgIssuanceRead), validate("query", QueryItemIssuanceSchema), fgHandlers.list);
fgIssuanceRoute.put("/", requirePerm(item.fgIssuanceWrite), validate("json", RequestSaveItemIssuanceFgSchema), fgHandlers.save);

const rmHandlers = createIssuanceHandlers("RM");
const rmIssuanceRoute = new Hono();
rmIssuanceRoute.post("/report/csv", requirePerm(item.rmIssuanceExport), limitReports, reportBodyLimit, validate("json", RequestItemIssuanceReportRmSchema), rmHandlers.reportCsv);
rmIssuanceRoute.post("/report/print", requirePerm(item.rmIssuanceRead), limitReports, reportBodyLimit, validate("json", RequestItemIssuanceReportRmSchema), rmHandlers.reportPrint);
rmIssuanceRoute.post("/rekap/report/csv", requirePerm(item.rmIssuanceExport), limitReports, reportBodyLimit, validate("json", RequestItemIssuanceRekapReportRmSchema), rmHandlers.rekapReportCsv);
rmIssuanceRoute.post("/rekap/report/print", requirePerm(item.rmIssuanceRead), limitReports, reportBodyLimit, validate("json", RequestItemIssuanceRekapReportRmSchema), rmHandlers.rekapReportPrint);
rmIssuanceRoute.get("/rekap", requirePerm(item.rmIssuanceRead), validate("query", QueryItemIssuanceRekapSchema), rmHandlers.rekap);
rmIssuanceRoute.get("/entry", requirePerm(item.rmIssuanceWrite), validate("query", QueryItemIssuanceEntrySchema), rmHandlers.entry);
rmIssuanceRoute.get("/items", requirePerm(item.rmIssuanceWrite), validate("query", QueryItemIssuanceItemsSchema), rmHandlers.items);
rmIssuanceRoute.post("/lock", requirePerm(item.rmIssuanceLock), validate("json", RequestItemIssuanceLockSchema), rmHandlers.lock);
rmIssuanceRoute.get("/", requirePerm(item.rmIssuanceRead), validate("query", QueryItemIssuanceSchema), rmHandlers.list);
rmIssuanceRoute.put("/", requirePerm(item.rmIssuanceWrite), validate("json", RequestSaveItemIssuanceRmSchema), rmHandlers.save);

const issuanceRoute = new Hono();
issuanceRoute.route("/fg", fgIssuanceRoute);
issuanceRoute.route("/rm", rmIssuanceRoute);
// `/{type}/import/*` paths: they have more segments than the `/{type}` routes above.
issuanceRoute.route("/", importRoute);

export default issuanceRoute;
