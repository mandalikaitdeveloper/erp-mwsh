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

const continuationOf = (head: string, index: number, total: number): string => `${head} (lanjutan ${index}/${total})`;

// One head per list. A longer list goes on in further rows, so no slug is cut (S14).
const packedRows = (head: string, tokens: string[]): string[] => {
    // The widest continuation label bounds every row body, so no row grows past the budget after the packing.
    const bodyBudget = ACTIVITY_BUDGET - (continuationOf(head, 99, 99).length + 1);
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
    return bodies.map((body, index) => (index === 0 ? `${head} ${body}` : `${continuationOf(head, index + 1, bodies.length)} ${body}`));
};

// api.md → Activity log: one row set with the added (+) and removed (-) Outlet slugs, and one with the Outlets made primary (BR25).
// A save with no change at all writes "tanpa perubahan".
const outletSupplyActivityLines = (slug: string, change: OutletSupplyChange): string[] => {
    const suppliedHead = `Warehouse #${slug}: outlet yang disuplai`;
    const suppliedTokens = [...change.removed.map((s) => `-${s}`), ...change.added.map((s) => `+${s}`)];
    const primaryHead = `Warehouse #${slug}: outlet dijadikan utama`;
    const lines = [
        ...(suppliedTokens.length > 0 ? packedRows(suppliedHead, suppliedTokens) : []),
        ...(change.primaried.length > 0 ? packedRows(primaryHead, change.primaried) : []),
    ];
    return lines.length > 0 ? lines : [`${suppliedHead} tanpa perubahan`];
};

export const saveOutletSuppliesHandler = async (c: Context) => {
    const { slug } = getValidated<ParamWarehouseDTO>(c, "param");
    const { outlet_slugs, primary_outlet_slugs } = getValidated<RequestWarehouseOutletSupplyDTO>(c, "json");
    const { data, change } = await saveOutletSupplies(
        slug,
        outlet_slugs,
        resolveWarehouseScope(c.get("user") as RequestUser),
        primary_outlet_slugs ?? [],
    );
    for (const line of outletSupplyActivityLines(slug, change)) await logActivity(c, "UPDATE", line);
    return sendSuccess(c, data, 200);
};
