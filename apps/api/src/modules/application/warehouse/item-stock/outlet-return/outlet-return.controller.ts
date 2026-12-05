import type { Context } from "hono";
import {
    RequestItemStockOutletReturnAttachmentSchema,
    type ParamItemStockOutletReturnAttachmentDTO,
} from "@erp/shared/warehouse/item-stock/outlet-return/outlet-return-attachment.schema";
import { logActivity } from "../../../../../lib/activity-logger.js";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { ValidationError } from "../../../../../lib/errors.js";
import { withoutControlChars } from "../../../../../lib/log-text.js";
import { getValidated } from "../../../../../lib/validator.js";
import type { RequestUser } from "../../../../../types/index.js";
import type {
    ParamItemStockOutletReturnDTO,
    QueryItemStockOutletReturnDTO,
    QueryItemStockOutletReturnOutletOptionDTO,
    RequestItemStockOutletReturnDTO,
    RequestItemStockOutletReturnReverseDTO,
} from "@erp/shared/warehouse/item-stock/outlet-return/outlet-return.schema";
import * as outletReturnService from "./outlet-return.service.js";
import type { OutletReturnActor } from "./outlet-return-write.shared.js";

// Outlet return handlers (api.md → S7e delta, Endpoints; BR23). Thin: each handler validates through the route, calls one exported
// service function, writes one activity row on a first success only, and answers through sendSuccess.

const actorOf = (c: Context): OutletReturnActor => {
    const user = c.get("user") as RequestUser;
    return { id: user.id, email: user.email };
};

// Reads answer no-store, as the item stock reads do.
export const listOutletReturnHandler = async (c: Context) => {
    const query = getValidated<QueryItemStockOutletReturnDTO>(c, "query");
    const data = await outletReturnService.list(query);
    c.header("Cache-Control", "no-store");
    return sendSuccess(c, data, 200);
};

export const outletOptionsHandler = async (c: Context) => {
    const query = getValidated<QueryItemStockOutletReturnOutletOptionDTO>(c, "query");
    const data = await outletReturnService.listOutletOptions(query);
    c.header("Cache-Control", "no-store");
    return sendSuccess(c, data, 200);
};

export const detailOutletReturnHandler = async (c: Context) => {
    const { slug } = getValidated<ParamItemStockOutletReturnDTO>(c, "param");
    const document = await outletReturnService.detail(slug);
    c.header("Cache-Control", "no-store");
    return sendSuccess(c, { document }, 200);
};

export const createOutletReturnHandler = async (c: Context) => {
    const body = getValidated<RequestItemStockOutletReturnDTO>(c, "json");
    const { document, replayed } = await outletReturnService.create(body, actorOf(c));
    // An identical retry returns the first receipt without a second activity row (AC141).
    if (!replayed) {
        // S26, L139: the outlet code and the Warehouse slug are user text; the log line keeps none of their control characters.
        await logActivity(c, "CREATE",
            `Terima retur outlet ${document.document_number} (${document.slug}) dari ${withoutControlChars(document.outlet.code)}: ${document.line_count} barang`);
    }
    return sendSuccess(c, { document, replayed }, replayed ? 200 : 201);
};

// The reversal answers 200 in both cases: it changes the receipt in place and creates no document (api.md → Endpoints).
export const reverseOutletReturnHandler = async (c: Context) => {
    const { slug } = getValidated<ParamItemStockOutletReturnDTO>(c, "param");
    const body = getValidated<RequestItemStockOutletReturnReverseDTO>(c, "json");
    const { document, replayed } = await outletReturnService.reverse(slug, body, actorOf(c));
    if (!replayed) {
        await logActivity(c, "UPDATE",
            `Pembalik retur outlet ${document.document_number} (${document.slug}): ${withoutControlChars(document.reversal_reason ?? "")}`);
    }
    return sendSuccess(c, { document, replayed }, 200);
};

// The multipart fields are parsed here with the shared schema: validate() reads json, query, and param only (L404).
// One file per request: an array or no file is a 422 with the field path.
export const uploadOutletReturnAttachmentHandler = async (c: Context) => {
    const { slug } = getValidated<ParamItemStockOutletReturnDTO>(c, "param");
    const body = await c.req.parseBody({ all: true });
    const file = body["file"];
    if (Array.isArray(file)) {
        throw new ValidationError("Kirim satu file per unggahan", [{ path: ["file"], message: "Kirim satu file per unggahan" }]);
    }
    if (!(file instanceof File)) {
        throw new ValidationError("File lampiran wajib diisi", [{ path: ["file"], message: "File lampiran wajib diisi" }]);
    }
    const parsed = RequestItemStockOutletReturnAttachmentSchema.safeParse({ title: body["title"], idempotency_key: body["idempotency_key"] });
    if (!parsed.success) {
        throw new ValidationError("Data lampiran tidak valid", parsed.error.issues.map((issue) => ({ path: issue.path, message: issue.message })));
    }
    const result = await outletReturnService.uploadAttachment(slug, parsed.data, file, actorOf(c));
    if (!result.replayed) {
        await logActivity(c, "UPDATE",
            `Lampiran "${withoutControlChars(result.attachment.title)}" diunggah ke dokumen retur outlet ${slug}`);
    }
    return sendSuccess(c, result, result.replayed ? 200 : 201);
};

export const downloadOutletReturnAttachmentHandler = async (c: Context) => {
    const { slug, attachment_slug } = getValidated<ParamItemStockOutletReturnAttachmentDTO>(c, "param");
    const data = await outletReturnService.getAttachmentDownload(slug, attachment_slug);
    c.header("Cache-Control", "no-store");
    return sendSuccess(c, data, 200);
};
