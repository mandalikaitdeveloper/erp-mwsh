import type { Context } from "hono";
import { withoutControlText } from "@erp/shared/lib/control-text";
import { logActivity } from "../../../../../lib/activity-logger.js";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { getValidated } from "../../../../../lib/validator.js";
import type { RequestUser } from "../../../../../types/index.js";
import * as mergeService from "./merge.service.js";
import type { MergePreviewRequest, MergeRequest } from "./merge.service.js";

type MergeContext = Context<{ Variables: { user: RequestUser } }>;

// A dry-run POST: it writes nothing, so it has no activity log row (README D16; R002 exempts `previewHandler`).
export const previewHandler = async (c: MergeContext) =>
    sendSuccess(c, await mergeService.previewMerge(getValidated<MergePreviewRequest>(c, "json"), c.get("user")), 200);

export const mergeHandler = async (c: MergeContext) => {
    const user = c.get("user");
    const data = await mergeService.mergeDrafts(getValidated<MergeRequest>(c, "json"), user, user.email);
    // A replay wrote nothing, so it logs nothing (S11). The slugs are stored values, cleaned before they enter the text.
    if (!data.replayed) {
        const removed = data.removed.map((draft) => withoutControlText(draft.slug)).join(", ");
        await logActivity(c, "UPDATE", `Purchase Order draft digabung ke ${withoutControlText(data.main.slug)}: ${removed}`);
    }
    return sendSuccess(c, data, 200);
};
