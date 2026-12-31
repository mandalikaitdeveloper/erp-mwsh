import type { Context } from "hono";
import type { z } from "zod";
import { logActivity } from "../../../../../lib/activity-logger.js";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { getValidated } from "../../../../../lib/validator.js";
import type { RequestUser } from "../../../../../types/index.js";
import type { ParamPurchaseOrderDTO } from "../po.schema.js";
import * as supplierChangeService from "./supplier-change.service.js";
import type { QuerySupplierOptionsSchema, RequestSupplierChangeDTO, RequestSupplierChangePreviewDTO } from "./supplier-change.schema.js";

type SupplierChangeContext = Context<{ Variables: { user: RequestUser } }>;

export const supplierOptionsHandler = async (c: SupplierChangeContext) => {
    const { slug } = getValidated<ParamPurchaseOrderDTO>(c, "param");
    const query = getValidated<z.output<typeof QuerySupplierOptionsSchema>>(c, "query");
    return sendSuccess(c, await supplierChangeService.supplierOptions(slug, query, c.get("user")), 200);
};

// A dry-run POST: it writes nothing, so it has no activity log row (D16; R002 exempts `previewHandler`).
export const previewHandler = async (c: SupplierChangeContext) => {
    const { slug } = getValidated<ParamPurchaseOrderDTO>(c, "param");
    const body = getValidated<RequestSupplierChangePreviewDTO>(c, "json");
    return sendSuccess(c, await supplierChangeService.previewSupplierChange(slug, body, c.get("user")), 200);
};

export const changeHandler = async (c: SupplierChangeContext) => {
    const { slug } = getValidated<ParamPurchaseOrderDTO>(c, "param");
    const body = getValidated<RequestSupplierChangeDTO>(c, "json");
    const actor = c.get("user");
    const { result, facts } = await supplierChangeService.changeSupplierLogged(slug, body, actor, actor.email);
    // A replay returns the first result and writes no second activity log row (api.md → Activity log, S11).
    if (!result.replayed) {
        const target = result.target === null ? "" : ` ke ${result.target.slug}`;
        // draft-move-panel api.md: with the current supplier the lines moved and the supplier did not change.
        await logActivity(c, "UPDATE", facts.keepsSupplier
            ? `Baris Purchase Order draft dipindah ${result.origin.slug}: ${facts.movedLineCount} baris${target}`
            : `Supplier Purchase Order draft diganti ${result.origin.slug}: ${facts.oldSupplierSlug ?? "-"} → ${body.supplier_slug}, ${facts.movedLineCount} baris${target}`);
    }
    return sendSuccess(c, result, 200);
};
