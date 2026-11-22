import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import { getAllPermissions } from "../../lib/permissions.js";
import { encryptAccess } from "../../lib/paseto.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID, flushRedis } from "../setup.js";
import {
    ResponseSsoCatalogApplySchema, ResponseSsoCatalogPreviewSchema, ResponseSsoCatalogSchema,
} from "@erp/shared/integration/client/catalog/catalog.schema";
import { cleanupCatalogFixtures, createCatalogClient, item, manifestOf, type CatalogClientFixture } from "./sso-catalog.fixture.js";

const ALL_PERMS = getAllPermissions().map((p) => p.key);
const SUPER_EMAIL = "ic-catalog-super@test.local";
const BASE = "/api/app/integration-clients";
let superToken = "";
let readToken = "";
let noneToken = "";
let client: CatalogClientFixture;
const auth = (token: string) => ({ Authorization: `Bearer ${token}`, "Content-Type": "application/json" });
const send = (method: string, path: string, token: string | null, body?: unknown) =>
    app.request(`${BASE}${path}`, {
        method,
        headers: token ? auth(token) : { "Content-Type": "application/json" },
        ...(body === undefined ? {} : { body: typeof body === "string" ? body : JSON.stringify(body) }),
    });
const dataOf = async (res: Response) => ((await res.json()) as { data: unknown }).data;
const catalogPath = (code = client.code) => `/${code}/sso/catalog`;

beforeAll(async () => {
    superToken = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: ALL_PERMS, is_system: true, email: SUPER_EMAIL });
    readToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["system:integration:read"], is_system: false, email: "ic-catalog-read@test.local" });
    noneToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: [], is_system: false, email: "ic-catalog-none@test.local" });
});
beforeEach(async () => {
    await cleanupCatalogFixtures();
    await prisma.loggingActivity.deleteMany({ where: { email: SUPER_EMAIL } });
    await flushRedis();
    client = await createCatalogClient("route");
});
afterAll(cleanupCatalogFixtures);

const goodManifest = () => manifestOf(client.code, [item(client.code, "order:read"), item(client.code, "order:refund", { level: "full", depends_on: [`${client.code}:order:read`] })]);
const applyBody = (manifest = goodManifest(), catalog_version = 0) => ({ manifest, catalog_version });
const activityRows = () => prisma.loggingActivity.findMany({ where: { email: SUPER_EMAIL, description: { contains: "Katalog izin SSO" } } });

describe("GET /:code/sso/catalog", () => {
    test("401 without a token, 403 without system:integration:read (AC41)", async () => {
        expect((await send("GET", catalogPath(), null)).status).toBe(401);
        expect((await send("GET", catalogPath(), noneToken)).status).toBe(403);
    });

    test("200 for read-only: the catalog and its version", async () => {
        await send("PUT", catalogPath(), superToken, applyBody());

        const res = await send("GET", catalogPath(), readToken);

        expect(res.status).toBe(200);
        const parsed = ResponseSsoCatalogSchema.parse(JSON.parse(JSON.stringify(await dataOf(res))));
        expect(parsed.catalog_version).toBe(1);
        expect(parsed.permissions.map((permission) => permission.key)).toEqual([`${client.code}:order:read`, `${client.code}:order:refund`]);
    });

    test("404 for an unknown client and for a client without an access key (A-1)", async () => {
        const bare = await createCatalogClient("bare", { sso_access_permission: null });

        expect((await send("GET", catalogPath("it_cat_nobody"), superToken)).status).toBe(404);
        expect((await send("GET", catalogPath(bare.code), superToken)).status).toBe(404);
    });
});

describe("POST /:code/sso/catalog/preview", () => {
    test("401 without a token, 403 for read-only and for no permission (AC41)", async () => {
        expect((await send("POST", `${catalogPath()}/preview`, null, goodManifest())).status).toBe(401);
        expect((await send("POST", `${catalogPath()}/preview`, readToken, goodManifest())).status).toBe(403);
        expect((await send("POST", `${catalogPath()}/preview`, noneToken, goodManifest())).status).toBe(403);
    });

    test("200 with the diff and the version, and writes nothing and no activity row", async () => {
        const res = await send("POST", `${catalogPath()}/preview`, superToken, goodManifest());

        expect(res.status).toBe(200);
        const parsed = ResponseSsoCatalogPreviewSchema.parse(JSON.parse(JSON.stringify(await dataOf(res))));
        expect(parsed).toMatchObject({ catalog_version: 0, unchanged: false });
        expect(parsed.added).toHaveLength(2);
        expect(await prisma.integrationSsoPermission.count({ where: { client_id: client.id } })).toBe(0);
        expect(await activityRows()).toHaveLength(0);
    });

    test("422 lists the key and the reason of a refused file (AC39); 422 for a body that is not a manifest", async () => {
        const res = await send("POST", `${catalogPath()}/preview`, superToken, manifestOf(client.code, [{ ...item(client.code, "x"), key: "purchase:order:read" }]));

        expect(res.status).toBe(422);
        expect(JSON.stringify(await res.json())).toContain("purchase:order:read");
        expect((await send("POST", `${catalogPath()}/preview`, superToken, { nope: true })).status).toBe(422);
    });

    test("413 above 512 KiB, before the body is parsed (AB16)", async () => {
        const res = await send("POST", `${catalogPath()}/preview`, superToken, JSON.stringify({ pad: "x".repeat(513 * 1024) }));

        expect(res.status).toBe(413);
    });

    test("404 for an unknown client and for a client without an access key (A-1)", async () => {
        const bare = await createCatalogClient("bare", { sso_access_permission: null });

        expect((await send("POST", `${catalogPath("it_cat_nobody")}/preview`, superToken, manifestOf("it_cat_nobody", []))).status).toBe(404);
        expect((await send("POST", `${catalogPath(bare.code)}/preview`, superToken, manifestOf(bare.code, []))).status).toBe(404);
    });
});

describe("PUT /:code/sso/catalog", () => {
    test("401 without a token, 403 for read-only and for no permission (AC41)", async () => {
        expect((await send("PUT", catalogPath(), null, applyBody())).status).toBe(401);
        expect((await send("PUT", catalogPath(), readToken, applyBody())).status).toBe(403);
        expect((await send("PUT", catalogPath(), noneToken, applyBody())).status).toBe(403);
    });

    test("200 applies the file and writes one activity row with the counts (AC47)", async () => {
        const res = await send("PUT", catalogPath(), superToken, applyBody());

        expect(res.status).toBe(200);
        expect(ResponseSsoCatalogApplySchema.parse(JSON.parse(JSON.stringify(await dataOf(res))))).toEqual({
            catalog_version: 1, unchanged: false, added: 2, retired: 0, removed: 0, revived: 0, changed: 0,
        });
        const rows = await activityRows();
        expect(rows).toHaveLength(1);
        expect(rows[0]?.description).toContain(client.code);
    });

    test("an equal file answers unchanged and writes no activity row (AC47)", async () => {
        await send("PUT", catalogPath(), superToken, applyBody());

        const res = await send("PUT", catalogPath(), superToken, applyBody(goodManifest(), 1));

        expect(res.status).toBe(200);
        expect(await dataOf(res)).toMatchObject({ unchanged: true, catalog_version: 1 });
        expect(await activityRows()).toHaveLength(1);
    });

    test("409 on a stale catalog_version, and the catalog stays (AC48)", async () => {
        await send("PUT", catalogPath(), superToken, applyBody());

        const res = await send("PUT", catalogPath(), superToken, applyBody(manifestOf(client.code, [item(client.code, "z")]), 0));

        expect(res.status).toBe(409);
        expect(await prisma.integrationSsoPermission.count({ where: { client_id: client.id } })).toBe(2);
        expect(await activityRows()).toHaveLength(1);
    });

    test("422 for a refused file and for a missing catalog_version; 413 above 512 KiB (AB16)", async () => {
        const refused = await send("PUT", catalogPath(), superToken, applyBody(manifestOf(client.code, [item(client.code, "a"), item(client.code, "a")])));
        const noVersion = await send("PUT", catalogPath(), superToken, { manifest: goodManifest() });
        const big = await send("PUT", catalogPath(), superToken, JSON.stringify({ pad: "x".repeat(513 * 1024) }));

        expect(refused.status).toBe(422);
        expect(noVersion.status).toBe(422);
        expect(big.status).toBe(413);
        expect(await prisma.integrationSsoPermission.count({ where: { client_id: client.id } })).toBe(0);
    });

    test("404 for an unknown client and for a client without an access key (A-1)", async () => {
        const bare = await createCatalogClient("bare", { sso_access_permission: null });

        expect((await send("PUT", catalogPath("it_cat_nobody"), superToken, applyBody(manifestOf("it_cat_nobody", []))) ).status).toBe(404);
        expect((await send("PUT", catalogPath(bare.code), superToken, applyBody(manifestOf(bare.code, [])))).status).toBe(404);
    });
});
