import type { Prisma, PrismaClient } from "@prisma/client";

// Generic RBAC base (#109, spec §5). It holds no deployment data: no organisation
// structure and no company names. Structure is built in the UI after deploy.
type SeedClient = PrismaClient | Prisma.TransactionClient;

export const RBAC_SYSTEM_DIVISION = { name: "System", slug: "system" } as const;

export const RBAC_SYSTEM_POSITIONS = [
    { name: "Super Admin", slug: "superadmin" },
    { name: "Developer", slug: "developer" },
] as const;

export const RBAC_LEVEL_POSITIONS = [
    { name: "C-Level", slug: "c-level", is_cross_division: true },
    { name: "Manager", slug: "manager", is_cross_division: false },
    { name: "Kepala Unit", slug: "kepala-unit", is_cross_division: false },
    { name: "Staff", slug: "staff", is_cross_division: false },
] as const;

export type RbacSeedResult = { divisions: number; positions: number; roles: number };

async function findPosition(client: SeedClient, item: { name: string; slug: string }): Promise<{ id: string } | null> {
    return client.position.findFirst({
        where: { OR: [{ slug: item.slug }, { name: { equals: item.name, mode: "insensitive" } }] },
        select: { id: true },
    });
}

/**
 * Create-only and idempotent. A row is skipped when its slug or its name
 * (case-insensitive) exists; a Role is skipped when its slug or its
 * Division × Position pair exists. It never updates a row and never touches an Account.
 */
export async function seedRbac(client: SeedClient): Promise<RbacSeedResult> {
    const result: RbacSeedResult = { divisions: 0, positions: 0, roles: 0 };

    let division = await client.division.findFirst({
        where: {
            OR: [
                { slug: RBAC_SYSTEM_DIVISION.slug },
                { parent_id: null, name: { equals: RBAC_SYSTEM_DIVISION.name, mode: "insensitive" } },
            ],
        },
        select: { id: true },
    });
    if (!division) {
        division = await client.division.create({
            data: { name: RBAC_SYSTEM_DIVISION.name, slug: RBAC_SYSTEM_DIVISION.slug },
            select: { id: true },
        });
        result.divisions += 1;
    }

    for (const item of RBAC_SYSTEM_POSITIONS) {
        let position = await findPosition(client, item);
        if (!position) {
            position = await client.position.create({
                data: { name: item.name, slug: item.slug, is_system: true, rank: null },
                select: { id: true },
            });
            result.positions += 1;
        }
        const role = await client.role.findFirst({
            where: { OR: [{ slug: item.slug }, { division_id: division.id, position_id: position.id }] },
            select: { id: true },
        });
        if (!role) {
            await client.role.create({
                data: { slug: item.slug, division_id: division.id, position_id: position.id, permissions: [] },
            });
            result.roles += 1;
        }
    }

    for (const item of RBAC_LEVEL_POSITIONS) {
        if (await findPosition(client, item)) continue;
        const max = await client.position.aggregate({ _max: { rank: true }, where: { is_system: false } });
        await client.position.create({
            data: {
                name: item.name,
                slug: item.slug,
                is_cross_division: item.is_cross_division,
                rank: (max._max.rank ?? 0) + 1,
            },
        });
        result.positions += 1;
    }

    return result;
}
