import type { Context } from "hono";
import { sendSuccess } from "../../../../lib/api.response.js";
import { getValidated } from "../../../../lib/validator.js";
import type { OutletUploadKindDTO } from "@erp/shared/outlet/upload/upload.schema";
import type { QueryOutletViewDTO } from "./view.schema.js";
import * as viewService from "./view.service.js";

export const createGridHandler = (kind: OutletUploadKindDTO) => async (c: Context) => {
    const query = getValidated<QueryOutletViewDTO>(c, "query");
    const data = await viewService.grid(kind, query);
    c.header("Cache-Control", "no-store");
    return sendSuccess(c, data, 200);
};
