import type { Context } from "hono";
import { sendSuccess } from "../../../lib/api.response.js";
import { getValidated } from "../../../lib/validator.js";
import * as outletService from "./outlet.service.js";
import type { ParamIntegrationOutletDTO, QueryIntegrationOutletPageDTO } from "./outlet.schema.js";

export const pageHandler = async (c: Context) => {
    const query = getValidated<QueryIntegrationOutletPageDTO>(c, "query");
    return sendSuccess(c, await outletService.page(query), 200);
};

export const detailHandler = async (c: Context) => {
    const { code } = getValidated<ParamIntegrationOutletDTO>(c, "param");
    return sendSuccess(c, await outletService.detail(code), 200);
};
