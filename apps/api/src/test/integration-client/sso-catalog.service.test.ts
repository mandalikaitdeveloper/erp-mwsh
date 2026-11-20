import { afterAll, afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import prisma from "../../config/prisma.js";
import * as ssoQueue from "../../queues/sso-session.queue.js";
import * as service from "../../modules/application/integration-client/sso-catalog/sso-catalog.service.js";
import {
    cleanupCatalogFixtures, catalogKeys, createCatalogClient, createRoleHolding, item, manifestOf, seedCatalog,
    type CatalogClientFixture,
} from "./sso-catalog.fixture.js";

let client: CatalogClientFixture;
const apply = (manifest: ReturnType<typeof manifestOf>, version: number, code = client.code) =>
    service.applySsoCatalog(code, { manifest, catalog_version: version });

beforeEach(async () => {
    await cleanupCatalogFixtures();
    client = await createCatalogClient("svc");
});
afterEach(() => { /* spies are restored per test */ });
afterAll(cleanupCatalogFixtures);

describe("applySsoCatalog — a new catalog (AC38)", () => {
    test("adds 2 keys, stores the wire group as group_label, and raises the version to 1", async () => {
        const manifest = manifestOf(client.code, [
            item(client.code, "order:read", { description: "Lihat order", group: "Order" }),
            item(client.code, "order:refund", { level: "full", group: "Order", depends_on: [`${client.code}:order:read`] }),
        ]);

        const preview = await service.previewSsoCatalog(client.code, manifest);
        const result = await apply(manifest, preview.catalog_version);

        expect(preview).toMatchObject({ catalog_version: 0, unchanged: false });
        expect(preview.added.map((added) => added.key)).toEqual([`${client.code}:order:read`, `${client.code}:order:refund`]);
        expect(result).toEqual({ catalog_version: 1, unchanged: false, added: 2, retired: 0, removed: 0, revived: 0, changed: 0 });
        const catalog = await service.getSsoCatalog(client.code);
        expect(catalog.catalog_version).toBe(1);
        expect(catalog.catalog_updated_at).not.toBeNull();
        expect(catalog.permissions.find((permission) => permission.key.endsWith("order:refund"))).toMatchObject({
            group: "Order", level: "full", depends_on: [`${client.code}:order:read`], retired_at: null,
        });
    });

    test("a preview writes nothing", async () => {
        await service.previewSsoCatalog(client.code, manifestOf(client.code, [item(client.code, "a")]));

        expect(await catalogKeys(client.code)).toEqual([]);
        expect((await service.getSsoCatalog(client.code)).catalog_version).toBe(0);
    });

    test("404 for an unknown client and for a client without an access key (A-1)", async () => {
        const bare = await createCatalogClient("bare", { sso_access_permission: null });

        await expect(service.getSsoCatalog("it_cat_nobody")).rejects.toMatchObject({ statusCode: 404 });
        await expect(service.previewSsoCatalog(bare.code, manifestOf(bare.code, []))).rejects.toMatchObject({ statusCode: 404 });
        await expect(apply(manifestOf(bare.code, []), 0, bare.code)).rejects.toMatchObject({ statusCode: 404 });
    });
});

describe("applySsoCatalog — refused files leave the catalog unchanged (AC39, AC40, AC42)", () => {
    const expectRefused = async (permissions: ReturnType<typeof item>[], app = client.code) => {
        const manifest = { ...manifestOf(client.code, permissions), app };
        const error = await apply(manifest, 0).then(() => null, (thrown: unknown) => thrown) as { statusCode: number; details: Array<{ key: string | null }> } | null;
        expect(error).toMatchObject({ statusCode: 422, code: "VALIDATION_ERROR" });
        expect(await catalogKeys(client.code)).toEqual([]);
        expect((await service.getSsoCatalog(client.code)).catalog_version).toBe(0);
        return error?.details ?? [];
    };

    test("AC39: a key outside the prefix names the key in the details; the good key is not written", async () => {
        const details = await expectRefused([item(client.code, "ok"), { ...item(client.code, "x"), key: "purchase:order:read" }]);

        expect(details.map((detail) => detail.key)).toContain("purchase:order:read");
    });

    test("AC40: the access key, a duplicate, an unknown dependency, and a cycle are each refused", async () => {
        await expectRefused([{ ...item(client.code, "x"), key: client.accessKey }]);
        await expectRefused([item(client.code, "dup"), item(client.code, "dup")]);
        await expectRefused([item(client.code, "a", { depends_on: [`${client.code}:ghost`] })]);
        await expectRefused([
            item(client.code, "a", { depends_on: [`${client.code}:b`] }),
            item(client.code, "b", { depends_on: [`${client.code}:a`] }),
        ]);
        await expectRefused([item(client.code, "a")], "another_app");
    });

    test("AC42: 200 keys apply, 201 keys are refused (BR25)", async () => {
        const keys = (count: number) => Array.from({ length: count }, (_, index) => item(client.code, `k${index}`));

        await expectRefused(keys(201));
        const result = await apply(manifestOf(client.code, keys(200)), 0);

        expect(result.added).toBe(200);
    });
});

describe("applySsoCatalog — keys that a Jabatan holds (BR26)", () => {
    const keyA = () => `${client.code}:a`;
    const keyB = () => `${client.code}:b`;

    test("AC43: a held key is retired, an unheld key is deleted, and no logout job is queued", async () => {
        await seedCatalog(client.id, [{ key: keyA() }, { key: keyB() }]);
        const roleId = await createRoleHolding("held", [keyA()]);
        const enqueue = spyOn(ssoQueue, "enqueueEndSsoSessions");

        const result = await apply(manifestOf(client.code, []), 0);

        expect(result).toMatchObject({ added: 0, retired: 1, removed: 1, unchanged: false, catalog_version: 1 });
        const rows = await prisma.integrationSsoPermission.findMany({ where: { client_id: client.id } });
        expect(rows.map((row) => [row.key, row.retired_at !== null])).toEqual([[keyA(), true]]);
        expect((await prisma.role.findUniqueOrThrow({ where: { id: roleId } })).permissions).toEqual([keyA()]);
        expect(enqueue).not.toHaveBeenCalled();
        enqueue.mockRestore();
    });

    test("AC44: a listed retired key is revived and takes the new values", async () => {
        await seedCatalog(client.id, [{ key: keyA(), retired: true, description: "Lama" }]);
        await createRoleHolding("held", [keyA()]);

        const result = await apply(manifestOf(client.code, [item(client.code, "a", { description: "Baru", level: "manage" })]), 0);

        expect(result).toMatchObject({ revived: 1, added: 0, changed: 0 });
        const row = await prisma.integrationSsoPermission.findFirstOrThrow({ where: { key: keyA() } });
        expect(row).toMatchObject({ retired_at: null, description: "Baru", level: "manage" });
    });

    test("a changed value is listed with the old and the new values", async () => {
        await seedCatalog(client.id, [{ key: keyA(), description: "Lama", level: "view" }]);
        const manifest = manifestOf(client.code, [item(client.code, "a", { description: "Baru", level: "manage" })]);

        const preview = await service.previewSsoCatalog(client.code, manifest);
        const result = await apply(manifest, 0);

        expect(preview.changed).toEqual([{
            key: keyA(),
            old: { description: "Lama", group: "Umum", level: "view", depends_on: [] },
            new: { description: "Baru", group: "Umum", level: "manage", depends_on: [] },
        }]);
        expect(result).toMatchObject({ changed: 1, added: 0 });
    });

    test("AC47: an equal file is unchanged: no write, the version stays", async () => {
        const manifest = manifestOf(client.code, [item(client.code, "a"), item(client.code, "b", { depends_on: [keyA()] })]);
        await apply(manifest, 0);
        const before = await service.getSsoCatalog(client.code);

        const preview = await service.previewSsoCatalog(client.code, manifest);
        const result = await apply(manifest, 1);

        expect(preview.unchanged).toBe(true);
        expect(result).toEqual({ catalog_version: 1, unchanged: true, added: 0, retired: 0, removed: 0, revived: 0, changed: 0 });
        expect(await service.getSsoCatalog(client.code)).toEqual(before);
    });

    test("AC55: an unheld key is removed, a held key is retired, and a later apply purges it when no Jabatan holds it", async () => {
        await seedCatalog(client.id, [{ key: keyA() }, { key: keyB() }]);
        const roleId = await createRoleHolding("held", [keyB()]);
        const empty = manifestOf(client.code, []);

        const first = await apply(empty, 0);
        await prisma.role.update({ where: { id: roleId }, data: { permissions: [] } });
        const second = await apply(empty, 1);

        expect(first).toMatchObject({ removed: 1, retired: 1 });
        expect(second).toMatchObject({ removed: 1, retired: 0, catalog_version: 2 });
        expect(await catalogKeys(client.code)).toEqual([]);
    });

    test("a stale catalog_version answers 409 and writes nothing (AC48)", async () => {
        await apply(manifestOf(client.code, [item(client.code, "a")]), 0);

        await expect(apply(manifestOf(client.code, [item(client.code, "z")]), 0)).rejects.toMatchObject({ statusCode: 409, code: "CONFLICT" });
        expect(await catalogKeys(client.code)).toEqual([keyA()]);
    });
});
