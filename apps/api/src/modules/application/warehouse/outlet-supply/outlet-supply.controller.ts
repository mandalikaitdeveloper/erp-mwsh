import type { Context } from "hono";
import { sendSuccess } from "../../../../lib/api.response.js";
import { getValidated } from "../../../../lib/validator.js";
import { logActivity } from "../../../../lib/activity-logger.js";
import type { RequestUser } from "../../../../types/index.js";
import { resolveWarehouseScope } from "../warehouse.shared.js";
import type { ParamWarehouseDTO } from "../warehouse.schema.js";
import type { RequestWarehouseOutletSupplyDTO } from "./outlet-supply.schema.js";
import { saveOutletSupplies, type OutletSupplyChange } from "./outlet-supply.service.js";

// The activity logger cuts a description at 255 characters. The margin leaves room for its "[act-as <email>] " prefix.
const ACTIVITY_BUDGET = 255 - 80;

// api.md → Activity log: one row with the added (+) and removed (-) Outlet slugs. A longer list goes on in further rows, so no slug is cut (S14).
const outletSupplyActivityLines = (slug: string, change: OutletSupplyChange): string[] => {
    const head = `Warehouse #${slug}: outlet yang disuplai`;
    const tokens = [...change.removed.map((s) => `-${s}`), ...change.added.map((s) => `+${s}`)];
    if (tokens.length === 0) return [`${head} tanpa perubahan`];

    const continuation = (index: number, total: number): string => `Warehouse #${slug}: outlet yang disuplai (lanjutan ${index}/${total})`;
    // The widest continuation label bounds every row body, so no row grows past the budget after the packing.
    const bodyBudget = ACTIVITY_BUDGET - (continuation(99, 99).length + 1);
    const bodies: string[] = [];
    let current = "";
    for (const token of tokens) {
        const candidate = current === "" ? token : `${current} ${token}`;
        if (candidate.length > bodyBudget && current !== "") {
            bodies.push(current);
            current = token;
        } else {
            current = candidate;
        }
    }
    bodies.push(current);
    return bodies.map((body, index) => (index === 0 ? `${head} ${body}` : `${continuation(index + 1, bodies.length)} ${body}`));
};

export const saveOutletSuppliesHandler = async (c: Context) => {
    const { slug } = getValidated<ParamWarehouseDTO>(c, "param");
    const { outlet_slugs } = getValidated<RequestWarehouseOutletSupplyDTO>(c, "json");
    const { data, change } = await saveOutletSupplies(slug, outlet_slugs, resolveWarehouseScope(c.get("user") as RequestUser));
    for (const line of outletSupplyActivityLines(slug, change)) await logActivity(c, "UPDATE", line);
    return sendSuccess(c, data, 200);
};
