import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { ParamItemStockConditionAttachmentSchema } from "@erp/shared/warehouse/item-stock/condition/condition-attachment.schema";
import { DOCUMENT_FILE_MAX_BYTES } from "../../../../../lib/document-file.js";
import { PayloadTooLargeError } from "../../../../../lib/errors.js";
import { validate } from "../../../../../lib/validator.js";
import { requireAnyPerm, requirePerm } from "../../../../../middleware/permission.js";
import { rateLimiter } from "../../../../../middleware/rate.limit.js";
import {
    ITEM_STOCK_CONDITION_MAX_BODY_BYTES,
    ParamItemStockConditionSchema,
    QueryItemStockConditionSchema,
    RequestItemStockConditionReverseSchema,
    RequestItemStockConditionSchema,
} from "./condition.schema.js";
import {
    createRejectHandler,
    detailRejectHandler,
    downloadRejectAttachmentHandler,
    listRejectHandler,
    reverseRejectHandler,
    uploadRejectAttachmentHandler,
} from "./condition.controller.js";

// FG condition routes (api.md → S7e delta, Endpoints). Mounted in item-stock.route.ts before the stock routes, so
// GET /fg/condition/:slug never meets GET /fg/:itemId/card. S15 (api.md → Rate limits; NODE_ENV=test skips them, L190): reads 60 per
// minute, moves and reverse 30 per minute, the upload 10 per minute with its own namespace.
// The key of a move is checked in the service (BR74): a route admits a holder of either move key, the service checks the one of the move.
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

// S06, L380: a condition body is under 16 KB. The body limit comes before `validate`, so an oversized body answers 413 first.
const conditionBodyLimit = bodyLimit({
    maxSize: ITEM_STOCK_CONDITION_MAX_BODY_BYTES,
    onError: () => { throw new PayloadTooLargeError("Body permintaan melebihi 16 KB"); },
});
// S06, L404: the upload limit applies before the multipart body is read. The extra 1 MiB covers the multipart framing;
// the service checks the exact file size with assertDocumentFile.
const MULTIPART_OVERHEAD_BYTES = 1024 * 1024;
const uploadBodyLimit = bodyLimit({
    maxSize: DOCUMENT_FILE_MAX_BYTES + MULTIPART_OVERHEAD_BYTES,
    onError: () => { throw new PayloadTooLargeError("Ukuran file maksimal 50 MB", "DOCUMENT_FILE_TOO_LARGE"); },
});

// The list and the page need the read key and one of the two move keys (api.md → Keys).
const requireMoveKeyHolder = requireAnyPerm(keys.itemStockFgReject, keys.itemStockFgReturn);

route.get(
    "/fg/condition",
    requirePerm(keys.itemStockFgRead),
    requireMoveKeyHolder,
    limitReads,
    validate("query", QueryItemStockConditionSchema),
    listRejectHandler,
);
route.post(
    "/fg/condition",
    requireAnyPerm(keys.itemStockFgReject, keys.itemStockFgReturn),
    limitWrites,
    conditionBodyLimit,
    validate("json", RequestItemStockConditionSchema),
    createRejectHandler,
);
route.get(
    "/fg/condition/:slug",
    requirePerm(keys.itemStockFgRead),
    requireMoveKeyHolder,
    limitReads,
    validate("param", ParamItemStockConditionSchema),
    detailRejectHandler,
);
// S7b-11 and SOP 39: the reverse key stands alone. A holder of this key and no move key can call the route (api.md).
route.post(
    "/fg/condition/:slug/reverse",
    requirePerm(keys.itemStockFgReverseReject),
    limitWrites,
    conditionBodyLimit,
    validate("param", ParamItemStockConditionSchema),
    validate("json", RequestItemStockConditionReverseSchema),
    reverseRejectHandler,
);
route.post(
    "/fg/condition/:slug/attachments",
    requireAnyPerm(keys.itemStockFgReject, keys.itemStockFgReturn),
    limitUpload,
    uploadBodyLimit,
    validate("param", ParamItemStockConditionSchema),
    uploadRejectAttachmentHandler,
);
route.get(
    "/fg/condition/:slug/attachments/:attachment_slug/download",
    requirePerm(keys.itemStockFgRead),
    requireMoveKeyHolder,
    limitReads,
    validate("param", ParamItemStockConditionAttachmentSchema),
    downloadRejectAttachmentHandler,
);

export default route;
