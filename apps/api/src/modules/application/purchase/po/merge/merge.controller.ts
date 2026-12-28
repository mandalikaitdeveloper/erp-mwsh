import type { Context } from "hono";
import { withoutControlText } from "@erp/shared/lib/control-text";
import { logActivity } from "../../../../../lib/activity-logger.js";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { ForbiddenError, NotFoundError } from "../../../../../lib/errors.js";
import { getValidated } from "../../../../../lib/validator.js";
import type { RequestUser } from "../../../../../types/index.js";
import * as mergeService from "./merge.service.js";
import type { MergePreviewRequest, MergeRequest } from "./merge.service.js";

type MergeContext = Context<{ Variables: { user: RequestUser } }>;

/**
 * AB4, S05: a draft of a category that the actor cannot write answers 404, as an unknown slug does. The service checks the category
 * before any lock and any write, so nothing has changed when it refuses; the 403 turns into the same 404 for every named draft.
 */
const hideOutOfScope = async <T>(work: Promise<T>): Promise<T> => {
    try {
        return await work;
    } catch (error) {
        if (error instanceof ForbiddenError) throw new NotFoundError("Purchase Order tidak ditemukan");
        throw error;
    }
};

// A dry-run POST: it writes nothing, so it has no activity log row (README D16; R002 exempts `previewHandler`).
export const previewHandler = async (c: MergeContext) =>
    sendSuccess(c, await hideOutOfScope(mergeService.previewMerge(getValidated<MergePreviewRequest>(c, "json"), c.get("user"))), 200);

export const mergeHandler = async (c: MergeContext) => {
    const user = c.get("user");
    const data = await hideOutOfScope(mergeService.mergeDrafts(getValidated<MergeRequest>(c, "json"), user, user.email));
    // A replay wrote nothing, so it logs nothing (S11). The slugs are stored values, cleaned before they enter the text.
    if (!data.replayed) {
        const removed = data.removed.map((draft) => withoutControlText(draft.slug)).join(", ");
        await logActivity(c, "UPDATE", `Purchase Order draft digabung ke ${withoutControlText(data.main.slug)}: ${removed}`);
    }
    return sendSuccess(c, data, 200);
};
