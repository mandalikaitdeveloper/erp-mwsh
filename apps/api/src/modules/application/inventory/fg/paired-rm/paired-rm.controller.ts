import type { Context } from "hono";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { logActivity } from "../../../../../lib/activity-logger.js";
import { ForbiddenError } from "../../../../../lib/errors.js";
import { getValidated, hasPerm } from "../../../../../lib/validator.js";
import * as pairedRmService from "./paired-rm.service.js";
import type { ParamFGDTO, RequestFGPairedRmDTO } from "./paired-rm.schema.js";
import type { RequestUser } from "../../../../../types/index.js";

// requirePerm covers inventory:fg:write; the action also writes the RM and the recipe, and link mode
// reads an RM, so those keys are checked here after validation, as the builder does (FG README S01 row).
const assertPairPerms = (c: Context, body: RequestFGPairedRmDTO): void => {
    const need: string[] = [PERMISSIONS.inventory.rmWrite, PERMISSIONS.forecastRecipe.write];
    if (body.mode === "EXISTING") need.push(PERMISSIONS.inventory.rmRead);
    for (const perm of need) {
        if (!hasPerm(c, perm)) throw new ForbiddenError(`Akses ditolak: butuh permission ${perm}`);
    }
};

// S26: an FG code and an RM barcode may hold control characters inside the value; the log keeps none.
const withoutControlChars = (value: string): string => value.replace(/[\u0000-\u001f\u007f]/gu, "");

export const pairHandler = async (c: Context) => {
    const { slug } = getValidated<ParamFGDTO>(c, "param");
    const body = getValidated<RequestFGPairedRmDTO>(c, "json");
    assertPairPerms(c, body);

    const actorEmail = (c.get("user") as RequestUser).email;
    const result = await pairedRmService.pair(slug, body, actorEmail, { canReadRm: hasPerm(c, PERMISSIONS.inventory.rmRead) });

    // The FG code (max 100) and the RM id and barcode come first, so a cut after 252 characters keeps them.
    const barcode = result.rm_barcode === null ? "-" : withoutControlChars(result.rm_barcode);
    await logActivity(
        c, "UPDATE",
        `Paired FG ${withoutControlChars(result.fg_code)} with RM ${result.rm_id} (${barcode})` +
        `${result.created ? "; created RM" : ""}${result.recipe_item_added ? "; added to recipe" : ""}`,
    );
    return sendSuccess(c, result.fg, 200);
};
