import prisma from "../../../../config/prisma.js";
import { logger } from "../../../../lib/logger.js";
import { getAllPermissions } from "../../../../lib/permissions.js";
import { permissionPrerequisites } from "@erp/shared/rbac/permission-dependencies";
import { permissionLevel } from "@erp/shared/rbac/permission-levels";
import { WAREHOUSE_READ_BASE, buildWarehouseReadKey, parseWarehouseReadKey } from "@erp/shared/rbac/scoped-keys";
import type { ResponsePermissionItemDTO } from "./permission.schema.js";

// S22, D10: hard maximums for one list. BR25 caps a catalog at 200 active keys, so these hold far more than a real deployment.
export const MAX_PERMISSION_LIST_CLIENTS = 100;
export const MAX_PERMISSION_LIST_CATALOG_ROWS = 20_000;
export const MAX_PERMISSION_LIST_WAREHOUSES = 1_000;
export type PermissionListCaps = { clients: number; catalogRows: number; warehouses?: number };
const DEFAULT_CAPS: PermissionListCaps = { clients: MAX_PERMISSION_LIST_CLIENTS, catalogRows: MAX_PERMISSION_LIST_CATALOG_ROWS };

/**
 * One `warehouse:read:<slug>` item per active Warehouse (ADR 0008), with a hard `take` and a fixed order. The query is
 * the rbac feature's own: it does not import the warehouse service (A02). A scoped key takes the level and the
 * prerequisites of `warehouse:read`; its last segment is a slug, so the default level rule does not apply.
 */
async function listWarehouseItems(cap: number): Promise<ResponsePermissionItemDTO[]> {
    const warehouses = await prisma.warehouse.findMany({
        // The system Warehouse "Dalam Perjalanan" never has a read key (ADR 0009, decision 4).
        where: { deleted_at: null, stock_role: { not: "IN_TRANSIT" } },
        select: { slug: true, name: true },
        orderBy: [{ name: "asc" }, { slug: "asc" }],
        take: cap + 1,
    });
    if (warehouses.length > cap) logger.warn("Permission list cut at the warehouse cap", { cap });
    const level = permissionLevel(WAREHOUSE_READ_BASE);
    const dependsOn = permissionPrerequisites(WAREHOUSE_READ_BASE);
    return warehouses
        .slice(0, cap)
        // A slug outside the key alphabet cannot be saved on a Role, so the editor must not offer it.
        .filter((warehouse) => parseWarehouseReadKey(`warehouse:read:${warehouse.slug}`) !== null)
        .map((warehouse) => ({
            key: buildWarehouseReadKey(warehouse.slug),
            description: `Lihat gudang ${warehouse.name}`,
            module: "warehouse",
            level,
            depends_on: [...dependsOn],
        }));
}

/**
 * Every key that the Hak Akses editor can offer (docs/modules/sso/api.md → "RBAC permission list"): the static keys, then
 * one `warehouse:read:<slug>` item per active Warehouse, then for each client with an access key, the access key and its
 * catalog keys, retired ones included (BR22, AC25, AC49).
 * Two queries for all clients (D09), each with a hard `take` and a fixed order. A cap that is reached cuts the tail in
 * that order and writes one warn line without any key. A data key replaces a static item with the same string.
 * `caps` is a test seam; the route uses the defaults.
 */
export async function listPermissionItems(caps: PermissionListCaps = DEFAULT_CAPS): Promise<ResponsePermissionItemDTO[]> {
    // One row over the cap tells that the cap cut the list.
    const clientRows = await prisma.integrationClient.findMany({
        where: { sso_access_permission: { not: null } },
        orderBy: { code: "asc" },
        take: caps.clients + 1,
        select: { id: true, code: true, name: true, sso_access_permission: true },
    });
    if (clientRows.length > caps.clients) logger.warn("Permission list cut at the client cap", { cap: caps.clients });
    const clients = clientRows.slice(0, caps.clients);

    const catalogRows = await prisma.integrationSsoPermission.findMany({
        where: { client_id: { in: clients.map((client) => client.id) } },
        orderBy: [{ client: { code: "asc" } }, { key: "asc" }],
        take: caps.catalogRows + 1,
        select: { client_id: true, key: true, description: true, group_label: true, level: true, depends_on: true, retired_at: true },
    });
    if (catalogRows.length > caps.catalogRows) logger.warn("Permission list cut at the catalog row cap", { cap: caps.catalogRows });
    const rowsByClient = new Map<string, typeof catalogRows>();
    for (const row of catalogRows.slice(0, caps.catalogRows)) {
        const bucket = rowsByClient.get(row.client_id);
        if (bucket) bucket.push(row);
        else rowsByClient.set(row.client_id, [row]);
    }

    const appItems = clients.flatMap((client): ResponsePermissionItemDTO[] => {
        const app = { code: client.code, name: client.name };
        const access: ResponsePermissionItemDTO = {
            key: client.sso_access_permission as string, description: `Akses aplikasi ${client.name}`, module: client.code, group: "Akses",
            level: "view", depends_on: [], app, retired: false,
        };
        const catalog = (rowsByClient.get(client.id) ?? []).map((row): ResponsePermissionItemDTO => ({
            key: row.key, description: row.description, module: client.code, group: row.group_label,
            level: row.level as ResponsePermissionItemDTO["level"], depends_on: row.depends_on, app, retired: row.retired_at !== null,
        }));
        return [access, ...catalog];
    });

    const dataKeys = new Set(appItems.map((item) => item.key));
    const staticItems = getAllPermissions()
        .filter((item) => !dataKeys.has(item.key))
        .map((item): ResponsePermissionItemDTO => ({ ...item, level: permissionLevel(item.key), depends_on: [...permissionPrerequisites(item.key)] }));
    const warehouseItems = await listWarehouseItems(caps.warehouses ?? MAX_PERMISSION_LIST_WAREHOUSES);
    return [...staticItems, ...warehouseItems, ...appItems];
}
