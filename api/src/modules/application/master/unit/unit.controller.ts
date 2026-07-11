import type { Context } from "hono";
import { sendSuccess } from "../../../../lib/api.response.js";
import { getValidated } from "../../../../lib/validator.js";
import { listUnits } from "./unit.service.js";
import type { QueryUnitDTO } from "./unit.schema.js";

export const listUnitsHandler = async (c: Context) => {
    const query = getValidated<QueryUnitDTO>(c, "query");
    const data = await listUnits(query);
    return sendSuccess(c, data, 200);
};
