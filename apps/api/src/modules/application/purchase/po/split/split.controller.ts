import type { Context } from "hono";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { getValidated } from "../../../../../lib/validator.js";
import { logActivity } from "../../../../../lib/activity-logger.js";
import type { RequestUser } from "../../../../../types/index.js";
import type { ParamPurchaseOrderDTO } from "../po.schema.js";
import type { SplitBody, SplitPreviewBody } from "./split.service.js";
import * as splitService from "./split.service.js";

type PurchaseContext = Context<{ Variables: { user: RequestUser } }>;

/** POST /:slug/split/preview: reads the plan and writes nothing, so it logs nothing (D8). */
export const previewHandler = async (c: PurchaseContext) => {
    const { slug } = getValidated<ParamPurchaseOrderDTO>(c, "param");
    const body = getValidated<SplitPreviewBody>(c, "json");
    return sendSuccess(c, await splitService.previewSplit(slug, body, c.get("user")), 200);
};

/** POST /:slug/split: one log row per write (api.md → Activity log); a replay returns the first result and logs nothing (BR18). */
export const splitHandler = async (c: PurchaseContext) => {
    const { slug } = getValidated<ParamPurchaseOrderDTO>(c, "param");
    const body = getValidated<SplitBody>(c, "json");
    const actor = c.get("user");
    const result = await splitService.splitDraft(slug, body, actor, actor.email);
    if (!result.replayed) {
        await logActivity(c, "UPDATE", `Purchase Order draft dipisah ${result.origin.slug} (${body.kind}): ${result.created.map((created) => created.slug).join(", ")}`);
    }
    return sendSuccess(c, result, 200);
};
