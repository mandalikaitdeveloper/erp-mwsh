import type { Context } from "hono";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { logActivity } from "../../../../../lib/activity-logger.js";
import { getValidated, hasPerm } from "../../../../../lib/validator.js";
import { ForbiddenError } from "../../../../../lib/errors.js";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import * as builderService from "./builder.service.js";
import type { RequestFGBuilderDTO } from "./builder.schema.js";
import type { RequestUser } from "../../../../../types/index.js";

// requirePerm covers the base gate; the rest depends on payload shape, so it
// is enforced here after validation. Backend stays authoritative — the FE
// <Can> gating is UX only.
const assertConditionalPerms = (c: Context, body: RequestFGBuilderDTO): void => {
    const items = body.recipe?.items ?? [];
    const hasNewRM = items.some((item) => item.mode === "NEW");
    const hasExistingRM = items.some((item) => item.mode === "EXISTING");
    const suppliers = [
        ...(body.paired_rm_suppliers ?? []),
        ...items.flatMap((item) => (item.mode === "NEW" ? item.rm.suppliers ?? [] : [])),
    ];

    const need: string[] = [];
    if (body.fg.forecast_group) need.push(PERMISSIONS.forecast.read, PERMISSIONS.forecast.settingsManage);
    if (body.create_paired_rm || hasNewRM) need.push(PERMISSIONS.inventory.rmWrite);
    if (hasExistingRM) need.push(PERMISSIONS.inventory.rmRead);
    if (body.create_paired_rm || items.length > 0) need.push(PERMISSIONS.forecastRecipe.write);
    if (suppliers.some((s) => s.supplier_slug != null)) need.push(PERMISSIONS.supplier.read);
    if (suppliers.some((s) => s.supplier != null)) need.push(PERMISSIONS.supplier.create);

    for (const perm of new Set(need)) {
        if (!hasPerm(c, perm)) throw new ForbiddenError(`Akses ditolak: butuh permission ${perm}`);
    }
};

export const createHandler = async (c: Context) => {
    const body = getValidated<RequestFGBuilderDTO>(c, "json");
    assertConditionalPerms(c, body);

    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await builderService.create(body, actorEmail);

    await logActivity(
        c, "CREATE",
        `Created FG ${body.fg.code} via builder (paired RM: ${data.paired_rm_slug ? "ya" : "tidak"}, ` +
        `${data.created_rm_slugs.length} bahan baru, ${data.recipe_item_count} item resep)`,
    );

    // Mirror fg.controller: planning parameters are only returned to callers
    // holding the FG forecast read permission.
    const payload = hasPerm(c, PERMISSIONS.inventory.fgForecastRead)
        ? data
        : { ...data, fg: { ...data.fg, forecast_param: null } };

    return sendSuccess(c, payload, 201);
};
