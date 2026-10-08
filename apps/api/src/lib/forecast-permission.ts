import type { Context } from "hono";
import { hasPerm } from "./validator.js";
import { ForbiddenError } from "./errors.js";
import type { PermissionKey } from "@erp/shared/rbac/permissions";

export function assertForecastParameterWrite(c: Context, values: readonly (number | null | undefined)[], permission: PermissionKey): void {
    if (values.some((value) => value !== undefined) && !hasPerm(c, permission)) {
        throw new ForbiddenError(`Akses ditolak: perubahan parameter forecast membutuhkan permission ${permission}`);
    }
}
