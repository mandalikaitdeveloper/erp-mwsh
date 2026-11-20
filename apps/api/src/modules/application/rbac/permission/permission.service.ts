import prisma from "../../../../config/prisma.js";
import { getAllPermissions } from "../../../../lib/permissions.js";
import { permissionPrerequisites } from "@erp/shared/rbac/permission-dependencies";
import { permissionLevel } from "@erp/shared/rbac/permission-levels";
import type { ResponsePermissionItemDTO } from "./permission.schema.js";

/**
 * Every key that the Hak Akses editor can offer (docs/modules/sso/api.md → "RBAC permission list"): the static keys, then
 * for each client with an access key, the access key and its catalog keys, retired ones included (BR22, AC25, AC49).
 * One query for all clients (D09). A data key replaces a static item with the same string, so no key appears twice.
 */
export async function listPermissionItems(): Promise<ResponsePermissionItemDTO[]> {
    const clients = await prisma.integrationClient.findMany({
        where: { sso_access_permission: { not: null } },
        orderBy: { code: "asc" },
        select: {
            code: true, name: true, sso_access_permission: true,
            sso_permissions: { orderBy: { key: "asc" }, select: { key: true, description: true, group_label: true, level: true, depends_on: true, retired_at: true } },
        },
    });

    const appItems = clients.flatMap((client): ResponsePermissionItemDTO[] => {
        const app = { code: client.code, name: client.name };
        const access: ResponsePermissionItemDTO = {
            key: client.sso_access_permission as string, description: `Akses aplikasi ${client.name}`, module: client.code, group: "Akses",
            level: "view", depends_on: [], app, retired: false,
        };
        const catalog = client.sso_permissions.map((row): ResponsePermissionItemDTO => ({
            key: row.key, description: row.description, module: client.code, group: row.group_label,
            level: row.level as ResponsePermissionItemDTO["level"], depends_on: row.depends_on, app, retired: row.retired_at !== null,
        }));
        return [access, ...catalog];
    });

    const dataKeys = new Set(appItems.map((item) => item.key));
    const staticItems = getAllPermissions()
        .filter((item) => !dataKeys.has(item.key))
        .map((item): ResponsePermissionItemDTO => ({ ...item, level: permissionLevel(item.key), depends_on: [...permissionPrerequisites(item.key)] }));
    return [...staticItems, ...appItems];
}
