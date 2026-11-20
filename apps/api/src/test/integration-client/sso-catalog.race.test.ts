import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../config/prisma.js";
import { RBAC_GRANT, takeLock } from "../../lib/rbac/locks.js";
import * as service from "../../modules/application/integration-client/sso-catalog/sso-catalog.service.js";
import {
    cleanupCatalogFixtures, catalogKeys, createCatalogClient, createRoleHolding, item, manifestOf, seedCatalog,
    type CatalogClientFixture,
} from "./sso-catalog.fixture.js";

let client: CatalogClientFixture;
const WAIT_MS = 300;

beforeEach(async () => {
    await cleanupCatalogFixtures();
    client = await createCatalogClient("race");
});
afterAll(cleanupCatalogFixtures);

describe("sso-catalog — parallel applies (AC48, D14)", () => {
    test("two applies at one version: one wins, the other answers 409, and the catalog is one file, not a mix", async () => {
        const fileOne = manifestOf(client.code, [item(client.code, "one"), item(client.code, "shared")]);
        const fileTwo = manifestOf(client.code, [item(client.code, "two"), item(client.code, "shared")]);

        const results = await Promise.allSettled([
            service.applySsoCatalog(client.code, { manifest: fileOne, catalog_version: 0 }),
            service.applySsoCatalog(client.code, { manifest: fileTwo, catalog_version: 0 }),
        ]);

        expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
        const rejected = results.find((result): result is PromiseRejectedResult => result.status === "rejected");
        expect(rejected?.reason).toMatchObject({ statusCode: 409 });
        const keys = await catalogKeys(client.code);
        expect([[`${client.code}:one`, `${client.code}:shared`], [`${client.code}:shared`, `${client.code}:two`]]).toContainEqual(keys);
        expect((await service.getSsoCatalog(client.code)).catalog_version).toBe(1);
    });
});

describe("sso-catalog — apply against a Jabatan save (AC54, BR28)", () => {
    test("a Jabatan save that holds the lock and adds a key first: the apply waits, then retires the key and never removes it", async () => {
        const key = `${client.code}:a`;
        await seedCatalog(client.id, [{ key }]);
        const roleId = await createRoleHolding("late", []);
        let settled = false;
        let started: Promise<unknown> | undefined;
        let pendingWhileHeld = false;

        // The test transaction plays the Jabatan save: it holds RBAC_GRANT and commits the key.
        await prisma.$transaction(async (tx) => {
            await takeLock(tx, RBAC_GRANT);
            started = service.applySsoCatalog(client.code, { manifest: manifestOf(client.code, []), catalog_version: 0 }).finally(() => { settled = true; });
            started.catch(() => undefined);
            await Bun.sleep(WAIT_MS);
            pendingWhileHeld = !settled;
            await tx.role.update({ where: { id: roleId }, data: { permissions: [key] } });
        });
        const result = await started as Awaited<ReturnType<typeof service.applySsoCatalog>>;

        expect(pendingWhileHeld).toBe(true);
        expect(result).toMatchObject({ retired: 1, removed: 0 });
        const row = await prisma.integrationSsoPermission.findFirstOrThrow({ where: { key } });
        expect(row.retired_at).not.toBeNull();
        expect((await prisma.role.findUniqueOrThrow({ where: { id: roleId } })).permissions).toEqual([key]);
    });
});
