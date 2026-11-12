import type { Context } from "hono";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { logActivity } from "../../../../../lib/activity-logger.js";
import { getValidated, hasPerm } from "../../../../../lib/validator.js";
import { ForbiddenError } from "../../../../../lib/errors.js";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import * as builderService from "./builder.service.js";
import type { RequestFGBuilderDTO } from "./builder.schema.js";
import type { RequestUser } from "../../../../../types/index.js";
import { assertForecastParameterWrite } from "../../../../../lib/forecast-permission.js";

// requirePerm covers the base gate; the rest depends on payload shape, so it
// is enforced here after validation. Backend stays authoritative — the FE
// <Can> gating is UX only.
const assertConditionalPerms = (c: Context, body: RequestFGBuilderDTO): void => {
    assertForecastParameterWrite(c, [body.fg.z_value, body.fg.lead_time, body.fg.distribution_percentage, body.fg.safety_percentage], PERMISSIONS.inventory.fgForecastWrite);
    const items = body.recipe?.items ?? [];
    for (const item of items) {
        if (item.mode === "NEW") assertForecastParameterWrite(c, [item.rm.z_value], PERMISSIONS.inventory.rmForecastWrite);
    }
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
    if (suppliers.some((s) => s.supplier != null)) need.push(PERMISSIONS.supplier.create);

    for (const perm of new Set(need)) {
        if (!hasPerm(c, perm)) throw new ForbiddenError(`Akses ditolak: butuh permission ${perm}`);
    }
    // A slug link needs the read key of that supplier's master. The service checks
    // the key per supplier (general vs fragrance); here the caller needs at least one.
    const access = supplierAccess(c);
    if (suppliers.some((s) => s.supplier_slug != null) && !access.general && !access.fragrance) {
        throw new ForbiddenError(`Akses ditolak: butuh permission ${PERMISSIONS.supplier.read}`);
    }
};

const supplierAccess = (c: Context): builderService.SupplierLinkAccess => ({
    general: hasPerm(c, PERMISSIONS.supplier.read),
    fragrance: hasPerm(c, PERMISSIONS.supplier.fragranceRead),
});

export const createHandler = async (c: Context) => {
    const body = getValidated<RequestFGBuilderDTO>(c, "json");
    assertConditionalPerms(c, body);

    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await builderService.create(body, actorEmail, supplierAccess(c));

    await logActivity(
        c, "CREATE",
        `Created FG ${body.fg.code} via builder (paired RM: ${data.paired_rm_slug ? "ya" : "tidak"}, ` +
        `${data.created_rm_slugs.length} bahan baru, ${data.recipe_item_count} item resep, ` +
        `count_fg_stock_in_rm_planning=${data.fg.count_fg_stock_in_rm_planning})`,
    );

    // Mirror fg.controller: planning parameters are only returned to callers
    // holding the FG forecast read permission.
    const payload = hasPerm(c, PERMISSIONS.inventory.fgForecastRead)
        ? data
        : { ...data, fg: { ...data.fg, forecast_param: null } };

    return sendSuccess(c, payload, 201);
};
