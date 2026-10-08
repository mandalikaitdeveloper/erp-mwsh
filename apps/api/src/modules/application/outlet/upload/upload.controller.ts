import type { Context } from "hono";
import { sendSuccess } from "../../../../lib/api.response.js";
import { logActivity } from "../../../../lib/activity-logger.js";
import { GetUploadedJsonFile } from "../../../../lib/get.file.js";
import { getValidated } from "../../../../lib/validator.js";
import type { RequestUser } from "../../../../types/index.js";
import * as uploadService from "./upload.service.js";
import type {
    OutletUploadKindDTO,
    ParamOutletUploadDTO,
    QueryOutletUploadDTO,
    RequestOutletUploadDTO,
} from "./upload.schema.js";

type UploadContext = Context<{ Variables: { user: RequestUser } }>;

export const createPreviewHandler = (kind: OutletUploadKindDTO) => async (c: UploadContext) => {
    const file = await GetUploadedJsonFile(c, 413);
    const data = await uploadService.preview(kind, file, c.get("user").email);
    await logActivity(
        c,
        "CREATE",
        `Preview upload ${kind} ${data.month}/${data.year} (${data.summary.stored_rows} baris tersimpan)`,
    );
    return sendSuccess(c, data, 201);
};

export const createGetPreviewHandler = (kind: OutletUploadKindDTO) => async (c: UploadContext) => {
    const { upload_id } = getValidated<ParamOutletUploadDTO>(c, "param");
    const query = getValidated<QueryOutletUploadDTO>(c, "query");
    const data = await uploadService.getPreview(kind, upload_id, query, c.get("user").email);
    return sendSuccess(c, data, 200);
};

export const createExecuteHandler = (kind: OutletUploadKindDTO) => async (c: UploadContext) => {
    const body = getValidated<RequestOutletUploadDTO>(c, "json");
    const data = await uploadService.execute(kind, body, c.get("user").email);
    await logActivity(
        c,
        "CREATE",
        `Simpan upload ${kind} ${data.month}/${data.year} (${data.stored_rows} baris, ${data.invalid_rows} invalid)`,
    );
    return sendSuccess(c, data, 200);
};
