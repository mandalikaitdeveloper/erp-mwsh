import type { Context } from "hono";
import {
    RequestItemStockRejectAttachmentSchema,
    type ParamItemStockRejectAttachmentDTO,
} from "@erp/shared/warehouse/item-stock/reject/reject-attachment.schema";
import { logActivity } from "../../../../../lib/activity-logger.js";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { ValidationError } from "../../../../../lib/errors.js";
import { withoutControlChars } from "../../../../../lib/log-text.js";
import { getValidated } from "../../../../../lib/validator.js";
import type { RequestUser } from "../../../../../types/index.js";
import type {
    ParamItemStockRejectDTO,
    QueryItemStockRejectDTO,
    RequestItemStockRejectDTO,
    RequestItemStockRejectReverseDTO,
} from "./reject.schema.js";
import * as rejectService from "./reject.service.js";

// FG reject handlers (api.md → Endpoints; BR23). Thin: each handler validates through the route, calls one exported
// service function, writes one activity row on a first success only, and answers through sendSuccess.

const actorOf = (c: Context) => {
    const user = c.get("user") as RequestUser;
    return { id: user.id, email: user.email };
};

// Reads answer no-store, as the item stock reads do.
export const listRejectHandler = async (c: Context) => {
    const query = getValidated<QueryItemStockRejectDTO>(c, "query");
    const data = await rejectService.list(query);
    c.header("Cache-Control", "no-store");
    return sendSuccess(c, data, 200);
};

export const detailRejectHandler = async (c: Context) => {
    const { slug } = getValidated<ParamItemStockRejectDTO>(c, "param");
    const data = await rejectService.detail(slug);
    c.header("Cache-Control", "no-store");
    return sendSuccess(c, data, 200);
};

export const createRejectHandler = async (c: Context) => {
    const body = getValidated<RequestItemStockRejectDTO>(c, "json");
    const { document, replayed } = await rejectService.create(body, actorOf(c));
    // An identical retry returns the first document without a second activity row (BR23).
    if (!replayed) {
        // S26, L139: the reason, the SKU, and the Warehouse slug are user text; the log line keeps none of their control characters.
        await logActivity(c, "CREATE",
            `Reject FG ${document.document_number} (${document.slug}) ${withoutControlChars(document.item.sku)} @${withoutControlChars(document.location.slug)}: ${document.qty} (${withoutControlChars(document.reason)})`);
    }
    return sendSuccess(c, { document, replayed }, replayed ? 200 : 201);
};

export const reverseRejectHandler = async (c: Context) => {
    const { slug } = getValidated<ParamItemStockRejectDTO>(c, "param");
    const body = getValidated<RequestItemStockRejectReverseDTO>(c, "json");
    const { document, replayed } = await rejectService.reverse(slug, body, actorOf(c));
    if (!replayed) {
        await logActivity(c, "CREATE",
            `Pembalik reject FG ${document.document_number} (${document.slug}) untuk ${slug}: ${withoutControlChars(document.reason)}`);
    }
    return sendSuccess(c, { document, replayed }, replayed ? 200 : 201);
};

// The multipart fields are parsed here with the shared schema: validate() reads json, query, and param only (L404).
// One file per request: an array or no file is a 422 with the field path.
export const uploadRejectAttachmentHandler = async (c: Context) => {
    const { slug } = getValidated<ParamItemStockRejectDTO>(c, "param");
    const body = await c.req.parseBody({ all: true });
    const file = body["file"];
    if (Array.isArray(file)) {
        throw new ValidationError("Kirim satu file per unggahan", [{ path: ["file"], message: "Kirim satu file per unggahan" }]);
    }
    if (!(file instanceof File)) {
        throw new ValidationError("File lampiran wajib diisi", [{ path: ["file"], message: "File lampiran wajib diisi" }]);
    }
    const parsed = RequestItemStockRejectAttachmentSchema.safeParse({ title: body["title"], idempotency_key: body["idempotency_key"] });
    if (!parsed.success) {
        throw new ValidationError("Data lampiran tidak valid", parsed.error.issues.map((issue) => ({ path: issue.path, message: issue.message })));
    }
    const result = await rejectService.uploadAttachment(slug, parsed.data, file, actorOf(c));
    if (!result.replayed) {
        await logActivity(c, "UPDATE",
            `Lampiran "${withoutControlChars(result.attachment.title)}" diunggah ke dokumen reject FG ${slug}`);
    }
    return sendSuccess(c, result, result.replayed ? 200 : 201);
};

export const downloadRejectAttachmentHandler = async (c: Context) => {
    const { slug, attachment_slug } = getValidated<ParamItemStockRejectAttachmentDTO>(c, "param");
    const data = await rejectService.getAttachmentDownload(slug, attachment_slug);
    c.header("Cache-Control", "no-store");
    return sendSuccess(c, data, 200);
};
