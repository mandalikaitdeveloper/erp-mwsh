import prisma from "../../../config/prisma.js";
import { TEST_SUPERADMIN_ID } from "../../setup.js";
import { cleanupRbacFixtures, createAccountFixture, createRoleFixture } from "../../fixtures/rbac.js";
import type { OpnameActor } from "../../../modules/application/warehouse/stock-opname/stock-opname.shared.js";

// Shared fixtures of the stock opname service and route tests. Every row carries the prefix of its test file.

export const month = (value: string) => new Date(`${value}-01T00:00:00.000Z`);
export const day = (value: string) => new Date(`${value}T00:00:00.000Z`);

export const PERM = {
    read: "warehouse:opname:read",
    write: "warehouse:opname:write",
    approve: "warehouse:opname:approve",
    tolerance: "warehouse:opname:tolerance",
} as const;

export type Person = { id: string; email: string; perms: string[] };

/** An ACTIVE Account whose Role holds `perms`. */
export async function createPerson(prefix: string, key: string, perms: string[]): Promise<Person> {
    const role = await createRoleFixture(prefix, key, { permissions: perms });
    const id = await createAccountFixture(prefix, key, role.roleId);
    return { id, email: `${prefix}-${key}@test.local`, perms };
}

export const actorOf = (person: Person): OpnameActor => ({ id: person.id, email: person.email, is_system: false, perms: person.perms });
export const systemActor: OpnameActor = { id: TEST_SUPERADMIN_ID, email: "superadmin@test.local", is_system: true, perms: [] };

/** Removes the opname rows of the warehouses with `slugPrefix`, items and decisions first. */
export async function cleanupOpnames(slugPrefix: string): Promise<void> {
    const where = { stock_opname: { warehouse: { slug: { startsWith: slugPrefix } } } };
    await prisma.stockOpnameDecision.deleteMany({ where });
    await prisma.stockOpnameItem.deleteMany({ where });
    await prisma.stockOpname.deleteMany({ where: { warehouse: { slug: { startsWith: slugPrefix } } } });
}

export { cleanupRbacFixtures };
