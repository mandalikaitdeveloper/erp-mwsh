import { bodyLimit } from "hono/body-limit";
import { PayloadTooLargeError } from "../../../../lib/errors.js";

/**
 * The body size limit of every write route of this folder (api.md → Limits, S06): a body above 64 KiB answers 413
 * PAYLOAD_TOO_LARGE before the validation runs. The route puts it after the permission, the act-as refusal, and the 503 guard, and
 * before `validate(...)`. It is the same limit that the preview and the approve use in `purchase/po/recommendation-approval`. The
 * per-actor rate limit of api.md applies to preview and approve only, so no limiter belongs here.
 */
export const RECOMMENDATION_MAX_BODY_BYTES = 64 * 1024;

export const recommendationBodyLimit = bodyLimit({
    maxSize: RECOMMENDATION_MAX_BODY_BYTES,
    onError: () => { throw new PayloadTooLargeError("Body melebihi 64 KiB"); },
});
