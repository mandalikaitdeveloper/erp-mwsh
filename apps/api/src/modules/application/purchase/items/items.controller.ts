import type { Context } from "hono";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { sendSuccess } from "../../../../lib/api.response.js";
import { getValidated, hasPerm } from "../../../../lib/validator.js";
import type { RequestUser } from "../../../../types/index.js";
import type { QueryItemOptionsDTO } from "./items.schema.js";
import * as itemsService from "./items.service.js";

type ItemsContext = Context<{ Variables: { user: RequestUser } }>;

export const listItemOptionsHandler = async (c: ItemsContext) => {
    const query = getValidated<QueryItemOptionsDTO>(c, "query");
    const access = {
        general: hasPerm(c, PERMISSIONS.supplier.read),
        fragrance: hasPerm(c, PERMISSIONS.supplier.fragranceRead),
    };
    return sendSuccess(c, await itemsService.listItemOptions(query, access), 200);
};
