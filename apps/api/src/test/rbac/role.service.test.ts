import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../config/prisma.js";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "../../lib/errors.js";
import {
    createRole,
    deleteRole,
    getRole,
    listRoles,
    updateRolePermissions,
} from "../../modules/application/rbac/role/role.service.js";
import { cleanupRbacFixtures, createAccountFixture, createRoleFixture, type RoleFixture } from "../fixtures/rbac.js";
import { ssoAccessKeyOf } from "@erp/shared/rbac/satellite";
import { TEST_SUPERADMIN_ID } from "../setup.js";
import { softDelete as softDeleteWarehouse } from "../../modules/application/warehouse/warehouse.service.js";
import { restoreForecastSetting, snapshotForecastSetting, type ForecastSettingSnapshot } from "../forecast/rm/forecast-setting.snapshot.js";
import { hold, lockWaiters, waitUntil } from "../inventory/issuance/rm/rm-issuance.fixture.js";

const PREFIX = `rsvc-${Date.now()}`;
const MISSING = "11111111-1111-4111-8111-111111111111";

let actorRole: RoleFixture;
let actorId: string;
let divisionId: string;
let divisionSlug: string;
let positionId: string;
let positionSlug: string;

beforeAll(async () => {
    actorRole = await createRoleFixture(PREFIX, "actor", { permissions: ["system:role:manage", "supplier:read"] });
    actorId = await createAccountFixture(PREFIX, "actor", actorRole.roleId);
    const division = await prisma.division.create({ data: { name: `${PREFIX} Gudang`, slug: `${PREFIX}-gudang` } });
    const position = await prisma.position.create({ data: { name: `${PREFIX} Kepala`, slug: `${PREFIX}-kepala`, rank: 20_000 } });
    divisionId = division.id;
    divisionSlug = division.slug;
    positionId = position.id;
    positionSlug = position.slug;
});

afterAll(() => cleanupRbacFixtures(PREFIX));

describe("createRole", () => {
    test("creates a Role with slug <division>-<position>, a display name and no keys", async () => {
        const role = await createRole({ division_id: divisionId, position_id: positionId });
        expect(role).toMatchObject({
            slug: `${divisionSlug}-${positionSlug}`,
            name: `${PREFIX} Gudang · ${PREFIX} Kepala`,
            permissions: [],
            account_count: 0,
            division: { id: divisionId },
            position: { id: positionId, is_system: false },
        });
    });

    test("409 for a duplicate Division × Position pair", async () => {
        await expect(createRole({ division_id: divisionId, position_id: positionId })).rejects.toThrow(ConflictError);
    });

    test("a create that waits behind a Division delete gets 404, not an FK error", async () => {
        const { DIVISION_TREE, takeLock } = await import("../../lib/rbac/locks.js");
        const doomed = await prisma.division.create({ data: { name: `${PREFIX} Doomed`, slug: `${PREFIX}-doomed` } });
        let pending: Promise<unknown> | undefined;
        await prisma.$transaction(async (tx) => {
            await takeLock(tx, DIVISION_TREE);
            await tx.division.delete({ where: { id: doomed.id } });
            pending = createRole({ division_id: doomed.id, position_id: positionId }).catch((err: unknown) => err);
            await Bun.sleep(300);
        });
        if (!pending) throw new Error("create not started");
        expect(await pending).toBeInstanceOf(NotFoundError);
        expect(await prisma.role.count({ where: { division_id: doomed.id } })).toBe(0);
    });

    test("the next Role with a taken slug gets -2", async () => {
        const division = await prisma.division.create({ data: { name: `${PREFIX} Slug Div`, slug: `${PREFIX}-slug` } });
        const position = await prisma.position.create({ data: { name: `${PREFIX} Slug Pos`, slug: `${PREFIX}-slugpos`, rank: 20_001 } });
        await prisma.role.create({
            data: { slug: `${division.slug}-${position.slug}`, division_id: divisionId, position_id: position.id, permissions: [] },
        });
        const role = await createRole({ division_id: division.id, position_id: position.id });
        expect(role.slug).toBe(`${division.slug}-${position.slug}-2`);
    });

    test("404 for a hidden or missing Division and a missing Position; 403 for a system Position", async () => {
        const hidden = await prisma.division.create({ data: { name: `${PREFIX} Hidden`, slug: `${PREFIX}-hidden`, deleted_at: new Date() } });
        await expect(createRole({ division_id: hidden.id, position_id: positionId })).rejects.toThrow(NotFoundError);
        await expect(createRole({ division_id: MISSING, position_id: positionId })).rejects.toThrow(NotFoundError);
        await expect(createRole({ division_id: divisionId, position_id: MISSING })).rejects.toThrow(NotFoundError);
        const system = await prisma.position.findUniqueOrThrow({ where: { slug: "superadmin" } });
        await expect(createRole({ division_id: divisionId, position_id: system.id })).rejects.toThrow(ForbiddenError);
    });
});

describe("listRoles and getRole", () => {
    test("filters by Division and counts Accounts without exposing them", async () => {
        const role = await createRoleFixture(PREFIX, "listed", { permissions: ["supplier:read"] });
        await createAccountFixture(PREFIX, "listed", role.roleId);
        const result = await listRoles({ division_id: role.divisionId, page: 1, take: 20 });
        expect(result.items.map((r) => r.id)).toEqual([role.roleId]);
        const detail = await getRole(role.roleId);
        expect(detail.account_count).toBe(1);
        expect(JSON.stringify(detail)).not.toContain("@test.local");
        await expect(getRole(MISSING)).rejects.toThrow(NotFoundError);
    });

    test("search matches the Position name", async () => {
        const result = await listRoles({ search: `${PREFIX} Kepala`, page: 1, take: 20 });
        expect(result.items.some((r) => r.position.id === positionId)).toBe(true);
    });
});

describe("updateRolePermissions", () => {
    test("422 for an unknown key and for a system Role", async () => {
        const role = await createRoleFixture(PREFIX, "perm-invalid");
        await expect(updateRolePermissions(role.roleId, ["nope:nope:nope"], TEST_SUPERADMIN_ID)).rejects.toThrow(ValidationError);
        const system = await prisma.role.findUniqueOrThrow({ where: { slug: "superadmin" } });
        await expect(updateRolePermissions(system.id, ["supplier:read"], TEST_SUPERADMIN_ID)).rejects.toThrow(ValidationError);
    });

    test("422 for the developer Role also when its Position is not system", async () => {
        const developer = await prisma.role.findUniqueOrThrow({ where: { slug: "developer" } });
        const plain = await createRoleFixture(PREFIX, "perm-dev");
        await prisma.role.update({ where: { id: developer.id }, data: { position_id: plain.positionId } });
        try {
            await expect(updateRolePermissions(developer.id, ["supplier:read"], TEST_SUPERADMIN_ID)).rejects.toThrow(ValidationError);
            expect((await prisma.role.findUniqueOrThrow({ where: { id: developer.id } })).permissions).toEqual(developer.permissions);
        } finally {
            await prisma.role.update({
                where: { id: developer.id },
                data: { position_id: developer.position_id, permissions: developer.permissions },
            });
        }
    });

    test("a non-system actor may add held keys and remove any key, but not add a key it lacks", async () => {
        const role = await createRoleFixture(PREFIX, "perm-deleg", { permissions: ["inventory:fg:read"] });
        expect((await updateRolePermissions(role.roleId, ["inventory:fg:read", "supplier:read"], actorId)).permissions).toEqual([
            "inventory:fg:read",
            "supplier:read",
        ]);
        expect((await updateRolePermissions(role.roleId, ["supplier:read"], actorId)).permissions).toEqual(["supplier:read"]);
        await expect(updateRolePermissions(role.roleId, ["supplier:read", "inventory:fg:read"], actorId)).rejects.toThrow(
            /inventory:fg:read/,
        );
        expect((await prisma.role.findUniqueOrThrow({ where: { id: role.roleId } })).permissions).toEqual(["supplier:read"]);
    });

    test("a system actor may add any key; duplicates are dropped", async () => {
        const role = await createRoleFixture(PREFIX, "perm-sys");
        const updated = await updateRolePermissions(role.roleId, ["user:create", "user:create"], TEST_SUPERADMIN_ID);
        expect(updated.permissions).toEqual(["user:create"]);
    });

    test("404 for a missing Role", async () => {
        await expect(updateRolePermissions(MISSING, [], TEST_SUPERADMIN_ID)).rejects.toThrow(NotFoundError);
    });
});

// BR6a (plan T11): a save that changes a satellite key or an access key stamps `roles.sso_revoked_at` in the same
// transaction, after RBAC_GRANT. The reconciler ends the open sessions of that Jabatan at or before the time (T12).
// A save of another key leaves the column null.
describe("updateRolePermissions and roles.sso_revoked_at (BR6a)", () => {
    const CLIENT_CODE = `rsvcsat${Date.now().toString().slice(-6)}`;
    const ACCESS_KEY = ssoAccessKeyOf(CLIENT_CODE);
    const SATELLITE_KEY = `${CLIENT_CODE}:order:read`;
    let clientId = "";

    const ssoRevokedAt = async (roleId: string): Promise<Date | null> =>
        (await prisma.role.findUniqueOrThrow({ where: { id: roleId }, select: { sso_revoked_at: true } })).sso_revoked_at;

    beforeAll(async () => {
        const client = await prisma.integrationClient.create({
            data: {
                code: CLIENT_CODE, name: "Satelit uji", scopes: [], created_by: "test@test.local",
                sso_enabled: true, sso_access_permission: ACCESS_KEY, sso_redirect_uris: ["https://rsvcsat.example.test/callback"],
            },
            select: { id: true },
        });
        clientId = client.id;
        await prisma.integrationSsoPermission.create({
            data: { client_id: clientId, key: SATELLITE_KEY, description: "Izin uji", group_label: "Umum", level: "view" },
        });
    });
    afterAll(async () => {
        await prisma.integrationSsoPermission.deleteMany({ where: { client_id: clientId } });
        await prisma.integrationClient.deleteMany({ where: { id: clientId } });
    });

    test("adding and removing the access key stamps the time in the save transaction", async () => {
        const role = await createRoleFixture(PREFIX, "sso-access", { permissions: [] });
        expect(await ssoRevokedAt(role.roleId)).toBeNull();

        await updateRolePermissions(role.roleId, [ACCESS_KEY], TEST_SUPERADMIN_ID);
        const added = await ssoRevokedAt(role.roleId);
        expect(added).not.toBeNull();

        await updateRolePermissions(role.roleId, [], TEST_SUPERADMIN_ID);
        const removed = await ssoRevokedAt(role.roleId);
        expect(removed).not.toBeNull();
        expect(removed!.getTime()).toBeGreaterThanOrEqual(added!.getTime());
    });

    test("adding a satellite key of an app stamps the time", async () => {
        const role = await createRoleFixture(PREFIX, "sso-prefix", { permissions: [ACCESS_KEY] });

        await updateRolePermissions(role.roleId, [ACCESS_KEY, SATELLITE_KEY], TEST_SUPERADMIN_ID);

        expect(await ssoRevokedAt(role.roleId)).not.toBeNull();
    });

    test("a change of another key leaves the time null", async () => {
        const role = await createRoleFixture(PREFIX, "sso-none", { permissions: [] });

        await updateRolePermissions(role.roleId, ["supplier:read"], TEST_SUPERADMIN_ID);

        expect(await ssoRevokedAt(role.roleId)).toBeNull();
    });
});


// Warehouse access scope, plan N2 and T07: the Role save and the Warehouse soft delete share the Warehouse row.
// The save takes RBAC_GRANT, the Role row, then FOR SHARE on each Warehouse row; the delete takes FOR UPDATE on the
// Warehouse row and reads `roles` after it. Neither path takes the other's lock, so they cannot deadlock.
describe("updateRolePermissions and the Warehouse soft delete (BR10, BR11)", () => {
    const SLUG = `${PREFIX}-whrace`;
    const KEY = `warehouse:read:${SLUG}`;
    const ALL = { all: true } as const;

    const settled = (promise: Promise<unknown>) => {
        const state = { done: false };
        const tracked = promise.then(
            (value) => { state.done = true; return { ok: true as const, value }; },
            (error: unknown) => { state.done = true; return { ok: false as const, error }; },
        );
        return { state, tracked };
    };

    beforeEach(async () => {
        await prisma.warehouse.deleteMany({ where: { slug: { startsWith: `${PREFIX}-whrace` } } });
        await prisma.warehouse.create({ data: { slug: SLUG, name: `${PREFIX} Race`, type: ["FINISH_GOODS"], updated_by: "t@test.local" } });
    });
    afterEach(async () => {
        await prisma.warehouse.deleteMany({ where: { slug: { startsWith: `${PREFIX}-whrace` } } });
    });

    test("a save waits behind a delete that holds the Warehouse row, then answers 422 once the Warehouse is trashed", async () => {
        const role = await createRoleFixture(PREFIX, "race-save-waits");
        const warehouse = await prisma.warehouse.findUniqueOrThrow({ where: { slug: SLUG } });
        let save: ReturnType<typeof settled> | undefined;
        await prisma.$transaction(async (tx) => {
            await tx.$queryRaw`SELECT id FROM warehouses WHERE id = ${warehouse.id} FOR UPDATE`;
            save = settled(updateRolePermissions(role.roleId, [KEY], TEST_SUPERADMIN_ID));
            await Bun.sleep(300);
            expect(save.state.done).toBe(false);
            await tx.warehouse.update({ where: { id: warehouse.id }, data: { deleted_at: new Date() } });
        });
        const result = await save!.tracked;
        expect(result.ok).toBe(false);
        expect(!result.ok && result.error).toBeInstanceOf(ValidationError);
        expect((await prisma.role.findUniqueOrThrow({ where: { id: role.roleId } })).permissions).toEqual([]);
    });

    test("a delete waits behind a save that holds the Warehouse row, then answers 409 because the Role holds the key", async () => {
        const role = await createRoleFixture(PREFIX, "race-delete-waits");
        const warehouse = await prisma.warehouse.findUniqueOrThrow({ where: { slug: SLUG } });
        let removal: ReturnType<typeof settled> | undefined;
        await prisma.$transaction(async (tx) => {
            await tx.$queryRaw`SELECT id FROM warehouses WHERE id = ${warehouse.id} FOR SHARE`;
            removal = settled(softDeleteWarehouse(SLUG, "t@test.local", ALL));
            await Bun.sleep(300);
            expect(removal.state.done).toBe(false);
            await tx.role.update({ where: { id: role.roleId }, data: { permissions: [KEY] } });
        });
        const result = await removal!.tracked;
        expect(result.ok).toBe(false);
        expect(!result.ok && result.error).toBeInstanceOf(ConflictError);
        expect((await prisma.warehouse.findUniqueOrThrow({ where: { slug: SLUG } })).deleted_at).toBeNull();
    });

    test("parallel save and delete never leave a trashed Warehouse with a key in a Role", async () => {
        for (let round = 0; round < 6; round += 1) {
            const role = await createRoleFixture(PREFIX, `race-both-${round}`);
            await prisma.warehouse.update({ where: { slug: SLUG }, data: { deleted_at: null } });
            await Promise.allSettled([
                updateRolePermissions(role.roleId, [KEY], TEST_SUPERADMIN_ID),
                softDeleteWarehouse(SLUG, "t@test.local", ALL),
            ]);
            const warehouse = await prisma.warehouse.findUniqueOrThrow({ where: { slug: SLUG } });
            const holders = await prisma.role.count({ where: { permissions: { has: KEY } } });
            expect(warehouse.deleted_at !== null && holders > 0).toBe(false);
            await prisma.role.update({ where: { id: role.roleId }, data: { permissions: [] } });
        }
    });

    test("missingPermissions: warehouse:read covers every Warehouse key and nothing else (BR15)", async () => {
        const { missingPermissions } = await import("../../lib/rbac/role-assignment.js");
        expect(missingPermissions(["warehouse:read"], ["warehouse:read:a", "warehouse:read:b"])).toEqual([]);
        expect(missingPermissions(["warehouse:read"], ["warehouse:update", "warehouse:read:a"])).toEqual(["warehouse:update"]);
        expect(missingPermissions(["warehouse:read:a"], ["warehouse:read:a", "warehouse:read:b"])).toEqual(["warehouse:read:b"]);
        expect(missingPermissions(["warehouse:read"], ["warehouse:read:*", "warehouse:read:"])).toEqual(["warehouse:read:*", "warehouse:read:"]);
        expect(missingPermissions([], ["warehouse:read:a"])).toEqual(["warehouse:read:a"]);
    });

    test("a Warehouse key is checked in one query for any number of keys", async () => {
        const role = await createRoleFixture(PREFIX, "race-many");
        const slugs = [SLUG, `${SLUG}-2`, `${SLUG}-3`];
        await prisma.warehouse.createMany({ data: slugs.slice(1).map((slug) => ({ slug, name: slug, type: ["FINISH_GOODS" as const], updated_by: "t@test.local" })) });
        const saved = await updateRolePermissions(role.roleId, slugs.map((slug) => `warehouse:read:${slug}`), TEST_SUPERADMIN_ID);
        expect(saved.permissions).toHaveLength(3);
        await expect(updateRolePermissions(role.roleId, [...saved.permissions, `warehouse:read:${SLUG}-nope`], TEST_SUPERADMIN_ID)).rejects.toThrow(/-nope/);
    });
});

describe("deleteRole", () => {
    test("409 with Accounts, 403 for a system Role, 200 otherwise", async () => {
        const used = await createRoleFixture(PREFIX, "del-used");
        await createAccountFixture(PREFIX, "del-used", used.roleId);
        await expect(deleteRole(used.roleId)).rejects.toThrow(ConflictError);
        const system = await prisma.role.findUniqueOrThrow({ where: { slug: "developer" } });
        await expect(deleteRole(system.id)).rejects.toThrow(ForbiddenError);
        const free = await createRoleFixture(PREFIX, "del-free");
        await deleteRole(free.roleId);
        expect(await prisma.role.findUnique({ where: { id: free.roleId } })).toBeNull();
    });
});

// BR4 (server part) and plan N5: while FG Forecast is active, RM Issuance is off. The save keeps the stored
// `inventory:rm-issuance:*` keys and ignores submitted ones. While FG Forecast is inactive, the submitted set is saved.
describe("updateRolePermissions and RM Issuance keys (BR4)", () => {
    const RM_READ = "inventory:rm-issuance:read";
    const RM_WRITE = "inventory:rm-issuance:write";
    const RM_LOCK = "inventory:rm-issuance:lock";

    const storedKeys = async (roleId: string): Promise<string[]> =>
        (await prisma.role.findUniqueOrThrow({ where: { id: roleId }, select: { permissions: true } })).permissions.sort();

    // T06: the settings singleton outlives this file. Restore the row saved before the describe.
    let forecastSettingBefore: ForecastSettingSnapshot | undefined;
    beforeAll(async () => {
        forecastSettingBefore = await snapshotForecastSetting();
    });
    afterAll(async () => {
        if (forecastSettingBefore !== undefined) await restoreForecastSetting(forecastSettingBefore);
    });

    beforeEach(async () => {
        await prisma.forecastSetting.upsert({
            where: { id: 1 },
            create: { id: 1, fg_forecast_active: true },
            update: { fg_forecast_active: true },
        });
    });

    test("while FG Forecast is active, the save keeps stored RM Issuance keys and drops submitted ones", async () => {
        const role = await createRoleFixture(PREFIX, "rm-active", { permissions: [RM_READ, RM_LOCK] });

        const saved = await updateRolePermissions(role.roleId, ["supplier:read", RM_WRITE], TEST_SUPERADMIN_ID);

        expect([...saved.permissions].sort()).toEqual([RM_LOCK, RM_READ, "supplier:read"]);
        expect(await storedKeys(role.roleId)).toEqual([RM_LOCK, RM_READ, "supplier:read"]);
    });

    test("while FG Forecast is inactive, the save stores the submitted RM Issuance keys as sent", async () => {
        await prisma.forecastSetting.update({ where: { id: 1 }, data: { fg_forecast_active: false } });
        const role = await createRoleFixture(PREFIX, "rm-inactive", { permissions: [RM_READ, RM_LOCK] });

        await updateRolePermissions(role.roleId, ["supplier:read", RM_WRITE], TEST_SUPERADMIN_ID);

        expect(await storedKeys(role.roleId)).toEqual([RM_WRITE, "supplier:read"]);
    });

    test("a missing settings row counts as active: the stored RM Issuance keys stay", async () => {
        const role = await createRoleFixture(PREFIX, "rm-norow", { permissions: [RM_READ] });
        await prisma.forecastSetting.deleteMany();
        try {
            await updateRolePermissions(role.roleId, ["supplier:read"], TEST_SUPERADMIN_ID);
            expect(await storedKeys(role.roleId)).toEqual([RM_READ, "supplier:read"]);
        } finally {
            await prisma.forecastSetting.create({ data: {} });
        }
    });

    // T07, plan N5: the save takes RBAC_GRANT, the Role row, then FOR SHARE on the settings row. A held settings
    // row (a mode change in progress) makes the save wait. After the commit, the save applies the mode it reads.
    test("a role save that waits on a mode change applies the committed mode and does not read the old one", async () => {
        await prisma.forecastSetting.update({ where: { id: 1 }, data: { fg_forecast_active: false } });
        const role = await createRoleFixture(PREFIX, "rm-race", { permissions: [RM_READ] });
        const holder = await hold((tx) => tx.forecastSetting.update({ where: { id: 1 }, data: { fg_forecast_active: true } }));
        let saveSettled = false;
        const save = updateRolePermissions(role.roleId, ["supplier:read", RM_WRITE], TEST_SUPERADMIN_ID)
            .finally(() => { saveSettled = true; });
        try {
            await waitUntil(async () => (await lockWaiters()) >= 1);
            expect(saveSettled).toBe(false);
        } finally {
            await holder.release();
        }
        await save;

        // Committed mode: active. The submitted RM Issuance key is dropped and the stored one stays.
        expect(await storedKeys(role.roleId)).toEqual([RM_READ, "supplier:read"]);
    });
});

// BR6 (server part), AC17, AB3, plan N4: the `item:rm-issuance:*` keys follow the same rule as the `inventory:rm-issuance:*`
// keys. While FG Forecast is active, the save keeps the stored keys of each prefix and drops the submitted ones.
describe("updateRolePermissions and item RM Issuance keys (BR6)", () => {
    const ITEM_READ = "item:rm-issuance:read";
    const ITEM_WRITE = "item:rm-issuance:write";
    const ITEM_LOCK = "item:rm-issuance:lock";
    const INV_READ = "inventory:rm-issuance:read";
    const INV_WRITE = "inventory:rm-issuance:write";

    const storedKeys = async (roleId: string): Promise<string[]> =>
        (await prisma.role.findUniqueOrThrow({ where: { id: roleId }, select: { permissions: true } })).permissions.sort();

    // T06: the settings singleton outlives this file. Restore the row saved before the describe.
    let forecastSettingBefore: ForecastSettingSnapshot | undefined;
    beforeAll(async () => {
        forecastSettingBefore = await snapshotForecastSetting();
    });
    afterAll(async () => {
        if (forecastSettingBefore !== undefined) await restoreForecastSetting(forecastSettingBefore);
    });

    beforeEach(async () => {
        await prisma.forecastSetting.upsert({
            where: { id: 1 },
            create: { id: 1, fg_forecast_active: true },
            update: { fg_forecast_active: true },
        });
    });

    test("AC17: while FG Forecast is active, the role keeps item:rm-issuance:write and gets no item:rm-issuance:lock", async () => {
        const role = await createRoleFixture(PREFIX, "item-ac17", { permissions: [ITEM_WRITE] });

        const saved = await updateRolePermissions(role.roleId, ["supplier:read", ITEM_LOCK], TEST_SUPERADMIN_ID);

        expect([...saved.permissions].sort()).toEqual([ITEM_WRITE, "supplier:read"]);
        expect(await storedKeys(role.roleId)).toEqual([ITEM_WRITE, "supplier:read"]);
    });

    test("AB3: while FG Forecast is active, submitted item:rm-issuance:* keys are dropped and the stored ones stay", async () => {
        const role = await createRoleFixture(PREFIX, "item-ab3", { permissions: [ITEM_READ, ITEM_LOCK] });

        await updateRolePermissions(role.roleId, ["supplier:read", ITEM_WRITE], TEST_SUPERADMIN_ID);

        expect(await storedKeys(role.roleId)).toEqual([ITEM_LOCK, ITEM_READ, "supplier:read"]);
    });

    test("while FG Forecast is active, both prefixes keep their stored keys in one save", async () => {
        const role = await createRoleFixture(PREFIX, "item-both", { permissions: [ITEM_READ, INV_READ] });

        await updateRolePermissions(role.roleId, ["supplier:read", ITEM_WRITE, INV_WRITE], TEST_SUPERADMIN_ID);

        expect(await storedKeys(role.roleId)).toEqual([INV_READ, ITEM_READ, "supplier:read"]);
    });

    test("while FG Forecast is inactive, the save replaces the item:rm-issuance:* keys with the submitted set", async () => {
        await prisma.forecastSetting.update({ where: { id: 1 }, data: { fg_forecast_active: false } });
        const role = await createRoleFixture(PREFIX, "item-inactive", { permissions: [ITEM_READ, ITEM_LOCK] });

        await updateRolePermissions(role.roleId, ["supplier:read", ITEM_WRITE], TEST_SUPERADMIN_ID);

        expect(await storedKeys(role.roleId)).toEqual([ITEM_WRITE, "supplier:read"]);
    });
});
