import prisma from "../../../../config/prisma.js";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "../../../../lib/errors.js";
import {
    isPrismaForeignKeyError,
    isPrismaNotFoundError,
    isPrismaUniqueError,
} from "../../../../lib/prisma-errors.js";
import { appPrefixOf } from "@erp/shared/rbac/satellite";
import { holdsMasterKeyWithoutWarehouseRead } from "@erp/shared/rbac/warehouse-access";
import { buildWarehouseReadKey, hasScopedKeyPrefix, isScopedKey, parseWarehouseReadKey } from "@erp/shared/rbac/scoped-keys";
import { logger } from "../../../../lib/logger.js";
import { isValidPermissionKey } from "../../../../lib/permissions.js";
import { DIVISION_TREE, POSITION_ORDER, RBAC_GRANT, takeLock } from "../../../../lib/rbac/locks.js";
import { assertPermissionsDelegable, isProtectedRole } from "../../../../lib/rbac/role-assignment.js";
import { roleDisplayName } from "../../../../lib/rbac/role-name.js";
import { nextAvailableSlug, slugLookupPrefix } from "../../../../lib/rbac/slug.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import { enqueueEndSsoSessions } from "../../../../queues/sso-session.queue.js";
import type { Prisma } from "@prisma/client";
import type { PaginatedResponse } from "../../../../types/index.js";
import type { QueryRoleDTO, RequestRoleDTO, ResponseRoleDTO } from "./role.schema.js";

const ROLE_SLUG_MAX = 200;
// C05: at most this many Redis calls at the same time when the end jobs are queued.
const ENQUEUE_CHUNK = 100;

// BR21: a satellite key is any key with the prefix `<app>:` of a client access key `sso:<app>:access`; an access key counts too.
// The prefixes come from the clients' access keys in the database: one query, and a retired catalog key still counts.
async function satelliteKeyMatcher(tx: Prisma.TransactionClient): Promise<(key: string) => boolean> {
    const clients = await tx.integrationClient.findMany({ where: { sso_access_permission: { not: null } }, select: { sso_access_permission: true } });
    const prefixes = clients.map((client) => appPrefixOf(client.sso_access_permission)).filter((prefix): prefix is string => prefix !== null);
    return (key) => appPrefixOf(key) !== null || prefixes.some((prefix) => key.startsWith(prefix));
}

// BR21, AC27, BR6a: after the commit of an edit that adds or removes such a key, end the satellite sessions of every account
// of the Jabatan. The ERP sessions stay, so no refresh token is revoked here. One account query, no query in a loop (D09).
// `revokedAt` is the Postgres time the save transaction stamped on the Role (BR6a), so both sides use one clock.
async function endSatelliteSessionsOfRole(roleId: string, revokedAt: Date): Promise<void> {
    // The edit is committed: a failed read here must not turn it into an error (BR14, like the enqueue itself).
    try {
        const accounts = await prisma.account.findMany({ where: { role_id: roleId }, select: { id: true } });
        for (let start = 0; start < accounts.length; start += ENQUEUE_CHUNK) {
            await Promise.all(accounts.slice(start, start + ENQUEUE_CHUNK).map((account) => enqueueEndSsoSessions({ kind: "account", subject: account.id, revokedAt })));
        }
    } catch (error) {
        logger.error("SSO end-session jobs of a Jabatan edit could not be queued", { error, roleId });
    }
}

// BR29, N3: inside the save transaction, after RBAC_GRANT. A static key passes by the registry. Any other key must be an
// access key of a client or a catalog key of one: active, or retired and already held by this Jabatan (BR26, AC45).
// A scoped key passed its form check before the transaction; assertWarehouseKeysActive checks its Warehouse (BR10).
// Two queries for all keys, never one per key (D09).
async function assertKeysValid(tx: Prisma.TransactionClient, keys: string[], held: ReadonlySet<string>): Promise<void> {
    const dynamic = keys.filter((key) => !isValidPermissionKey(key) && !isScopedKey(key));
    if (dynamic.length === 0) return;
    const [accessKeys, catalogRows] = await Promise.all([
        tx.integrationClient.findMany({ where: { sso_access_permission: { in: dynamic } }, select: { sso_access_permission: true } }),
        tx.integrationSsoPermission.findMany({ where: { key: { in: dynamic } }, select: { key: true, retired_at: true } }),
    ]);
    const valid = new Set<string>(accessKeys.map((client) => client.sso_access_permission as string));
    for (const row of catalogRows) if (row.retired_at === null || held.has(row.key)) valid.add(row.key);
    const invalid = dynamic.filter((key) => !valid.has(key));
    if (invalid.length > 0) throw new ValidationError(`Permission key tidak valid: ${invalid.join(", ")}`);
}

// No Account fields: RBAC_READ_KEYS holders may read Roles (spec §7).
const ROLE_SELECT = {
    id: true,
    slug: true,
    permissions: true,
    created_at: true,
    updated_at: true,
    division: { select: { id: true, name: true, slug: true } },
    position: { select: { id: true, name: true, slug: true, rank: true, is_system: true, is_cross_division: true } },
    _count: { select: { accounts: true } },
} satisfies Prisma.RoleSelect;

type RoleRow = Prisma.RoleGetPayload<{ select: typeof ROLE_SELECT }>;

function toRoleDTO(row: RoleRow): ResponseRoleDTO {
    return {
        id: row.id,
        slug: row.slug,
        name: roleDisplayName(row.division, row.position),
        division: row.division,
        position: row.position,
        permissions: row.permissions,
        account_count: row._count.accounts,
        created_at: row.created_at,
        updated_at: row.updated_at,
    };
}

export async function listRoles(query: QueryRoleDTO): Promise<PaginatedResponse<ResponseRoleDTO, QueryRoleDTO>> {
    const page = Number(query.page ?? 1);
    const { skip, take } = GetPagination(page, Number(query.take ?? 20));
    const where: Prisma.RoleWhereInput = {
        ...(query.division_id && { division_id: query.division_id }),
        ...(query.position_id && { position_id: query.position_id }),
        ...(query.search && {
            OR: [
                { slug: { contains: query.search, mode: "insensitive" } },
                { division: { name: { contains: query.search, mode: "insensitive" } } },
                { position: { name: { contains: query.search, mode: "insensitive" } } },
            ],
        }),
    };
    const [rows, total] = await Promise.all([
        prisma.role.findMany({
            where,
            select: ROLE_SELECT,
            orderBy: [{ division: { name: "asc" } }, { position: { name: "asc" } }],
            skip,
            take,
        }),
        prisma.role.count({ where }),
    ]);
    return { items: rows.map(toRoleDTO), total, page, take, query };
}

export async function getRole(id: string): Promise<ResponseRoleDTO> {
    const row = await prisma.role.findUnique({ where: { id }, select: ROLE_SELECT });
    if (!row) throw new NotFoundError("Jabatan tidak ditemukan");
    return toRoleDTO(row);
}

export async function createRole(data: RequestRoleDTO): Promise<ResponseRoleDTO> {
    try {
        return await prisma.$transaction(async (tx) => {
            // Serialize with Division delete/hide (DIVISION_TREE) and Position delete (POSITION_ORDER).
            // Lock order DIVISION_TREE → POSITION_ORDER; no other path takes them in reverse order.
            await takeLock(tx, DIVISION_TREE);
            await takeLock(tx, POSITION_ORDER);
            const division = await tx.division.findFirst({
                where: { id: data.division_id, deleted_at: null },
                select: { id: true, slug: true },
            });
            if (!division) throw new NotFoundError("Divisi tidak ditemukan");
            const position = await tx.position.findUnique({
                where: { id: data.position_id },
                select: { id: true, slug: true, is_system: true },
            });
            if (!position) throw new NotFoundError("Posisi tidak ditemukan");
            if (position.is_system) throw new ForbiddenError("Posisi system tidak dapat dipakai untuk jabatan baru");

            const existing = await tx.role.findUnique({
                where: { division_id_position_id: { division_id: division.id, position_id: position.id } },
                select: { id: true },
            });
            if (existing) throw new ConflictError("Jabatan dengan divisi dan posisi ini sudah ada");

            // Spec §3 rule 4: slug = <division slug>-<position slug>, suffix -2, -3; it never changes.
            const base = `${division.slug}-${position.slug}`;
            const taken = await tx.role.findMany({
                where: { slug: { startsWith: slugLookupPrefix(base, ROLE_SLUG_MAX) } },
                select: { slug: true },
            });
            const slug = nextAvailableSlug(base, taken.map((row) => row.slug), ROLE_SLUG_MAX);
            const row = await tx.role.create({
                data: { slug, division_id: division.id, position_id: position.id, permissions: [] },
                select: ROLE_SELECT,
            });
            return toRoleDTO(row);
        });
    } catch (err) {
        if (isPrismaUniqueError(err)) throw new ConflictError("Jabatan dengan divisi dan posisi ini sudah ada");
        if (isPrismaForeignKeyError(err)) throw new NotFoundError("Divisi atau posisi tidak ditemukan");
        throw err;
    }
}

// BR10: every `warehouse:read:<slug>` key needs an existing Warehouse outside the trash. One query for all keys (D09).
// The system Warehouse (IN_TRANSIT) counts as missing (ADR 0009, decision 4).
// FOR SHARE keeps the row from being trashed until this save commits: the soft delete takes FOR UPDATE (BR11).
async function assertWarehouseKeysActive(tx: Prisma.TransactionClient, slugs: string[]): Promise<void> {
    if (slugs.length === 0) return;
    const active = await tx.$queryRaw<Array<{ slug: string }>>`
        SELECT slug FROM warehouses WHERE slug = ANY(${slugs}::text[]) AND deleted_at IS NULL AND stock_role <> 'IN_TRANSIT' ORDER BY id FOR SHARE`;
    const found = new Set(active.map((row) => row.slug));
    const missing = slugs.filter((slug) => !found.has(slug));
    if (missing.length > 0) {
        throw new ValidationError(`Gudang tidak ditemukan atau sudah di trash: ${missing.map((slug) => buildWarehouseReadKey(slug)).join(", ")}`);
    }
}

// BR4, BR6: every RM Issuance key starts with one of these prefixes (the inventory ones and the item ones).
// While FG Forecast is active, the stored keys of each prefix stay and the submitted ones are dropped.
const RM_ISSUANCE_KEY_PREFIXES = ["inventory:rm-issuance:", "item:rm-issuance:"] as const;

function keepStoredRmIssuanceKeys(submitted: string[], stored: string[]): string[] {
    const isRmIssuanceKey = (key: string): boolean => RM_ISSUANCE_KEY_PREFIXES.some((prefix) => key.startsWith(prefix));
    return [...submitted.filter((key) => !isRmIssuanceKey(key)), ...stored.filter(isRmIssuanceKey)];
}

export async function updateRolePermissions(id: string, permissions: string[], actorId: string): Promise<ResponseRoleDTO> {
    const next = [...new Set(permissions)];
    // A scoped key (`warehouse:read:<slug>`, ADR 0008) is valid by form here; the transaction checks its Warehouse.
    // A wildcard or an empty slug fails the form check (AC21). The other keys are checked in the transaction (BR29).
    const invalid = next.filter((key) => hasScopedKeyPrefix(key) && !isScopedKey(key));
    if (invalid.length > 0) throw new ValidationError(`Permission key tidak valid: ${invalid.join(", ")}`);
    // BR17: a master key needs the scope "Semua gudang". The check reads only the request, so it runs before the transaction.
    if (holdsMasterKeyWithoutWarehouseRead(next)) throw new ValidationError("Kelola master gudang butuh cakupan Semua gudang.");
    const warehouseSlugs = next.flatMap((key) => parseWarehouseReadKey(key) ?? []);

    let saved: { dto: ResponseRoleDTO; ssoRevokedAt: Date | null };
    try {
        saved = await prisma.$transaction(async (tx) => {
            await takeLock(tx, RBAC_GRANT);
            // Compare the old and new lists on the same row version (spec §8).
            await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM roles WHERE id = ${id} FOR UPDATE`;
            const current = await tx.role.findUnique({
                where: { id },
                select: { slug: true, permissions: true, position: { select: { is_system: true } } },
            });
            if (!current) throw new NotFoundError("Jabatan tidak ditemukan");
            if (isProtectedRole(current)) {
                throw new ValidationError("Jabatan system memiliki akses penuh otomatis. Daftar hak akses tidak dipakai.");
            }
            // BR4, plan N5: FOR SHARE keeps the mode fixed for this save. Lock order: RBAC_GRANT, the Role row, the settings
            // row, then each Warehouse row. The settings save locks only its row, and the soft delete of a Warehouse takes only
            // the Warehouse row, so no path waits in reverse order.
            const settings = await tx.$queryRaw<Array<{ fg_forecast_active: boolean }>>`SELECT fg_forecast_active FROM forecast_settings WHERE id = 1 FOR SHARE`;
            // RM Issuance is off while FG Forecast is active. A missing settings row counts as active (schema default).
            const rmIssuanceOff = settings[0]?.fg_forecast_active ?? true;
            const keysToSave = rmIssuanceOff ? keepStoredRmIssuanceKeys(next, current.permissions) : next;
            await assertWarehouseKeysActive(tx, warehouseSlugs);
            const previous = new Set(current.permissions);
            await assertKeysValid(tx, keysToSave, previous);
            await assertPermissionsDelegable(tx, actorId, keysToSave.filter((key) => !previous.has(key)));
            const row = await tx.role.update({ where: { id }, data: { permissions: keysToSave }, select: ROLE_SELECT });
            const nextSet = new Set(keysToSave);
            const changedKeys = [...keysToSave.filter((key) => !previous.has(key)), ...[...previous].filter((key) => !nextSet.has(key))];
            // BR6a: the SSO revocation time of this Role, in this transaction and after RBAC_GRANT. The reconciler
            // (BR6) ends the open sessions of its accounts at or before this Postgres time. Another key edit stamps nothing.
            const endsSsoSessions = changedKeys.length > 0 && changedKeys.some(await satelliteKeyMatcher(tx));
            if (!endsSsoSessions) return { dto: toRoleDTO(row), ssoRevokedAt: null };
            const stamped = await tx.$queryRaw<Array<{ sso_revoked_at: Date }>>`
                UPDATE roles SET sso_revoked_at = GREATEST(sso_revoked_at, clock_timestamp())
                WHERE id = ${id}
                RETURNING sso_revoked_at`;
            return { dto: toRoleDTO(row), ssoRevokedAt: stamped[0]?.sso_revoked_at ?? null };
        });
    } catch (err) {
        if (isPrismaNotFoundError(err)) throw new NotFoundError("Jabatan tidak ditemukan");
        throw err;
    }
    if (saved.ssoRevokedAt) await endSatelliteSessionsOfRole(id, saved.ssoRevokedAt);
    return saved.dto;
}

export async function deleteRole(id: string): Promise<ResponseRoleDTO> {
    try {
        return await prisma.$transaction(async (tx) => {
            await takeLock(tx, RBAC_GRANT);
            const row = await tx.role.findUnique({ where: { id }, select: ROLE_SELECT });
            if (!row) throw new NotFoundError("Jabatan tidak ditemukan");
            if (isProtectedRole(row)) throw new ForbiddenError("Jabatan system tidak dapat dihapus");
            if (row._count.accounts > 0) throw new ConflictError(`Jabatan masih dipakai oleh ${row._count.accounts} akun`);
            await tx.role.delete({ where: { id } });
            return toRoleDTO(row);
        });
    } catch (err) {
        if (isPrismaNotFoundError(err)) throw new NotFoundError("Jabatan tidak ditemukan");
        if (isPrismaForeignKeyError(err)) throw new ConflictError("Jabatan masih dipakai oleh akun");
        throw err;
    }
}
