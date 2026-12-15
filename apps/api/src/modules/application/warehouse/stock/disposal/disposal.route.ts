import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { ParamItemStockDisposalAttachmentSchema } from "@erp/shared/warehouse/stock/disposal/disposal-attachment.schema";
import {
    ITEM_STOCK_DISPOSAL_MAX_BODY_BYTES,
    ParamItemStockDisposalSchema,
    QueryItemStockDisposalItemOptionSchema,
    QueryItemStockDisposalSchema,
    RequestItemStockDisposalApproveSchema,
    RequestItemStockDisposalCancelSchema,
    RequestItemStockDisposalSchema,
    RequestItemStockDisposalUpdateSchema,
    RequestItemStockRmDisposalSchema,
    RequestItemStockRmDisposalUpdateSchema,
} from "@erp/shared/warehouse/stock/disposal/disposal.schema";
import { DOCUMENT_FILE_MAX_BYTES } from "../../../../../lib/document-file.js";
import { PayloadTooLargeError } from "../../../../../lib/errors.js";
import { validate } from "../../../../../lib/validator.js";
import { forbidActAs } from "../../../../../middleware/act-as.js";
import { requireAnyPerm, requirePerm } from "../../../../../middleware/permission.js";
import { rateLimiter } from "../../../../../middleware/rate.limit.js";
import {
    approveDisposalHandler,
    cancelDisposalHandler,
    createDisposalHandler,
    detailDisposalHandler,
    downloadDisposalAttachmentHandler,
    itemOptionsHandler,
    listDisposalHandler,
    updateDisposalHandler,
    uploadDisposalAttachmentHandler,
} from "./disposal.controller.js";

// FG and RM disposal routes (api.md → S7e delta, Keys, Endpoints; RM disposal contract). Mounted in item-stock.route.ts before the stock routes, so GET
// /fg/disposal/:slug never meets GET /fg/:itemId/card. S15 (api.md → Rate limits; NODE_ENV=test skips them, L190): reads 60 per
// minute, writes 30 per minute, the upload 10 per minute, as the other item stock routes.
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

// S06, L380: a disposal with up to 100 lines stays under 64 KB. The body limit comes before `validate`, so an oversized body answers 413 first.
const disposalBodyLimit = bodyLimit({
    maxSize: ITEM_STOCK_DISPOSAL_MAX_BODY_BYTES,
    onError: () => { throw new PayloadTooLargeError("Body permintaan melebihi 64 KB"); },
});
// Cancel and approve bodies hold a reason and a version only; the 16 KB limit of the condition moves applies (S06).
const SMALL_MAX_BODY_BYTES = 16 * 1024;
const smallBodyLimit = bodyLimit({
    maxSize: SMALL_MAX_BODY_BYTES,
    onError: () => { throw new PayloadTooLargeError("Body permintaan melebihi 16 KB"); },
});
// S06, L404: the upload limit applies before the multipart body is read. The extra 1 MiB covers the multipart framing;
// the service checks the exact file size with assertDocumentFile.
const MULTIPART_OVERHEAD_BYTES = 1024 * 1024;
const uploadBodyLimit = bodyLimit({
    maxSize: DOCUMENT_FILE_MAX_BYTES + MULTIPART_OVERHEAD_BYTES,
    onError: () => { throw new PayloadTooLargeError("Ukuran file maksimal 50 MB", "DOCUMENT_FILE_TOO_LARGE"); },
});

// The list, the detail, and the download need the read key and either disposal key (api.md → Keys). A creator who approves
// holds both keys in the same role (AB31). Each route declares both keys inline, so the BSEC001 checker sees them (T14 F5).
route.get(
    "/fg/disposal",
    requirePerm(keys.itemStockFgRead),
    requireAnyPerm(keys.itemStockFgDispose, keys.itemStockFgApproveDispose),
    limitReads,
    validate("query", QueryItemStockDisposalSchema),
    listDisposalHandler("FG"),
);
// Static path before `/fg/disposal/:slug`: Hono matches top-down.
route.get(
    "/fg/disposal/item-options",
    requirePerm(keys.itemStockFgDispose),
    limitReads,
    validate("query", QueryItemStockDisposalItemOptionSchema),
    itemOptionsHandler("FG"),
);
route.post(
    "/fg/disposal",
    requirePerm(keys.itemStockFgDispose),
    limitWrites,
    disposalBodyLimit,
    validate("json", RequestItemStockDisposalSchema),
    createDisposalHandler("FG"),
);
route.get(
    "/fg/disposal/:slug",
    requirePerm(keys.itemStockFgRead),
    requireAnyPerm(keys.itemStockFgDispose, keys.itemStockFgApproveDispose),
    limitReads,
    validate("param", ParamItemStockDisposalSchema),
    detailDisposalHandler("FG"),
);
route.put(
    "/fg/disposal/:slug",
    requirePerm(keys.itemStockFgDispose),
    limitWrites,
    disposalBodyLimit,
    validate("param", ParamItemStockDisposalSchema),
    validate("json", RequestItemStockDisposalUpdateSchema),
    updateDisposalHandler("FG"),
);
route.post(
    "/fg/disposal/:slug/cancel",
    requirePerm(keys.itemStockFgDispose),
    limitWrites,
    smallBodyLimit,
    validate("param", ParamItemStockDisposalSchema),
    validate("json", RequestItemStockDisposalCancelSchema),
    cancelDisposalHandler("FG"),
);
// S14, BR7 (T14 F1): an act-as session decides no approval. The key, then forbidActAs, then validate.
route.post(
    "/fg/disposal/:slug/approve",
    requirePerm(keys.itemStockFgApproveDispose),
    forbidActAs,
    limitWrites,
    smallBodyLimit,
    validate("param", ParamItemStockDisposalSchema),
    validate("json", RequestItemStockDisposalApproveSchema),
    approveDisposalHandler("FG"),
);
route.post(
    "/fg/disposal/:slug/attachments",
    requirePerm(keys.itemStockFgDispose),
    limitUpload,
    uploadBodyLimit,
    validate("param", ParamItemStockDisposalSchema),
    uploadDisposalAttachmentHandler("FG"),
);
route.get(
    "/fg/disposal/:slug/attachments/:attachment_slug/download",
    requirePerm(keys.itemStockFgRead),
    requireAnyPerm(keys.itemStockFgDispose, keys.itemStockFgApproveDispose),
    limitReads,
    validate("param", ParamItemStockDisposalAttachmentSchema),
    downloadDisposalAttachmentHandler("FG"),
);

// RM disposal at the QC Warehouse (api.md → RM disposal contract; BR47). The same middleware, limits, and order as FG, with the
// RM keys and the RM request schemas (2 decimals). The keys stay inline per route so the BSEC001 checker sees them.
route.get(
    "/rm/disposal",
    requirePerm(keys.itemStockRmRead),
    requireAnyPerm(keys.itemStockRmDispose, keys.itemStockRmApproveDispose),
    limitReads,
    validate("query", QueryItemStockDisposalSchema),
    listDisposalHandler("RM"),
);
route.get(
    "/rm/disposal/item-options",
    requirePerm(keys.itemStockRmDispose),
    limitReads,
    validate("query", QueryItemStockDisposalItemOptionSchema),
    itemOptionsHandler("RM"),
);
route.post(
    "/rm/disposal",
    requirePerm(keys.itemStockRmDispose),
    limitWrites,
    disposalBodyLimit,
    validate("json", RequestItemStockRmDisposalSchema),
    createDisposalHandler("RM"),
);
route.get(
    "/rm/disposal/:slug",
    requirePerm(keys.itemStockRmRead),
    requireAnyPerm(keys.itemStockRmDispose, keys.itemStockRmApproveDispose),
    limitReads,
    validate("param", ParamItemStockDisposalSchema),
    detailDisposalHandler("RM"),
);
route.put(
    "/rm/disposal/:slug",
    requirePerm(keys.itemStockRmDispose),
    limitWrites,
    disposalBodyLimit,
    validate("param", ParamItemStockDisposalSchema),
    validate("json", RequestItemStockRmDisposalUpdateSchema),
    updateDisposalHandler("RM"),
);
route.post(
    "/rm/disposal/:slug/cancel",
    requirePerm(keys.itemStockRmDispose),
    limitWrites,
    smallBodyLimit,
    validate("param", ParamItemStockDisposalSchema),
    validate("json", RequestItemStockDisposalCancelSchema),
    cancelDisposalHandler("RM"),
);
// S14, BR7: an act-as session decides no approval. The key, then forbidActAs, then validate.
route.post(
    "/rm/disposal/:slug/approve",
    requirePerm(keys.itemStockRmApproveDispose),
    forbidActAs,
    limitWrites,
    smallBodyLimit,
    validate("param", ParamItemStockDisposalSchema),
    validate("json", RequestItemStockDisposalApproveSchema),
    approveDisposalHandler("RM"),
);
route.post(
    "/rm/disposal/:slug/attachments",
    requirePerm(keys.itemStockRmDispose),
    limitUpload,
    uploadBodyLimit,
    validate("param", ParamItemStockDisposalSchema),
    uploadDisposalAttachmentHandler("RM"),
);
route.get(
    "/rm/disposal/:slug/attachments/:attachment_slug/download",
    requirePerm(keys.itemStockRmRead),
    requireAnyPerm(keys.itemStockRmDispose, keys.itemStockRmApproveDispose),
    limitReads,
    validate("param", ParamItemStockDisposalAttachmentSchema),
    downloadDisposalAttachmentHandler("RM"),
);

export default route;
