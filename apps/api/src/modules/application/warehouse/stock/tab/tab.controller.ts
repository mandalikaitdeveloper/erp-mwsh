import type { Context } from "hono";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { getValidated } from "../../../../../lib/validator.js";
import type { RequestUser } from "../../../../../types/index.js";
import { resolveWarehouseScope } from "../../warehouse.shared.js";
import type { ParamItemStockTabDTO, QueryItemStockTabDTO } from "./tab.schema.js";
import * as tabService from "./tab.service.js";

// Read only: no activity log (BR23 covers the writes). Responses are not cached.
export const readHandler = async (c: Context) => {
    const { slug } = getValidated<ParamItemStockTabDTO>(c, "param");
    const query = getValidated<QueryItemStockTabDTO>(c, "query");
    const scope = resolveWarehouseScope(c.get("user") as RequestUser);
    const data = await tabService.readTab(slug, query, scope);
    c.header("Cache-Control", "no-store");
    return sendSuccess(c, data, 200);
};
