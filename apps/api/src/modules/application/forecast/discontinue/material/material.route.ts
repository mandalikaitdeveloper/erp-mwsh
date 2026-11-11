import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { REPORT_MAX_BODY_BYTES } from "@erp/shared/report/report.schema";
import { PayloadTooLargeError } from "../../../../../lib/errors.js";
import { validate } from "../../../../../lib/validator.js";
import { requirePerm } from "../../../../../middleware/permission.js";
import { rateLimiter } from "../../../../../middleware/rate.limit.js";
import type { RequestUser } from "../../../../../types/index.js";
import {
    QueryDiscontinueMaterialSchema,
    RequestDiscontinueMaterialReportSchema,
    RequestDiscontinueWorkOrderSaveSchema,
} from "./material.schema.js";
import { listHandler, reportCsvHandler, saveWorkOrdersHandler } from "./material.controller.js";

const materialRoute = new Hono<{ Variables: { user: RequestUser } }>();

// S15: exports are abuse-prone; 30 per account per minute.
const limitExports = rateLimiter({ namespace: "forecast-discontinue-report", maxRequests: 30, interval: 60, temporaryBlockDuration: 0, enableBlocking: false });
const reportBodyLimit = bodyLimit({ maxSize: REPORT_MAX_BODY_BYTES, onError: () => { throw new PayloadTooLargeError("Report body exceeds 16 MiB."); } });

// D4: read with forecast:rm:read; the Work Order save with forecast:rm:workorder-write.
materialRoute.get("/", requirePerm("forecast:rm:read"), validate("query", QueryDiscontinueMaterialSchema, 400), listHandler);
materialRoute.post("/work-orders", requirePerm("forecast:rm:workorder-write"), validate("json", RequestDiscontinueWorkOrderSaveSchema, 400), saveWorkOrdersHandler);
materialRoute.post("/report/csv", requirePerm("forecast:rm:read"), limitExports, reportBodyLimit, validate("json", RequestDiscontinueMaterialReportSchema, 400), reportCsvHandler);

export default materialRoute;
