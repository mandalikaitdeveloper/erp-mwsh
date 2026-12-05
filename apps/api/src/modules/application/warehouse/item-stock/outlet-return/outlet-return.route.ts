import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { ParamItemStockOutletReturnAttachmentSchema } from "@erp/shared/warehouse/item-stock/outlet-return/outlet-return-attachment.schema";
import {
    ITEM_STOCK_OUTLET_RETURN_MAX_BODY_BYTES,
    ParamItemStockOutletReturnSchema,
    QueryItemStockOutletReturnOutletOptionSchema,
    QueryItemStockOutletReturnSchema,
    RequestItemStockOutletReturnReverseSchema,
    RequestItemStockOutletReturnSchema,
} from "@erp/shared/warehouse/item-stock/outlet-return/outlet-return.schema";
import { DOCUMENT_FILE_MAX_BYTES } from "../../../../../lib/document-file.js";
import { PayloadTooLargeError } from "../../../../../lib/errors.js";
import { validate } from "../../../../../lib/validator.js";
import { requirePerm } from "../../../../../middleware/permission.js";
import { rateLimiter } from "../../../../../middleware/rate.limit.js";
import {
    createOutletReturnHandler,
    detailOutletReturnHandler,
    downloadOutletReturnAttachmentHandler,
    listOutletReturnHandler,
    outletOptionsHandler,
    reverseOutletReturnHandler,
    uploadOutletReturnAttachmentHandler,
} from "./outlet-return.controller.js";

// FG outlet return receipt routes (api.md → S7e delta, Keys, Endpoints). Mounted in item-stock.route.ts before the stock routes, so
// GET /fg/outlet-return/:slug never meets GET /fg/:itemId/card. S15 (api.md → Rate limits; NODE_ENV=test skips them, L190): reads
// 60 per minute, writes and reverse 30 per minute, the upload 10 per minute, as the condition routes.
// Each route checks its key here; the service needs no key check of its own.
const route = new Hono();
const keys = PERMISSIONS.warehouse;

const limitReads = rateLimiter({
    namespace: "warehouse-item-stock-read",
    maxRequests: 60,
    interval: 60,
    temporaryBlockDuration: 0,
    enableBlocking: false,
});
const limitWrites = rateLimiter({
    namespace: "warehouse-item-stock-write",
    maxRequests: 30,
    interval: 60,
    temporaryBlockDuration: 0,
    enableBlocking: false,
});
const limitUpload = rateLimiter({
    namespace: "warehouse-item-stock-document-upload",
    maxRequests: 10,
    interval: 60,
    temporaryBlockDuration: 0,
    enableBlocking: false,
});

// S06, L380: a receipt with up to 100 lines stays under 64 KB. The body limit comes before `validate`, so an oversized body answers 413 first.
const receiptBodyLimit = bodyLimit({
    maxSize: ITEM_STOCK_OUTLET_RETURN_MAX_BODY_BYTES,
    onError: () => { throw new PayloadTooLargeError("Body permintaan melebihi 64 KB"); },
});
// The reverse body holds a reason and a version only; the 16 KB limit of the condition moves applies (S06).
const REVERSE_MAX_BODY_BYTES = 16 * 1024;
const reverseBodyLimit = bodyLimit({
    maxSize: REVERSE_MAX_BODY_BYTES,
    onError: () => { throw new PayloadTooLargeError("Body permintaan melebihi 16 KB"); },
});
// S06, L404: the upload limit applies before the multipart body is read. The extra 1 MiB covers the multipart framing;
// the service checks the exact file size with assertDocumentFile.
const MULTIPART_OVERHEAD_BYTES = 1024 * 1024;
const uploadBodyLimit = bodyLimit({
    maxSize: DOCUMENT_FILE_MAX_BYTES + MULTIPART_OVERHEAD_BYTES,
    onError: () => { throw new PayloadTooLargeError("Ukuran file maksimal 50 MB", "DOCUMENT_FILE_TOO_LARGE"); },
});

// The list, the detail, and the download need the read key and the receipt key (api.md → Keys).
route.get(
    "/fg/outlet-return",
    requirePerm(keys.itemStockFgRead),
    requirePerm(keys.itemStockFgOutletReturn),
    limitReads,
    validate("query", QueryItemStockOutletReturnSchema),
    listOutletReturnHandler,
);
// Static path before `/fg/outlet-return/:slug`: Hono matches top-down.
route.get(
    "/fg/outlet-return/outlet-options",
    requirePerm(keys.itemStockFgOutletReturn),
    limitReads,
    validate("query", QueryItemStockOutletReturnOutletOptionSchema),
    outletOptionsHandler,
);
route.post(
    "/fg/outlet-return",
    requirePerm(keys.itemStockFgOutletReturn),
    limitWrites,
    receiptBodyLimit,
    validate("json", RequestItemStockOutletReturnSchema),
    createOutletReturnHandler,
);
route.get(
    "/fg/outlet-return/:slug",
    requirePerm(keys.itemStockFgRead),
    requirePerm(keys.itemStockFgOutletReturn),
    limitReads,
    validate("param", ParamItemStockOutletReturnSchema),
    detailOutletReturnHandler,
);
// The reverse key stands alone, as the condition reverse (api.md → Keys, S7b-11 and SOP 39).
route.post(
    "/fg/outlet-return/:slug/reverse",
    requirePerm(keys.itemStockFgReverseReject),
    limitWrites,
    reverseBodyLimit,
    validate("param", ParamItemStockOutletReturnSchema),
    validate("json", RequestItemStockOutletReturnReverseSchema),
    reverseOutletReturnHandler,
);
route.post(
    "/fg/outlet-return/:slug/attachments",
    requirePerm(keys.itemStockFgOutletReturn),
    limitUpload,
    uploadBodyLimit,
    validate("param", ParamItemStockOutletReturnSchema),
    uploadOutletReturnAttachmentHandler,
);
route.get(
    "/fg/outlet-return/:slug/attachments/:attachment_slug/download",
    requirePerm(keys.itemStockFgRead),
    requirePerm(keys.itemStockFgOutletReturn),
    limitReads,
    validate("param", ParamItemStockOutletReturnAttachmentSchema),
    downloadOutletReturnAttachmentHandler,
);

export default route;
