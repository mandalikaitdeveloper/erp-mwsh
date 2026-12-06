import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { PayloadTooLargeError } from "../../../../../lib/errors.js";
import { validate } from "../../../../../lib/validator.js";
import { requirePerm } from "../../../../../middleware/permission.js";
import { rateLimiter } from "../../../../../middleware/rate.limit.js";
import { limitTableReports } from "../../../../../middleware/report-rate-limit.js";
import { getPreviewSalesImportHandler, previewSalesImportHandler, templateSalesImportHandler } from "./outlet-sales.controller.js";
import { ITEM_STOCK_SALES_IMPORT_ERROR_TEXT } from "./outlet-sales-preview.shared.js";
import { ITEM_STOCK_SALES_IMPORT_MAX_BYTES, ParamItemStockSalesImportRunSchema } from "./outlet-sales.schema.js";

// S7g sales import routes (api.md → S7g delta). Mounted at /outlet/sales-import in item-stock.route.ts, before the other /outlet routes.
// Each route has its own `requirePerm` (S01). Static paths come first. In this task: template, preview, and preview reload.
// S15 (NODE_ENV=test skips the limiters, L190), as S7d (BR47):
//  - the template: 30 per minute per account and per client IP;
//  - the preview (and later the execute and the cancel): 10 per minute per account, one shared budget;
//  - the preview reload (and later the status): 120 per minute per account, their own budget.
const route = new Hono();
const key = PERMISSIONS.outlet.itemStockSalesImport;

const limitTemplate = limitTableReports("outlet-item-stock-sales-import-template");
const limitImport = rateLimiter({
    namespace: "outlet-item-stock-sales-import",
    maxRequests: 10,
    interval: 60,
    temporaryBlockDuration: 0,
    enableBlocking: false,
});
const limitStatus = rateLimiter({
    namespace: "outlet-item-stock-sales-import-status",
    maxRequests: 120,
    interval: 60,
    temporaryBlockDuration: 0,
    enableBlocking: false,
});
// S06: the limit applies before the multipart body is read. The extra bytes cover the multipart framing; the service checks the file itself.
const MULTIPART_OVERHEAD_BYTES = 64 * 1024;
const uploadLimit = bodyLimit({
    maxSize: ITEM_STOCK_SALES_IMPORT_MAX_BYTES + MULTIPART_OVERHEAD_BYTES,
    onError: () => { throw new PayloadTooLargeError(ITEM_STOCK_SALES_IMPORT_ERROR_TEXT.PAYLOAD_TOO_LARGE); },
});

route.get("/template", requirePerm(key), limitTemplate, templateSalesImportHandler);
route.post("/preview", requirePerm(key), limitImport, uploadLimit, previewSalesImportHandler);
route.get("/preview/:import_id", requirePerm(key), limitStatus, validate("param", ParamItemStockSalesImportRunSchema), getPreviewSalesImportHandler);

export default route;
