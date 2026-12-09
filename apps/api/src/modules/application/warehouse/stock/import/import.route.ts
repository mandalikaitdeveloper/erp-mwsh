import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { PayloadTooLargeError } from "../../../../../lib/errors.js";
import { validate } from "../../../../../lib/validator.js";
import { requirePerm } from "../../../../../middleware/permission.js";
import { rateLimiter } from "../../../../../middleware/rate.limit.js";
import { limitTableReports } from "../../../../../middleware/report-rate-limit.js";
import { ITEM_STOCK_IMPORT_ERROR_TEXT } from "./import-messages.shared.js";
import { createImportHandlers } from "./import.controller.js";
import { ITEM_STOCK_IMPORT_MAX_BYTES, ParamItemStockImportSchema, RequestExecuteItemStockImportSchema } from "./import.schema.js";

// Item stock import "Saldo Awal" routes (api.md → Import endpoints). Mounted in item-stock.route.ts at "/", so the paths
// are `/fg/import/...` and `/rm/import/...`. Each route has its own `requirePerm`: the write key of its type (S01, A15).
// S15 (api.md → Rate limits; NODE_ENV=test skips them, L190):
//  - the template: 30 per minute per account and per client IP;
//  - the preview and the execute: 10 per minute per account, one shared budget;
//  - the status and the preview reload: 120 per minute per account, their own budget (the web polls once per second).
const route = new Hono();
const limitTemplate = limitTableReports("warehouse-item-stock-import-template");
const limitImport = rateLimiter({
    namespace: "warehouse-item-stock-import",
    maxRequests: 10,
    interval: 60,
    temporaryBlockDuration: 0,
    enableBlocking: false,
});
const limitStatus = rateLimiter({
    namespace: "warehouse-item-stock-import-status",
    maxRequests: 120,
    interval: 60,
    temporaryBlockDuration: 0,
    enableBlocking: false,
});
// S06: the limit applies before the multipart body is read. The extra bytes cover the multipart framing; the
// service checks the file itself against ITEM_STOCK_IMPORT_MAX_BYTES.
const MULTIPART_OVERHEAD_BYTES = 64 * 1024;
const uploadLimit = bodyLimit({
    maxSize: ITEM_STOCK_IMPORT_MAX_BYTES + MULTIPART_OVERHEAD_BYTES,
    onError: () => { throw new PayloadTooLargeError(ITEM_STOCK_IMPORT_ERROR_TEXT.PAYLOAD_TOO_LARGE); },
});

const keys = PERMISSIONS.warehouse;
const fg = createImportHandlers("FG");
const rm = createImportHandlers("RM");

route.get("/fg/import/template", requirePerm(keys.itemStockFgWrite), limitTemplate, fg.template);
route.post("/fg/import/preview", requirePerm(keys.itemStockFgWrite), limitImport, uploadLimit, fg.preview);
route.get("/fg/import/preview/:import_id", requirePerm(keys.itemStockFgWrite), limitStatus, validate("param", ParamItemStockImportSchema), fg.getPreview);
route.post("/fg/import/execute", requirePerm(keys.itemStockFgWrite), limitImport, validate("json", RequestExecuteItemStockImportSchema), fg.execute);
route.get("/fg/import/status/:import_id", requirePerm(keys.itemStockFgWrite), limitStatus, validate("param", ParamItemStockImportSchema), fg.getStatus);

route.get("/rm/import/template", requirePerm(keys.itemStockRmWrite), limitTemplate, rm.template);
route.post("/rm/import/preview", requirePerm(keys.itemStockRmWrite), limitImport, uploadLimit, rm.preview);
route.get("/rm/import/preview/:import_id", requirePerm(keys.itemStockRmWrite), limitStatus, validate("param", ParamItemStockImportSchema), rm.getPreview);
route.post("/rm/import/execute", requirePerm(keys.itemStockRmWrite), limitImport, validate("json", RequestExecuteItemStockImportSchema), rm.execute);
route.get("/rm/import/status/:import_id", requirePerm(keys.itemStockRmWrite), limitStatus, validate("param", ParamItemStockImportSchema), rm.getStatus);

export default route;
