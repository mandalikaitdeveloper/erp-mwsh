import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import type { ProdevProjectionStatusDTO } from "@erp/shared";

/**
 * Edit controls show for `prodev:manage` on an `OPEN` Projection. A `FINISHED` Projection is read-only
 * (BR16). UX only: the backend `requirePerm` and its status guard decide (FS01).
 */
export function useCanEditProjection(status: ProdevProjectionStatusDTO): boolean {
    const { has } = usePermissions();
    return status === "OPEN" && has(PERMISSIONS.prodev.manage);
}
