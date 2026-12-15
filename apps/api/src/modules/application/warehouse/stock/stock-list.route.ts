import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { REPORT_MAX_BODY_BYTES } from "@erp/shared/report/report.schema";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { PayloadTooLargeError } from "../../../../lib/errors.js";
import { requirePerm } from "../../../../middleware/permission.js";
import { rateLimiter } from "../../../../middleware/rate.limit.js";
import { validate } from "../../../../lib/validator.js";
import { limitTableReports } from "../../../../middleware/report-rate-limit.js";
import {
    ParamItemStockCardSchema,
    QueryItemStockCardSchema,
    QueryItemStockLocationsSchema,
    QueryItemStockSchema,
    QueryItemStockSummarySchema,
    RequestAdjustItemStockFgSchema,
    RequestAdjustItemStockRmSchema,
    RequestItemStockReportSchema,
    RequestItemStockSummaryReportSchema,
} from "./stock.schema.js";
import { createStockHandlers } from "./stock.controller.js";

// Item stock reads and writes (api.md → Endpoints). Static paths only; each type has its own keys (BR30 keys stay on the old stock).
// S15: list and summary reads share one budget of 60 per minute (api.md → Rate limits).
const route = new Hono();
const limitReads = rateLimiter({
    namespace: "warehouse-item-stock-read",
    maxRequests: 60,
    interval: 60,
    temporaryBlockDuration: 0,
    enableBlocking: false,
});
// S15: adjust posts stock and shares one budget of 30 per minute (api.md → Rate limits).
const limitWrites = rateLimiter({
    namespace: "warehouse-item-stock-write",
    maxRequests: 30,
    interval: 60,
    temporaryBlockDuration: 0,
    enableBlocking: false,
});
// S15: a report has its own budget of 30 per minute per account and per client IP (api.md → Rate limits).
const limitReports = limitTableReports("warehouse-item-stock-report");
// S06: the body limit comes before `validate`, so an oversized body answers 413 first.
const reportBodyLimit = bodyLimit({
    maxSize: REPORT_MAX_BODY_BYTES,
    onError: () => { throw new PayloadTooLargeError("Report body exceeds 16 MiB."); },
});
// S06: an adjust body is under 2 KB (a reason of 500 characters and the fixed fields). A larger body is refused before it is parsed.
const ITEM_STOCK_ADJUST_MAX_BODY_BYTES = 16 * 1024;
const adjustBodyLimit = bodyLimit({
    maxSize: ITEM_STOCK_ADJUST_MAX_BODY_BYTES,
    onError: () => { throw new PayloadTooLargeError("Body permintaan melebihi 16 KB"); },
});

const fg = createStockHandlers("FG");
const rm = createStockHandlers("RM");
const keys = PERMISSIONS.warehouse;

route.get("/fg", requirePerm(keys.itemStockFgRead), limitReads, validate("query", QueryItemStockSchema), fg.list);
route.get("/fg/summary", requirePerm(keys.itemStockFgRead), limitReads, validate("query", QueryItemStockSummarySchema), fg.summary);
route.get("/fg/locations", requirePerm(keys.itemStockFgRead), validate("query", QueryItemStockLocationsSchema), fg.locations);

route.get("/rm", requirePerm(keys.itemStockRmRead), limitReads, validate("query", QueryItemStockSchema), rm.list);
route.get("/rm/summary", requirePerm(keys.itemStockRmRead), limitReads, validate("query", QueryItemStockSummarySchema), rm.summary);
route.get("/rm/locations", requirePerm(keys.itemStockRmRead), validate("query", QueryItemStockLocationsSchema), rm.locations);

route.post("/fg/adjust", requirePerm(keys.itemStockFgWrite), limitWrites, adjustBodyLimit, validate("json", RequestAdjustItemStockFgSchema), fg.adjust);
route.post("/rm/adjust", requirePerm(keys.itemStockRmWrite), limitWrites, adjustBodyLimit, validate("json", RequestAdjustItemStockRmSchema), rm.adjust);

route.post("/fg/report/csv", requirePerm(keys.itemStockFgRead), limitReports, reportBodyLimit, validate("json", RequestItemStockReportSchema), fg.daftarCsv);
route.post("/fg/report/print", requirePerm(keys.itemStockFgRead), limitReports, reportBodyLimit, validate("json", RequestItemStockReportSchema), fg.daftarPrint);
route.post("/fg/summary/report/csv", requirePerm(keys.itemStockFgRead), limitReports, reportBodyLimit, validate("json", RequestItemStockSummaryReportSchema), fg.ringkasanCsv);
route.post("/fg/summary/report/print", requirePerm(keys.itemStockFgRead), limitReports, reportBodyLimit, validate("json", RequestItemStockSummaryReportSchema), fg.ringkasanPrint);

// Kartu Stok (api.md → Endpoints): the only path with a parameter. It stays after every static path of its type, so
// `summary`, `locations`, and `adjust` never match `:itemId`. It shares the read budget of the list and the summary.
route.get("/fg/:itemId/card", requirePerm(keys.itemStockFgRead), limitReads, validate("param", ParamItemStockCardSchema), validate("query", QueryItemStockCardSchema), fg.card);
route.get("/rm/:itemId/card", requirePerm(keys.itemStockRmRead), limitReads, validate("param", ParamItemStockCardSchema), validate("query", QueryItemStockCardSchema), rm.card);

route.post("/rm/report/csv", requirePerm(keys.itemStockRmRead), limitReports, reportBodyLimit, validate("json", RequestItemStockReportSchema), rm.daftarCsv);
route.post("/rm/report/print", requirePerm(keys.itemStockRmRead), limitReports, reportBodyLimit, validate("json", RequestItemStockReportSchema), rm.daftarPrint);
route.post("/rm/summary/report/csv", requirePerm(keys.itemStockRmRead), limitReports, reportBodyLimit, validate("json", RequestItemStockSummaryReportSchema), rm.ringkasanCsv);
route.post("/rm/summary/report/print", requirePerm(keys.itemStockRmRead), limitReports, reportBodyLimit, validate("json", RequestItemStockSummaryReportSchema), rm.ringkasanPrint);

export default route;
