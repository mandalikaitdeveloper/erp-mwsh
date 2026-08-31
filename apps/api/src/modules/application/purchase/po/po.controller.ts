import type { Context } from "hono";
import { sendSuccess } from "../../../../lib/api.response.js";
import { getValidated } from "../../../../lib/validator.js";
import { logActivity } from "../../../../lib/activity-logger.js";
import * as poService from "./po.service.js";
import type {
    CancelInput,
    PurchaseOrderDraftInput,
} from "./po.service.js";
import type {
    ParamPurchaseOrderDTO,
    QueryPurchaseOrderDTO,
    RequestPurchaseOrderDTO,
} from "./po.schema.js";
import type { RequestUser } from "../../../../types/index.js";

type DraftWriteContext = Context<{
    Variables: {
        user: RequestUser;
        draftWriteAuthorization: poService.DraftWriteAuthorization;
    };
}>;

export const listHandler = async (c: Context) => {
    const query = getValidated<QueryPurchaseOrderDTO>(c, "query");
    return sendSuccess(c, await poService.list(query), 200);
};

export const detailHandler = async (c: Context) => {
    const { slug } = getValidated<ParamPurchaseOrderDTO>(c, "param");
    return sendSuccess(c, await poService.detail(slug), 200);
};

export const createDraftHandler = async (c: DraftWriteContext) => {
    const body = getValidated<PurchaseOrderDraftInput>(c, "json");
    const actorEmail = c.get("user").email;
    const writeAuthorization = c.get("draftWriteAuthorization");
    const data = await poService.createDraft(body, actorEmail, writeAuthorization);
    await logActivity(c, "CREATE", `Purchase Order draft dibuat ${data.slug}`);
    return sendSuccess(c, data, 201);
};

export const replaceDraftHandler = async (c: DraftWriteContext) => {
    const { slug } = getValidated<ParamPurchaseOrderDTO>(c, "param");
    const body = getValidated<PurchaseOrderDraftInput & { expected_version: number }>(c, "json");
    const actorEmail = c.get("user").email;
    const writeAuthorization = c.get("draftWriteAuthorization");
    const data = await poService.replaceDraft(slug, body, actorEmail, writeAuthorization);
    await logActivity(c, "UPDATE", `Purchase Order draft diganti ${slug}`);
    return sendSuccess(c, data, 200);
};

export const deleteDraftHandler = async (c: Context) => {
    const { slug } = getValidated<ParamPurchaseOrderDTO>(c, "param");
    const body = getValidated<{ expected_version: number }>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await poService.deleteDraft(slug, body, actorEmail);
    await logActivity(c, "DELETE", `Purchase Order draft dihapus ${slug}`);
    return sendSuccess(c, data, 200);
};

export const orderHandler = async (c: Context) => {
    const { slug } = getValidated<ParamPurchaseOrderDTO>(c, "param");
    const body = getValidated<{ expected_version: number }>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await poService.orderPurchaseOrder(slug, body, actorEmail);
    await logActivity(c, "UPDATE", `Purchase Order dipublikasikan ${slug}`);
    return sendSuccess(c, data, 200);
};

export const amendHandler = async (c: Context) => {
    const { slug } = getValidated<ParamPurchaseOrderDTO>(c, "param");
    const body = getValidated<
        Required<Pick<RequestPurchaseOrderDTO, "expected_version" | "reason">>
        & Pick<RequestPurchaseOrderDTO, "expected_delivery_date">
    >(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await poService.amendPurchaseOrder(slug, body, actorEmail);
    await logActivity(c, "UPDATE", `Purchase Order di-amend ${slug}`);
    return sendSuccess(c, data, 200);
};

export const cancelHandler = async (c: Context) => {
    const { slug } = getValidated<ParamPurchaseOrderDTO>(c, "param");
    const body = getValidated<CancelInput>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await poService.cancelPurchaseOrder(slug, body, actorEmail);
    await logActivity(c, "UPDATE", `Purchase Order dibatalkan ${slug}`);
    return sendSuccess(c, data, 200);
};
