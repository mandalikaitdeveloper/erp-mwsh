import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { PayloadTooLargeError } from "../../../../lib/errors.js";
import { MAX_FILE_BYTES } from "../../../../lib/get.file.js";
import { validate } from "../../../../lib/validator.js";
import { requirePerm } from "../../../../middleware/permission.js";
import type { RequestUser } from "../../../../types/index.js";
import {
    createExecuteHandler,
    createGetPreviewHandler,
    createPreviewHandler,
} from "./upload.controller.js";
import {
    ParamOutletUploadSchema,
    QueryOutletUploadSchema,
    RequestOutletUploadSchema,
    type OutletUploadKindDTO,
} from "./upload.schema.js";

const PERMISSION_KEY: Record<OutletUploadKindDTO, "outlet:sales:upload" | "outlet:bardat:upload"> = {
    SALES: "outlet:sales:upload",
    BARDAT: "outlet:bardat:upload",
};

/**
 * Shared upload route builder. Mount one per kind; each operation is gated with
 * the kind-specific permission from the shared registry.
 */
export const createUploadRoute = (kind: OutletUploadKindDTO) => {
    const uploadRoute = new Hono<{ Variables: { user: RequestUser } }>();
    const permission = PERMISSION_KEY[kind];

    uploadRoute.post(
        "/preview",
        requirePerm(permission),
        bodyLimit({
            maxSize: MAX_FILE_BYTES + 1024 * 1024,
            onError: () => { throw new PayloadTooLargeError("Ukuran multipart melebihi batas 10 MB"); },
        }),
        createPreviewHandler(kind),
    );

    uploadRoute.get(
        "/preview/:upload_id",
        requirePerm(permission),
        validate("param", ParamOutletUploadSchema),
        validate("query", QueryOutletUploadSchema),
        createGetPreviewHandler(kind),
    );

    uploadRoute.post(
        "/execute",
        requirePerm(permission),
        validate("json", RequestOutletUploadSchema),
        createExecuteHandler(kind),
    );

    return uploadRoute;
};

export default createUploadRoute;
