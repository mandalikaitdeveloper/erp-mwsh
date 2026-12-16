import type { Context } from "hono";
import { sendSuccess } from "../../../../lib/api.response.js";
import { getValidated } from "../../../../lib/validator.js";
import type { RequestUser } from "../../../../types/index.js";
import type { ParamQCPenyerahanDTO, QueryQCPenyerahanDTO, QueryQCPenyerahanLotDTO } from "./penyerahan.schema.js";
import * as penyerahanService from "./penyerahan.service.js";

type QCContext = Context<{ Variables: { user: RequestUser } }>;

export const listLotsHandler = async (c: QCContext) =>
    sendSuccess(c, await penyerahanService.listLots(getValidated<QueryQCPenyerahanLotDTO>(c, "query"), c.get("user")), 200);

export const listHandler = async (c: QCContext) =>
    sendSuccess(c, await penyerahanService.list(getValidated<QueryQCPenyerahanDTO>(c, "query"), c.get("user")), 200);

export const detailHandler = async (c: QCContext) =>
    sendSuccess(c, await penyerahanService.detail(getValidated<ParamQCPenyerahanDTO>(c, "param").slug, c.get("user")), 200);
