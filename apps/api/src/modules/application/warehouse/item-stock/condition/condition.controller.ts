import type { Context } from "hono";
import {
    RequestItemStockConditionAttachmentSchema,
    type ParamItemStockConditionAttachmentDTO,
} from "@erp/shared/warehouse/item-stock/condition/condition-attachment.schema";
import { logActivity } from "../../../../../lib/activity-logger.js";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { ValidationError } from "../../../../../lib/errors.js";
import { withoutControlChars } from "../../../../../lib/log-text.js";
import { getValidated, hasPerm } from "../../../../../lib/validator.js";
import type { RequestUser } from "../../../../../types/index.js";
import type {
    ParamItemStockConditionDTO,
    QueryItemStockConditionDTO,
    RequestItemStockConditionDTO,
    RequestItemStockConditionReverseDTO,
    ResponseItemStockConditionDocumentDTO,
} from "./condition.schema.js";
import * as rejectService from "./condition.service.js";
import type { RejectActor } from "./condition-write.shared.js";

// FG condition handlers (api.md → Endpoints; BR23). Thin: each handler validates through the route, calls one exported
// service function, writes one activity row on a first success only, and answers through sendSuccess.

// `hasKey` answers the permission check through the request, so the service decides the key of a move (BR74).
const actorOf = (c: Context): RejectActor => {
    const user = c.get("user") as RequestUser;
    return { id: user.id, email: user.email, hasKey: (key) => hasPerm(c, key) };
};

// The reject move keeps its S7b log text (api.md → Activity log). Other moves name both conditions.
const isRejectMove = (document: Pick<ResponseItemStockConditionDocumentDTO, "from_condition" | "to_condition">): boolean =>
    document.from_condition === "GOOD" && document.to_condition === "REJECT";

// Reads answer no-store, as the item stock reads do.
export const listRejectHandler = async (c: Context) => {
    const query = getValidated<QueryItemStockConditionDTO>(c, "query");
    const data = await rejectService.list(query);
    c.header("Cache-Control", "no-store");
    return sendSuccess(c, data, 200);
};

export const detailRejectHandler = async (c: Context) => {
    const { slug } = getValidated<ParamItemStockConditionDTO>(c, "param");
    const data = await rejectService.detail(slug);
    c.header("Cache-Control", "no-store");
    return sendSuccess(c, data, 200);
};

export const createRejectHandler = async (c: Context) => {
    const body = getValidated<RequestItemStockConditionDTO>(c, "json");
    const { document, replayed } = await rejectService.create(body, actorOf(c));
    // An identical retry returns the first document without a second activity row (BR23).
    if (!replayed) {
        // S26, L139: the reason, the SKU, and the Warehouse slug are user text; the log line keeps none of their control characters.
        const detail = `${withoutControlChars(document.item.sku)} @${withoutControlChars(document.location.slug)}: ${document.qty} (${withoutControlChars(document.reason)})`;
        const text = isRejectMove(document)
            ? `Reject FG ${document.document_number} (${document.slug}) ${detail}`
            : `Pindah kondisi FG ${document.document_number}: ${document.from_condition} → ${document.to_condition} (${document.slug}) ${detail}`;
        await logActivity(c, "CREATE", text);
    }
    return sendSuccess(c, { document, replayed }, replayed ? 200 : 201);
};

export const reverseRejectHandler = async (c: Context) => {
    const { slug } = getValidated<ParamItemStockConditionDTO>(c, "param");
    const body = getValidated<RequestItemStockConditionReverseDTO>(c, "json");
    const { document, replayed } = await rejectService.reverse(slug, body, actorOf(c));
    if (!replayed) {
        // The reversal runs the other way: its from is the original to, so the swapped pair names the original move.
        const text = isRejectMove({ from_condition: document.to_condition, to_condition: document.from_condition })
            ? `Pembalik reject FG ${document.document_number} (${document.slug}) untuk ${slug}: ${withoutControlChars(document.reason)}`
            : `Pembalik kondisi FG ${document.document_number} (${document.slug}) untuk ${slug}: ${withoutControlChars(document.reason)}`;
        await logActivity(c, "CREATE", text);
    }
    return sendSuccess(c, { document, replayed }, replayed ? 200 : 201);
};

// The multipart fields are parsed here with the shared schema: validate() reads json, query, and param only (L404).
// One file per request: an array or no file is a 422 with the field path.
export const uploadRejectAttachmentHandler = async (c: Context) => {
    const { slug } = getValidated<ParamItemStockConditionDTO>(c, "param");
    const body = await c.req.parseBody({ all: true });
    const file = body["file"];
    if (Array.isArray(file)) {
        throw new ValidationError("Kirim satu file per unggahan", [{ path: ["file"], message: "Kirim satu file per unggahan" }]);
    }
    if (!(file instanceof File)) {
        throw new ValidationError("File lampiran wajib diisi", [{ path: ["file"], message: "File lampiran wajib diisi" }]);
    }
    const parsed = RequestItemStockConditionAttachmentSchema.safeParse({ title: body["title"], idempotency_key: body["idempotency_key"] });
    if (!parsed.success) {
        throw new ValidationError("Data lampiran tidak valid", parsed.error.issues.map((issue) => ({ path: issue.path, message: issue.message })));
    }
    const result = await rejectService.uploadAttachment(slug, parsed.data, file, actorOf(c));
    if (!result.replayed) {
        await logActivity(c, "UPDATE",
            `Lampiran "${withoutControlChars(result.attachment.title)}" diunggah ke dokumen kondisi FG ${slug}`);
    }
    return sendSuccess(c, result, result.replayed ? 200 : 201);
};

export const downloadRejectAttachmentHandler = async (c: Context) => {
    const { slug, attachment_slug } = getValidated<ParamItemStockConditionAttachmentDTO>(c, "param");
    const data = await rejectService.getAttachmentDownload(slug, attachment_slug);
    c.header("Cache-Control", "no-store");
    return sendSuccess(c, data, 200);
};
