import type { Context } from "hono";
import { logActivities, logActivity, type ActivityEntry } from "../../../../../lib/activity-logger.js";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { withoutControlChars } from "../../../../../lib/log-text.js";
import { getValidated } from "../../../../../lib/validator.js";
import type { RequestUser } from "../../../../../types/index.js";
import type { RequestRecommendationApproveDTO, RequestRecommendationApprovePreviewDTO, ResponseRecommendationApproveDTO } from "./recommendation-approval.schema.js";
import * as recommendationApprovalService from "./recommendation-approval.service.js";

type ApprovalContext = Context<{ Variables: { user: RequestUser } }>;

// A dry-run POST: it writes nothing, so it has no activity log row (R002 exempts `previewHandler`).
export const previewHandler = async (c: ApprovalContext) =>
    sendSuccess(c, await recommendationApprovalService.previewApproval(getValidated<RequestRecommendationApprovePreviewDTO>(c, "json")), 200);

/** One log entry per unit that the approve changed (S02, BR25, AC32). The label comes before the user value (L652); the Projection name is stripped (L139). */
const logEntriesOf = (data: ResponseRecommendationApproveDTO): ActivityEntry[] =>
    data.results.flatMap((row): ActivityEntry[] => {
        const label = withoutControlChars(row.label);
        if (row.result === "APPROVED") {
            const slugs = row.draft_pos.map((po) => po.po_slug).join(", ");
            return [{ activity: "CREATE", description: `Setujui Rekomendasi RM ${label}: ${row.draft_pos.length} Draft PO${slugs ? ` (${slugs})` : ""}` }];
        }
        if (row.result === "CONFIRMED_EMPTY") return [{ activity: "CREATE", description: `Konfirmasi kosong Rekomendasi RM ${label}` }];
        return [];
    });

export const approveHandler = async (c: ApprovalContext) => {
    const user = c.get("user");
    const data = await recommendationApprovalService.approveRecommendationRequest({
        body: getValidated<RequestRecommendationApproveDTO>(c, "json"),
        actor: { id: user.id, email: user.email },
    });
    // A replay writes nothing, so it writes no log row either (AC32). One row per changed unit: a request of several units writes
    // them in one statement (D09, S22); a request of one unit uses the single call (the R002 form).
    if (!data.replayed) {
        const entries = logEntriesOf(data);
        const [single] = entries;
        if (entries.length === 1 && single) await logActivity(c, single.activity, single.description);
        else await logActivities(c, entries);
    }
    return sendSuccess(c, data, 200);
};
