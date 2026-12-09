import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { PayloadTooLargeError } from "../../../../../lib/errors.js";
import { validate } from "../../../../../lib/validator.js";
import { requirePerm } from "../../../../../middleware/permission.js";
import { rateLimiter } from "../../../../../middleware/rate.limit.js";
import { limitTableReports } from "../../../../../middleware/report-rate-limit.js";
import {
    ParamItemStockOutletCardSchema,
    ParamItemStockOutletConditionSchema,
    QueryItemStockOutletCardSchema,
    QueryItemStockOutletOptionSchema,
    QueryItemStockOutletReportSchema,
    QueryItemStockOutletSchema,
    RequestItemStockOutletAdjustSchema,
    RequestItemStockOutletConditionReverseSchema,
    RequestItemStockOutletConditionSchema,
} from "./outlet.schema.js";
import {
    adjustOutletHandler,
    cardOutletHandler,
    createConditionOutletHandler,
    detailConditionOutletHandler,
    listOutletHandler,
    optionsOutletHandler,
    reportOutletHandler,
    reverseConditionOutletHandler,
} from "./outlet.controller.js";

// Outlet item stock routes (api.md → S7f delta, Endpoints). Mounted at /outlet in item-stock.route.ts. Each route has its own key and
// the item stock limiters (BR85). A key covers all outlets: S7f has no scope per outlet. Static paths come first; the Kartu Stok
// path `/:itemId/card` is the only one with a parameter and stays last, so `options`, `report`, and `adjust` never match `:itemId`.
// S15 (NODE_ENV=test skips the limiters, L190): reads 60 per minute, writes 30 per minute, a report 30 per minute per account and IP.
const route = new Hono();
const keys = PERMISSIONS.outlet;

const limitReads = rateLimiter({
    namespace: "outlet-item-stock-read",
    maxRequests: 60,
    interval: 60,
    temporaryBlockDuration: 0,
    enableBlocking: false,
});
const limitWrites = rateLimiter({
    namespace: "outlet-item-stock-write",
    maxRequests: 30,
    interval: 60,
    temporaryBlockDuration: 0,
    enableBlocking: false,
});
const limitReports = limitTableReports("outlet-item-stock-report");

// S06: an adjust body is under 2 KB (a reason of 500 characters and the fixed fields). A larger body is refused before it is parsed.
const OUTLET_ADJUST_MAX_BODY_BYTES = 16 * 1024;
const adjustBodyLimit = bodyLimit({
    maxSize: OUTLET_ADJUST_MAX_BODY_BYTES,
    onError: () => { throw new PayloadTooLargeError("Body permintaan melebihi 16 KB"); },
});

route.get("/", requirePerm(keys.itemStockRead), limitReads, validate("query", QueryItemStockOutletSchema), listOutletHandler);
route.get("/options", requirePerm(keys.itemStockRead), limitReads, validate("query", QueryItemStockOutletOptionSchema), optionsOutletHandler);
route.get("/report", requirePerm(keys.itemStockRead), limitReports, validate("query", QueryItemStockOutletReportSchema), reportOutletHandler);
route.post("/adjust", requirePerm(keys.itemStockWrite), limitWrites, adjustBodyLimit, validate("json", RequestItemStockOutletAdjustSchema), adjustOutletHandler);

// The condition move GOOD to RETURN and its reversal (BR80). The route fixes the move, so the body has no condition field. Each write has
// its own key: the return key stands alone for the move and the reversal, and the read key does not open them (BR85). The document
// routes stay before `/:itemId/card`, so `/condition/card` is a document slug and never a Kartu Stok.
const CONDITION_MAX_BODY_BYTES = 16 * 1024;
const conditionBodyLimit = bodyLimit({
    maxSize: CONDITION_MAX_BODY_BYTES,
    onError: () => { throw new PayloadTooLargeError("Body permintaan melebihi 16 KB"); },
});
route.post("/condition", requirePerm(keys.itemStockReturn), limitWrites, conditionBodyLimit, validate("json", RequestItemStockOutletConditionSchema), createConditionOutletHandler);
route.get("/condition/:slug", requirePerm(keys.itemStockRead), limitReads, validate("param", ParamItemStockOutletConditionSchema), detailConditionOutletHandler);
route.post(
    "/condition/:slug/reverse",
    requirePerm(keys.itemStockReturn),
    limitWrites,
    conditionBodyLimit,
    validate("param", ParamItemStockOutletConditionSchema),
    validate("json", RequestItemStockOutletConditionReverseSchema),
    reverseConditionOutletHandler,
);

route.get(
    "/:itemId/card",
    requirePerm(keys.itemStockRead),
    limitReads,
    validate("param", ParamItemStockOutletCardSchema),
    validate("query", QueryItemStockOutletCardSchema),
    cardOutletHandler,
);

export default route;
