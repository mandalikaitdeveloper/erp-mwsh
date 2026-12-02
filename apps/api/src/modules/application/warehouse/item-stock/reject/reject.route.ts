import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { ParamItemStockRejectAttachmentSchema } from "@erp/shared/warehouse/item-stock/reject/reject-attachment.schema";
import { DOCUMENT_FILE_MAX_BYTES } from "../../../../../lib/document-file.js";
import { PayloadTooLargeError } from "../../../../../lib/errors.js";
import { validate } from "../../../../../lib/validator.js";
import { requirePerm } from "../../../../../middleware/permission.js";
import { rateLimiter } from "../../../../../middleware/rate.limit.js";
import {
    ITEM_STOCK_REJECT_MAX_BODY_BYTES,
    ParamItemStockRejectSchema,
    QueryItemStockRejectSchema,
    RequestItemStockRejectReverseSchema,
    RequestItemStockRejectSchema,
} from "./reject.schema.js";
import {
    createRejectHandler,
    detailRejectHandler,
    downloadRejectAttachmentHandler,
    listRejectHandler,
    reverseRejectHandler,
    uploadRejectAttachmentHandler,
} from "./reject.controller.js";

// FG reject routes (api.md → Endpoints, rows for /fg/reject). Mounted in item-stock.route.ts before the stock routes,
// so GET /fg/reject/:slug never meets GET /fg/:itemId/card (reject.routes.test.ts pins it).
// S15 (api.md → Rate limits; NODE_ENV=test skips them, L190): reads 60 per minute, reject and reverse 30 per minute,
// the upload 10 per minute with its own namespace.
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
    namespace: "warehouse-item-stock-reject-upload",
    maxRequests: 10,
    interval: 60,
    temporaryBlockDuration: 0,
    enableBlocking: false,
});

// S06, L380: a reject body is under 16 KB. The body limit comes before `validate`, so an oversized body answers 413 first.
const rejectBodyLimit = bodyLimit({
    maxSize: ITEM_STOCK_REJECT_MAX_BODY_BYTES,
    onError: () => { throw new PayloadTooLargeError("Body permintaan melebihi 16 KB"); },
});
// S06, L404: the upload limit applies before the multipart body is read. The extra 1 MiB covers the multipart framing;
// the service checks the exact file size with assertDocumentFile.
const MULTIPART_OVERHEAD_BYTES = 1024 * 1024;
const uploadBodyLimit = bodyLimit({
    maxSize: DOCUMENT_FILE_MAX_BYTES + MULTIPART_OVERHEAD_BYTES,
    onError: () => { throw new PayloadTooLargeError("Ukuran file maksimal 50 MB", "DOCUMENT_FILE_TOO_LARGE"); },
});

// The reject pages need the read key and the reject key together (reject.route.ts of the old module, README S7b).
route.get(
    "/fg/reject",
    requirePerm(keys.itemStockFgRead),
    requirePerm(keys.itemStockFgReject),
    limitReads,
    validate("query", QueryItemStockRejectSchema),
    listRejectHandler,
);
route.post(
    "/fg/reject",
    requirePerm(keys.itemStockFgReject),
    limitWrites,
    rejectBodyLimit,
    validate("json", RequestItemStockRejectSchema),
    createRejectHandler,
);
route.get(
    "/fg/reject/:slug",
    requirePerm(keys.itemStockFgRead),
    requirePerm(keys.itemStockFgReject),
    limitReads,
    validate("param", ParamItemStockRejectSchema),
    detailRejectHandler,
);
// S7b-11 and SOP 39: the reverse key stands alone. A holder of this key and no reject key can call the route (api.md).
route.post(
    "/fg/reject/:slug/reverse",
    requirePerm(keys.itemStockFgReverseReject),
    limitWrites,
    rejectBodyLimit,
    validate("param", ParamItemStockRejectSchema),
    validate("json", RequestItemStockRejectReverseSchema),
    reverseRejectHandler,
);
route.post(
    "/fg/reject/:slug/attachments",
    requirePerm(keys.itemStockFgReject),
    limitUpload,
    uploadBodyLimit,
    validate("param", ParamItemStockRejectSchema),
    uploadRejectAttachmentHandler,
);
route.get(
    "/fg/reject/:slug/attachments/:attachment_slug/download",
    requirePerm(keys.itemStockFgRead),
    requirePerm(keys.itemStockFgReject),
    limitReads,
    validate("param", ParamItemStockRejectAttachmentSchema),
    downloadRejectAttachmentHandler,
);

export default route;
