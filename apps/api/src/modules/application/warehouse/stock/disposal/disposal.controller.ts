import type { Context } from "hono";
import type { ItemType } from "@prisma/client";
import {
    RequestItemStockDisposalAttachmentSchema,
    type ParamItemStockDisposalAttachmentDTO,
} from "@erp/shared/warehouse/stock/disposal/disposal-attachment.schema";
import { logActivity } from "../../../../../lib/activity-logger.js";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { ValidationError } from "../../../../../lib/errors.js";
import { withoutControlChars } from "../../../../../lib/log-text.js";
import { getValidated } from "../../../../../lib/validator.js";
import type { RequestUser } from "../../../../../types/index.js";
import type {
    ParamItemStockDisposalDTO,
    QueryItemStockDisposalDTO,
    QueryItemStockDisposalItemOptionDTO,
    RequestItemStockDisposalApproveDTO,
    RequestItemStockDisposalCancelDTO,
    RequestItemStockDisposalDTO,
    RequestItemStockDisposalUpdateDTO,
} from "@erp/shared/warehouse/stock/disposal/disposal.schema";
import * as disposalService from "./disposal.service.js";
import type { DisposalActor } from "./disposal-write.shared.js";

// Disposal handlers (api.md → S7e delta, Endpoints; BR23). Thin: each handler validates through the route, calls one exported
// service function, writes one activity row on a first success only, and answers through sendSuccess. Each export is a factory
// that takes the item type: the FG routes pass "FG", the RM routes pass "RM" (api.md → RM disposal contract).

const actorOf = (c: Context): DisposalActor => {
    const user = c.get("user") as RequestUser;
    return { id: user.id, email: user.email };
};

// Reads answer no-store, as the item stock reads do.
export const listDisposalHandler = (itemType: ItemType) => async (c: Context) => {
    const query = getValidated<QueryItemStockDisposalDTO>(c, "query");
    const data = await disposalService.list(query, itemType);
    c.header("Cache-Control", "no-store");
    return sendSuccess(c, data, 200);
};

export const itemOptionsHandler = (itemType: ItemType) => async (c: Context) => {
    const query = getValidated<QueryItemStockDisposalItemOptionDTO>(c, "query");
    const data = await disposalService.listItemOptions(query, itemType);
    c.header("Cache-Control", "no-store");
    return sendSuccess(c, data, 200);
};

export const detailDisposalHandler = (itemType: ItemType) => async (c: Context) => {
    const { slug } = getValidated<ParamItemStockDisposalDTO>(c, "param");
    const document = await disposalService.detail(slug, itemType);
    c.header("Cache-Control", "no-store");
    return sendSuccess(c, { document }, 200);
};

export const createDisposalHandler = (itemType: ItemType) => async (c: Context) => {
    const body = getValidated<RequestItemStockDisposalDTO>(c, "json");
    const { document, replayed } = await disposalService.create(body, actorOf(c), itemType);
    // An identical retry returns the first disposal without a second activity row (AC141).
    if (!replayed) {
        // S26, L139: the document number and the slug are system text; the log line keeps no control character of the user text.
        await logActivity(c, "CREATE",
            `Pemusnahan ${document.document_number} (${document.slug}): ${document.line_count} barang`);
    }
    return sendSuccess(c, { document, replayed }, replayed ? 200 : 201);
};

export const updateDisposalHandler = (itemType: ItemType) => async (c: Context) => {
    const { slug } = getValidated<ParamItemStockDisposalDTO>(c, "param");
    const body = getValidated<RequestItemStockDisposalUpdateDTO>(c, "json");
    const { document } = await disposalService.update(slug, body, actorOf(c), itemType);
    await logActivity(c, "UPDATE",
        `Ubah pemusnahan ${document.document_number} (${document.slug}): ${document.line_count} barang`);
    return sendSuccess(c, { document }, 200);
};

export const cancelDisposalHandler = (itemType: ItemType) => async (c: Context) => {
    const { slug } = getValidated<ParamItemStockDisposalDTO>(c, "param");
    const body = getValidated<RequestItemStockDisposalCancelDTO>(c, "json");
    const { document } = await disposalService.cancel(slug, body, actorOf(c), itemType);
    await logActivity(c, "UPDATE",
        `Batalkan pemusnahan ${document.document_number} (${document.slug}): ${withoutControlChars(document.cancel_reason ?? "")}`);
    return sendSuccess(c, { document }, 200);
};

export const approveDisposalHandler = (itemType: ItemType) => async (c: Context) => {
    const { slug } = getValidated<ParamItemStockDisposalDTO>(c, "param");
    const body = getValidated<RequestItemStockDisposalApproveDTO>(c, "json");
    const { document } = await disposalService.approve(slug, body, actorOf(c), itemType);
    await logActivity(c, "UPDATE",
        `Setujui pemusnahan ${document.document_number} (${document.slug})`);
    return sendSuccess(c, { document }, 200);
};

// The multipart fields are parsed here with the shared schema: validate() reads json, query, and param only (L404).
// One file per request: an array or no file is a 422 with the field path.
export const uploadDisposalAttachmentHandler = (itemType: ItemType) => async (c: Context) => {
    const { slug } = getValidated<ParamItemStockDisposalDTO>(c, "param");
    const body = await c.req.parseBody({ all: true });
    const file = body["file"];
    if (Array.isArray(file)) {
        throw new ValidationError("Kirim satu file per unggahan", [{ path: ["file"], message: "Kirim satu file per unggahan" }]);
    }
    if (!(file instanceof File)) {
        throw new ValidationError("File lampiran wajib diisi", [{ path: ["file"], message: "File lampiran wajib diisi" }]);
    }
    const parsed = RequestItemStockDisposalAttachmentSchema.safeParse({ title: body["title"], idempotency_key: body["idempotency_key"] });
    if (!parsed.success) {
        throw new ValidationError("Data lampiran tidak valid", parsed.error.issues.map((issue) => ({ path: issue.path, message: issue.message })));
    }
    const result = await disposalService.uploadAttachment(slug, parsed.data, file, actorOf(c), itemType);
    if (!result.replayed) {
        await logActivity(c, "UPDATE",
            `Lampiran "${withoutControlChars(result.attachment.title)}" diunggah ke dokumen pemusnahan ${slug}`);
    }
    return sendSuccess(c, result, result.replayed ? 200 : 201);
};

export const downloadDisposalAttachmentHandler = (itemType: ItemType) => async (c: Context) => {
    const { slug, attachment_slug } = getValidated<ParamItemStockDisposalAttachmentDTO>(c, "param");
    const data = await disposalService.getAttachmentDownload(slug, attachment_slug, itemType);
    c.header("Cache-Control", "no-store");
    return sendSuccess(c, data, 200);
};
