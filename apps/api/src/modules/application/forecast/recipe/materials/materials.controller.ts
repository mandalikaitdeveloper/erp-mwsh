import type { Context } from "hono";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { getValidated, hasPerm } from "../../../../../lib/validator.js";
import * as materialsService from "./materials.service.js";
import type { ParamRecipeMaterialDTO, QueryRecipeMaterialDTO } from "./materials.schema.js";

export const detailHandler = async (c: Context) => {
    const { rm_slug } = getValidated<ParamRecipeMaterialDTO>(c, "param");
    const query = getValidated<QueryRecipeMaterialDTO>(c, "query");
    const data = await materialsService.detail(rm_slug, query);
    // Supplier/price metadata is restricted; omit it before serialization rather
    // than trusting the client to ignore it. The access flag drives the UI.
    const canReadCommercial = hasPerm(c, "inventory:rm:read");
    const { commercial, ...publicData } = data;
    return sendSuccess(c, canReadCommercial
        ? { ...publicData, commercial_access: true as const, commercial }
        : { ...publicData, commercial_access: false as const }, 200);
};
