import { Hono } from "hono";
import { validate } from "../../../../../lib/validator.js";
import { requirePerm } from "../../../../../middleware/permission.js";
import type { RequestUser } from "../../../../../types/index.js";
import { RequestRecommendationApprovePreviewSchema } from "./recommendation-approval.schema.js";
import { previewHandler } from "./recommendation-approval.controller.js";
import { requireApprovalReleased } from "./recommendation-approval.guard.shared.js";
import { limitRecommendationApproval, recommendationApprovalBodyLimit } from "./recommendation-approval.limits.shared.js";

const recommendationApprovalRoute = new Hono<{ Variables: { user: RequestUser } }>();

// Permission, then the 503 guard (N9), then the body size and the shared limiter, then the validation (api.md → Limits).
recommendationApprovalRoute.post(
    "/preview",
    requirePerm("forecast:rm:approve"),
    requireApprovalReleased,
    recommendationApprovalBodyLimit,
    limitRecommendationApproval,
    validate("json", RequestRecommendationApprovePreviewSchema, 400),
    previewHandler,
);

export default recommendationApprovalRoute;
