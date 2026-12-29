import type { Context } from "hono";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { getValidated } from "../../../../../lib/validator.js";
import type { QueryRmSignOffDTO } from "./sign-off.schema.js";
import * as signOffService from "./sign-off.service.js";

export const viewHandler = async (c: Context) => {
    const query = getValidated<QueryRmSignOffDTO>(c, "query");
    return sendSuccess(c, await signOffService.view(query), 200);
};
