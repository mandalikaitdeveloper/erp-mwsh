import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { PayloadTooLargeError } from "../../../../../lib/errors.js";
import { validate } from "../../../../../lib/validator.js";
import { requirePerm } from "../../../../../middleware/permission.js";
import { rateLimiter } from "../../../../../middleware/rate.limit.js";
import { limitTableReports } from "../../../../../middleware/report-rate-limit.js";
import {
    cancelSalesImportHandler,
    detailSalesImportHandler,
    executeSalesImportHandler,
    getPreviewSalesImportHandler,
    getStatusSalesImportHandler,
    linesSalesImportHandler,
    listSalesImportHandler,
    previewSalesImportHandler,
    templateSalesImportHandler,
} from "./outlet-sales.controller.js";
import { ITEM_STOCK_SALES_IMPORT_ERROR_TEXT } from "./outlet-sales-preview.shared.js";
import {
    ITEM_STOCK_SALES_IMPORT_MAX_BYTES,
    ParamItemStockSalesImportRunSchema,
    ParamItemStockSalesImportSchema,
    QueryItemStockSalesImportLineSchema,
    QueryItemStockSalesImportSchema,
    RequestCancelItemStockSalesImportSchema,
    RequestExecuteItemStockSalesImportSchema,
} from "./outlet-sales.schema.js";

// S7g sales import routes (api.md → S7g delta). Mounted at /outlet/sales-import in item-stock.route.ts, before the other /outlet routes.
// Each route has its own `requirePerm` (S01). Static paths come first; the `/:slug` routes of the posted imports stay last, so `template`,
// `preview`, and `status` never match a slug. The history reads need the read key; the cancel needs the read key and the import key (BR94).
// S15 (NODE_ENV=test skips the limiters, L190), as S7d (BR47):
//  - the template: 30 per minute per account and per client IP;
//  - the preview, the execute, and the cancel: 10 per minute per account, one shared budget;
//  - the preview reload and the status: 120 per minute per account, their own budget;
//  - the history reads (list, detail, lines): 60 per minute per account.
const route = new Hono();
const key = PERMISSIONS.outlet.itemStockSalesImport;
const readKey = PERMISSIONS.outlet.itemStockRead;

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
const limitReads = rateLimiter({
    namespace: "outlet-item-stock-sales-import-read",
    maxRequests: 60,
    interval: 60,
    temporaryBlockDuration: 0,
    enableBlocking: false,
});
// S06: a cancel body is a reason of 500 characters and two fixed fields. A larger body is refused before it is parsed.
const CANCEL_MAX_BODY_BYTES = 16 * 1024;
const cancelBodyLimit = bodyLimit({
    maxSize: CANCEL_MAX_BODY_BYTES,
    onError: () => { throw new PayloadTooLargeError("Body permintaan melebihi 16 KB"); },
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
route.post("/execute", requirePerm(key), limitImport, validate("json", RequestExecuteItemStockSalesImportSchema), executeSalesImportHandler);
route.get("/status/:import_id", requirePerm(key), limitStatus, validate("param", ParamItemStockSalesImportRunSchema), getStatusSalesImportHandler);

// Riwayat Impor Penjualan (BR96): the static paths above come first, so the slug routes below never take them.
route.get("/", requirePerm(readKey), limitReads, validate("query", QueryItemStockSalesImportSchema), listSalesImportHandler);
route.get("/:slug", requirePerm(readKey), limitReads, validate("param", ParamItemStockSalesImportSchema), detailSalesImportHandler);
route.get(
    "/:slug/lines",
    requirePerm(readKey),
    limitReads,
    validate("param", ParamItemStockSalesImportSchema),
    validate("query", QueryItemStockSalesImportLineSchema),
    linesSalesImportHandler,
);
route.post(
    "/:slug/cancel",
    requirePerm(readKey),
    requirePerm(key),
    limitImport,
    cancelBodyLimit,
    validate("param", ParamItemStockSalesImportSchema),
    validate("json", RequestCancelItemStockSalesImportSchema),
    cancelSalesImportHandler,
);

export default route;
