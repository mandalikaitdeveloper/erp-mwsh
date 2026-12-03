import { Hono } from "hono";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import type { RequestUser } from "../../../../types/index.js";
import { requirePerm } from "../../../../middleware/permission.js";
import { validate } from "../../../../lib/validator.js";
import { QueryFgRecommendationSchema } from "./fg-recommendation.schema.js";
import { RequestFgRecommendationReportSchema } from "./fg-recommendation.schema.js";
import { REPORT_MAX_BODY_BYTES } from "@erp/shared/report/report.schema";
import { bodyLimit } from "hono/body-limit";
import { PayloadTooLargeError } from "../../../../lib/errors.js";
import { listHandler, reportCsvHandler, reportPrintHandler } from "./fg-recommendation.controller.js";

const route = new Hono<{ Variables: { user: RequestUser } }>();
route.post("/report/print", requirePerm(PERMISSIONS.forecast.fgRecommendationRead), bodyLimit({ maxSize: REPORT_MAX_BODY_BYTES, onError: () => { throw new PayloadTooLargeError("Report body exceeds 16 MiB."); } }), validate("json", RequestFgRecommendationReportSchema), reportPrintHandler);
route.post("/report/csv", requirePerm(PERMISSIONS.forecast.fgRecommendationRead), bodyLimit({ maxSize: REPORT_MAX_BODY_BYTES, onError: () => { throw new PayloadTooLargeError("Report body exceeds 16 MiB."); } }), validate("json", RequestFgRecommendationReportSchema), reportCsvHandler);
route.get("/", requirePerm(PERMISSIONS.forecast.fgRecommendationRead), validate("query", QueryFgRecommendationSchema), listHandler);
export default route;
