import type { Context } from "hono";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { logActivity } from "../../../../../lib/activity-logger.js";
import { ForbiddenError } from "../../../../../lib/errors.js";
import { withoutControlChars } from "../../../../../lib/log-text.js";
import { getValidated, hasPerm } from "../../../../../lib/validator.js";
import * as pairedRmService from "./paired-rm.service.js";
import type { ParamFGDTO, RequestFGPairedRmDTO } from "./paired-rm.schema.js";
import type { RequestUser } from "../../../../../types/index.js";

// requirePerm covers inventory:fg:write; the action also writes the RM and the recipe, and link mode
// reads an RM, so those keys are checked here after validation, as the builder does (FG README S01 row).
// Shared with the FG create (README PC1): the same keys for the pair at create.
export const assertPairPerms = (c: Context, body: RequestFGPairedRmDTO): void => {
    const need: string[] = [PERMISSIONS.inventory.rmWrite, PERMISSIONS.forecastRecipe.write];
    if (body.mode === "EXISTING") need.push(PERMISSIONS.inventory.rmRead);
    for (const perm of need) {
        if (!hasPerm(c, perm)) throw new ForbiddenError(`Akses ditolak: butuh permission ${perm}`);
    }
};

// S26: an FG code and an RM barcode may hold control characters inside the value; the log keeps none.
// The helper lives in lib/log-text.ts (shared with the item stock adjust log); this re-export keeps fg.controller.ts unchanged.
export { withoutControlChars };

/** The RM part of a pair log line: RM id and barcode first (the log cuts after 252 characters), control characters removed. */
export const pairLogDetail = (pair: { rm_id: string; rm_barcode: string | null; created: boolean; recipe_item_added: boolean }): string =>
    `RM ${pair.rm_id} (${pair.rm_barcode === null ? "-" : withoutControlChars(pair.rm_barcode)})` +
    `${pair.created ? "; created RM" : ""}${pair.recipe_item_added ? "; added to recipe" : ""}`;

export const pairHandler = async (c: Context) => {
    const { slug } = getValidated<ParamFGDTO>(c, "param");
    const body = getValidated<RequestFGPairedRmDTO>(c, "json");
    assertPairPerms(c, body);

    const actorEmail = (c.get("user") as RequestUser).email;
    const result = await pairedRmService.pair(slug, body, actorEmail, { canReadRm: hasPerm(c, PERMISSIONS.inventory.rmRead) });

    // The FG code (max 100) and the RM id and barcode come first, so a cut after 252 characters keeps them.
    await logActivity(c, "UPDATE", `Paired FG ${withoutControlChars(result.fg_code)} with ${pairLogDetail(result)}`);
    return sendSuccess(c, result.fg, 200);
};
