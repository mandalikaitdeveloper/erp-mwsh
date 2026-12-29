import type { Context } from "hono";
import type { ParamProdevProjectionDTO } from "@erp/shared/prodev/projection.schema";
import { sendSuccess } from "../../../../lib/api.response.js";
import { getValidated } from "../../../../lib/validator.js";
import type { RequestUser } from "../../../../types/index.js";
import type { QueryProdevSignOffDTO } from "./sign-off.schema.js";
import * as signOffService from "./sign-off.service.js";

type ProdevContext = Context<{ Variables: { user: RequestUser } }>;

export const viewHandler = async (c: ProdevContext) => {
    const { id } = getValidated<ParamProdevProjectionDTO>(c, "param");
    const query = getValidated<QueryProdevSignOffDTO>(c, "query");
    return sendSuccess(c, await signOffService.view(id, query), 200);
};
