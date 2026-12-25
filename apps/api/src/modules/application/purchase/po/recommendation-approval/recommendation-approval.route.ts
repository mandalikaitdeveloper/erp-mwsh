import { Hono } from "hono";
import { validate } from "../../../../../lib/validator.js";
import { forbidActAs } from "../../../../../middleware/act-as.js";
import { requirePerm } from "../../../../../middleware/permission.js";
import type { RequestUser } from "../../../../../types/index.js";
import { RequestRecommendationApprovePreviewSchema, RequestRecommendationApproveSchema } from "./recommendation-approval.schema.js";
import { approveHandler, previewHandler } from "./recommendation-approval.controller.js";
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

// The approve: the same chain and the same limiter as the preview, with `forbidActAs` after the permission (BR19, AC25).
recommendationApprovalRoute.post(
    "/approve",
    requirePerm("forecast:rm:approve"),
    forbidActAs,
    requireApprovalReleased,
    recommendationApprovalBodyLimit,
    limitRecommendationApproval,
    validate("json", RequestRecommendationApproveSchema, 400),
    approveHandler,
);

export default recommendationApprovalRoute;
