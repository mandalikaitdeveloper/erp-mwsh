import type { Context } from "hono";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { getValidated } from "../../../../../lib/validator.js";
import type { RequestUser } from "../../../../../types/index.js";
import type { RequestRecommendationApprovePreviewDTO } from "./recommendation-approval.schema.js";
import * as recommendationApprovalService from "./recommendation-approval.service.js";

type ApprovalContext = Context<{ Variables: { user: RequestUser } }>;

// A dry-run POST: it writes nothing, so it has no activity log row (R002 exempts `previewHandler`).
export const previewHandler = async (c: ApprovalContext) =>
    sendSuccess(c, await recommendationApprovalService.previewApproval(getValidated<RequestRecommendationApprovePreviewDTO>(c, "json")), 200);
