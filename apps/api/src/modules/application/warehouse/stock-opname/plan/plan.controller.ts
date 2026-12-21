import type { Context } from "hono";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { logActivity } from "../../../../../lib/activity-logger.js";
import { getValidated } from "../../../../../lib/validator.js";
import { requestContext } from "../stock-opname.shared.js";
import * as planService from "./plan.service.js";
import type {
    ParamStockOpnameDTO, QueryStockOpnameDTO, QueryStockOpnameItemDTO, QueryStockOpnamePicOptionDTO,
    RequestCreateStockOpnameDTO, RequestUpdateStockOpnameDTO,
} from "./plan.schema.js";

export const listHandler = async (c: Context) => {
    const query = getValidated<QueryStockOpnameDTO>(c, "query");
    const { actor, scope } = requestContext(c);
    return sendSuccess(c, await planService.list(query, scope, actor), 200);
};

export const picOptionsHandler = async (c: Context) => {
    const query = getValidated<QueryStockOpnamePicOptionDTO>(c, "query");
    return sendSuccess(c, await planService.picOptions(query, requestContext(c).scope), 200);
};

export const detailHandler = async (c: Context) => {
    const { slug } = getValidated<ParamStockOpnameDTO>(c, "param");
    const { actor, scope } = requestContext(c);
    return sendSuccess(c, await planService.detail(slug, scope, actor), 200);
};

export const itemsHandler = async (c: Context) => {
    const { slug } = getValidated<ParamStockOpnameDTO>(c, "param");
    const query = getValidated<QueryStockOpnameItemDTO>(c, "query");
    return sendSuccess(c, await planService.listItems(slug, query, requestContext(c).scope), 200);
};

export const createHandler = async (c: Context) => {
    const body = getValidated<RequestCreateStockOpnameDTO>(c, "json");
    const { actor, scope } = requestContext(c);
    const { opname, replayed } = await planService.create(body, actor, scope);
    // A replay writes no second activity log (AC37).
    if (!replayed) await logActivity(c, "CREATE", `Stock Opname ${opname.document_number}: rencana dibuat (${opname.warehouse.slug})`);
    return sendSuccess(c, opname, replayed ? 200 : 201);
};

export const updateHandler = async (c: Context) => {
    const { slug } = getValidated<ParamStockOpnameDTO>(c, "param");
    const body = getValidated<RequestUpdateStockOpnameDTO>(c, "json");
    const { actor, scope } = requestContext(c);
    const data = await planService.update(slug, body, actor, scope);
    await logActivity(c, "UPDATE", `Stock Opname ${data.document_number}: rencana diubah`);
    return sendSuccess(c, data, 200);
};
