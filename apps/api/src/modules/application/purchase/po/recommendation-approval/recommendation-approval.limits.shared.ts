import { bodyLimit } from "hono/body-limit";
import { PayloadTooLargeError } from "../../../../../lib/errors.js";
import { rateLimiter } from "../../../../../middleware/rate.limit.js";

/**
 * The request limits that the preview and the approve share (api.md → Limits). The body is at most 64 KiB (413
 * PAYLOAD_TOO_LARGE before the validation runs). One limiter namespace serves both routes, so ten requests per actor and
 * minute count over preview and approve together. No temporary block: the 429 is always RATE_LIMIT_EXCEEDED (the pattern
 * of `forecast/discontinue/material/material.route.ts`).
 */
export const RECOMMENDATION_APPROVAL_MAX_BODY_BYTES = 64 * 1024;

export const recommendationApprovalBodyLimit = bodyLimit({
    maxSize: RECOMMENDATION_APPROVAL_MAX_BODY_BYTES,
    onError: () => { throw new PayloadTooLargeError("Body melebihi 64 KiB"); },
});

export const limitRecommendationApproval = rateLimiter({
    namespace: "recommendation-approval", maxRequests: 10, interval: 60, temporaryBlockDuration: 0, enableBlocking: false,
});
