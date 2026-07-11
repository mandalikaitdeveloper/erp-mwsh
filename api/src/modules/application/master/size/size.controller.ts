import type { Context } from "hono";
import { sendSuccess } from "../../../../lib/api.response.js";
import { getValidated } from "../../../../lib/validator.js";
import { listSizes } from "./size.service.js";
import type { QuerySizeDTO } from "./size.schema.js";

export const listSizesHandler = async (c: Context) => {
    const query = getValidated<QuerySizeDTO>(c, "query");
    const data = await listSizes(query);
    return sendSuccess(c, data, 200);
};
