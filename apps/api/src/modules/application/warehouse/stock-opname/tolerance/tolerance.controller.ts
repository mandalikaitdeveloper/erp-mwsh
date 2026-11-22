import type { Context } from "hono";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { logActivity } from "../../../../../lib/activity-logger.js";
import { getValidated } from "../../../../../lib/validator.js";
import type { RequestUser } from "../../../../../types/index.js";
import { resolveWarehouseScope } from "../../warehouse.shared.js";
import * as toleranceService from "./tolerance.service.js";
import type { RequestStockOpnameToleranceDTO } from "./tolerance.schema.js";

export const updateToleranceHandler = async (c: Context) => {
    const { slug } = getValidated<{ slug: string }>(c, "param");
    const body = getValidated<RequestStockOpnameToleranceDTO>(c, "json");
    const user = c.get("user") as RequestUser;
    const data = await toleranceService.update(slug, body, user.email, resolveWarehouseScope(user));
    await logActivity(c, "UPDATE", `Warehouse #${slug}: toleransi opname ${data.opname_tolerance_pct}%`);
    return sendSuccess(c, data, 200);
};
