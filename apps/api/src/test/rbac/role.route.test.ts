import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import { encryptAccess } from "../../lib/paseto.js";
import { ResponseRoleListSchema, ResponseRoleSchema } from "../../modules/application/rbac/role/role.schema.js";
import { cleanupRbacFixtures, createAccountFixture, createRoleFixture, type RoleFixture } from "../fixtures/rbac.js";
import { processEndSsoSessionsJob } from "../../modules/oidc/queue/sso-end.worker.js";
import { getSsoEndQueue, getSsoLogoutQueue } from "../../queues/sso-session.queue.js";
import { OIDC_CLIENT_PREFIX, createOidcClient, type OidcClientFixture } from "../oidc/oidc.fixture.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID, flushRedis } from "../setup.js";
import { IN_TRANSIT_SLUG, ensureSystemWarehouse } from "../fixtures/system-warehouse.js";
import { restoreForecastSetting, snapshotForecastSetting, type ForecastSettingSnapshot } from "../forecast/rm/forecast-setting.snapshot.js";

const BASE = "/api/app/rbac/roles";
const PREFIX = `rrt-${Date.now()}`;
const ID = "11111111-1111-4111-8111-111111111111";
const json = { "Content-Type": "application/json" };

// Restrict FKs: sessions, secrets, and catalog rows go before their clients.
const cleanupOidcClients = async () => {
    await prisma.ssoSession.deleteMany({ where: { client: { code: { startsWith: OIDC_CLIENT_PREFIX } } } });
    await prisma.integrationSsoSecret.deleteMany({ where: { client: { code: { startsWith: OIDC_CLIENT_PREFIX } } } });
    await prisma.integrationSsoPermission.deleteMany({ where: { client: { code: { startsWith: OIDC_CLIENT_PREFIX } } } });
    await prisma.integrationClient.deleteMany({ where: { code: { startsWith: OIDC_CLIENT_PREFIX } } });
};

let superToken: string;
let noPermToken: string;
let assignOnlyToken: string;
let managerToken: string;
let managerRole: RoleFixture;

beforeAll(async () => {
    superToken = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: [], is_system: true, email: "superadmin@test.local" });
    noPermToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: [], is_system: false, email: "staff@test.local" });
    assignOnlyToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["system:account:assign"], is_system: false, email: "staff@test.local" });
    managerRole = await createRoleFixture(PREFIX, "manager", { permissions: ["system:role:manage", "supplier:read"] });
    const managerId = await createAccountFixture(PREFIX, "manager", managerRole.roleId);
    managerToken = await encryptAccess({
        sub: managerId,
        role: `${PREFIX}-manager`,
        perms: ["system:role:manage", "supplier:read"],
        is_system: false,
        email: `${PREFIX}-manager@test.local`,
    });
});

afterAll(() => cleanupRbacFixtures(PREFIX));

const send = (method: string, path: string, token?: string, body?: object) =>
    app.request(`${BASE}${path}`, {
        method,
        headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? json : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}),
    });

const ENDPOINTS: Array<[string, string, object?]> = [
    ["GET", ""],
    ["GET", `/${ID}`],
    ["POST", "", { division_id: ID, position_id: ID }],
    ["PUT", `/${ID}/permissions`, { permissions: [] }],
    ["DELETE", `/${ID}`],
];

describe("Role routes — auth", () => {
    test("401 without a token and 403 without an RBAC key", async () => {
        for (const [method, path, body] of ENDPOINTS) {
            expect((await send(method, path, undefined, body)).status).toBe(401);
            expect((await send(method, path, noPermToken, body)).status).toBe(403);
        }
    });

    test("account:assign reads Roles without Account data and cannot mutate", async () => {
        const fixture = await createRoleFixture(PREFIX, "read", { permissions: ["supplier:read"] });
        await createAccountFixture(PREFIX, "read", fixture.roleId);
        const list = await send("GET", `?division_id=${fixture.divisionId}`, assignOnlyToken);
        expect(list.status).toBe(200);
        const listBody = (await list.json()) as { data: unknown };
        expect(ResponseRoleListSchema.safeParse(listBody.data).success).toBe(true);
        const detail = await send("GET", `/${fixture.roleId}`, assignOnlyToken);
        expect(detail.status).toBe(200);
        const text = await detail.text();
        expect(text).not.toContain("@test.local");
        expect(text).not.toContain("\"email\"");
        for (const [method, path, body] of ENDPOINTS.filter(([m]) => m !== "GET")) {
            expect((await send(method, path, assignOnlyToken, body)).status).toBe(403);
        }
    });
});

describe("Role routes — behaviour", () => {
    test("POST 201 then 409 for the same pair; 403 for a system Position", async () => {
        const division = await prisma.division.create({ data: { name: `${PREFIX} Post Div`, slug: `${PREFIX}-post-div` } });
        const position = await prisma.position.create({ data: { name: `${PREFIX} Post Pos`, slug: `${PREFIX}-post-pos`, rank: 20_100 } });
        const created = await send("POST", "", managerToken, { division_id: division.id, position_id: position.id });
        expect(created.status).toBe(201);
        expect(ResponseRoleSchema.safeParse(((await created.json()) as { data: unknown }).data).success).toBe(true);
        expect((await send("POST", "", managerToken, { division_id: division.id, position_id: position.id })).status).toBe(409);
        const system = await prisma.position.findUniqueOrThrow({ where: { slug: "superadmin" } });
        expect((await send("POST", "", managerToken, { division_id: division.id, position_id: system.id })).status).toBe(403);
    });

    test("AC17: PUT permissions with the removed key outlet:stock:read answers 422 and nothing is saved", async () => {
        const target = await createRoleFixture(PREFIX, "removed-key", { permissions: ["supplier:read"] });
        const res = await send("PUT", `/${target.roleId}/permissions`, superToken, { permissions: ["outlet:stock:read"] });
        expect(res.status).toBe(422);
        expect(((await res.json()) as { message: string }).message).toContain("Permission key tidak valid: outlet:stock:read");
        const stored = await prisma.role.findUniqueOrThrow({ where: { id: target.roleId }, select: { permissions: true } });
        expect(stored.permissions).toEqual(["supplier:read"]);
    });

    test("PUT permissions: 422 unknown key, 422 system Role, 403 key not held, 200 held key and removal", async () => {
        const target = await createRoleFixture(PREFIX, "put", { permissions: ["inventory:fg:read"] });
        expect((await send("PUT", `/${target.roleId}/permissions`, managerToken, { permissions: ["x:y:z"] })).status).toBe(422);
        const system = await prisma.role.findUniqueOrThrow({ where: { slug: "superadmin" } });
        expect((await send("PUT", `/${system.id}/permissions`, superToken, { permissions: [] })).status).toBe(422);

        const denied = await send("PUT", `/${target.roleId}/permissions`, managerToken, { permissions: ["inventory:fg:read", "user:create"] });
        expect(denied.status).toBe(403);
        expect(((await denied.json()) as { message: string }).message).toContain("user:create");

        const removed = await send("PUT", `/${target.roleId}/permissions`, managerToken, { permissions: ["supplier:read"] });
        expect(removed.status).toBe(200);
        expect(((await removed.json()) as { data: { permissions: string[] } }).data.permissions).toEqual(["supplier:read"]);
    });

    test("stale token: a key revoked in the DB cannot be delegated although the token still holds it", async () => {
        const target = await createRoleFixture(PREFIX, "stale");
        await prisma.role.update({ where: { id: managerRole.roleId }, data: { permissions: ["system:role:manage"] } });
        try {
            const res = await send("PUT", `/${target.roleId}/permissions`, managerToken, { permissions: ["supplier:read"] });
            expect(res.status).toBe(403);
            expect((await prisma.role.findUniqueOrThrow({ where: { id: target.roleId } })).permissions).toEqual([]);
        } finally {
            await prisma.role.update({ where: { id: managerRole.roleId }, data: { permissions: ["system:role:manage", "supplier:read"] } });
        }
    });

    test("PUT permissions: 413 for a body over 64 KiB", async () => {
        const target = await createRoleFixture(PREFIX, "put-big");
        const res = await send("PUT", `/${target.roleId}/permissions`, managerToken, { permissions: Array(5_000).fill("supplier:read") });
        expect(res.status).toBe(413);
        expect((await prisma.role.findUniqueOrThrow({ where: { id: target.roleId } })).permissions).toEqual([]);
    });

    test("DELETE: 409 with an Account, 403 for a system Role, 200 otherwise", async () => {
        const used = await createRoleFixture(PREFIX, "del-used");
        await createAccountFixture(PREFIX, "del-used", used.roleId);
        expect((await send("DELETE", `/${used.roleId}`, managerToken)).status).toBe(409);
        const system = await prisma.role.findUniqueOrThrow({ where: { slug: "developer" } });
        expect((await send("DELETE", `/${system.id}`, superToken)).status).toBe(403);
        const free = await createRoleFixture(PREFIX, "del-free");
        expect((await send("DELETE", `/${free.roleId}`, managerToken)).status).toBe(200);
    });
});

// Warehouse access scope: AC15, AC16, AC21, AC25-AC28, AB4, AB5 (docs/modules/warehouse/access-scope).
describe("Role routes: scoped Warehouse keys", () => {
    const WH_A = `${PREFIX}-wh-a`;
    const WH_B = `${PREFIX}-wh-b`;
    const WH_TRASH = `${PREFIX}-wh-trash`;
    const keyOf = (slug: string) => `warehouse:read:${slug}`;
    let readAllToken: string;
    let onlyAToken: string;

    const tokenOfActor = async (key: string, permissions: string[]) => {
        const role = await createRoleFixture(PREFIX, key, { permissions });
        const id = await createAccountFixture(PREFIX, key, role.roleId);
        return encryptAccess({ sub: id, role: `${PREFIX}-${key}`, perms: permissions, is_system: false, email: `${PREFIX}-${key}@test.local` });
    };
    const saved = async (roleId: string) => (await prisma.role.findUniqueOrThrow({ where: { id: roleId } })).permissions;

    beforeAll(async () => {
        await prisma.warehouse.create({ data: { slug: WH_A, name: `${PREFIX} Gudang A`, type: ["FINISH_GOODS"], updated_by: "t@test.local" } });
        await prisma.warehouse.create({ data: { slug: WH_B, name: `${PREFIX} Gudang B`, type: ["RAW_MATERIAL"], updated_by: "t@test.local" } });
        await prisma.warehouse.create({ data: { slug: WH_TRASH, name: `${PREFIX} Gudang T`, type: ["RAW_MATERIAL"], deleted_at: new Date(), updated_by: "t@test.local" } });
        readAllToken = await tokenOfActor("wh-all", ["system:role:manage", "warehouse:read"]);
        onlyAToken = await tokenOfActor("wh-onlya", ["system:role:manage", keyOf(WH_A)]);
    });
    afterAll(async () => {
        await prisma.warehouse.deleteMany({ where: { slug: { startsWith: PREFIX } } });
    });

    const put = (roleId: string, token: string, permissions: string[]) => send("PUT", `/${roleId}/permissions`, token, { permissions });

    test("AC16/AC28: a system position saves the key of an active Warehouse", async () => {
        const target = await createRoleFixture(PREFIX, "wh-save");
        const res = await put(target.roleId, superToken, [keyOf(WH_A), keyOf(WH_B)]);
        expect(res.status).toBe(200);
        expect(await saved(target.roleId)).toEqual([keyOf(WH_A), keyOf(WH_B)]);
    });

    test("AC15/AB4: a key of a missing or trashed Warehouse answers 422 and nothing is saved", async () => {
        const target = await createRoleFixture(PREFIX, "wh-missing", { permissions: ["supplier:read"] });
        const missing = await put(target.roleId, superToken, ["supplier:read", keyOf(`${PREFIX}-wh-none`)]);
        expect(missing.status).toBe(422);
        expect(((await missing.json()) as { code: string }).code).toBe("VALIDATION_ERROR");
        expect((await put(target.roleId, superToken, [keyOf(WH_TRASH)])).status).toBe(422);
        expect(await saved(target.roleId)).toEqual(["supplier:read"]);
    });

    test("ADR 0009: the key of the system Warehouse answers 422 and nothing is saved", async () => {
        await ensureSystemWarehouse();
        const target = await createRoleFixture(PREFIX, "wh-transit", { permissions: ["supplier:read"] });
        const res = await put(target.roleId, superToken, ["supplier:read", keyOf(IN_TRANSIT_SLUG)]);
        expect(res.status).toBe(422);
        expect(((await res.json()) as { code: string }).code).toBe("VALIDATION_ERROR");
        expect(await saved(target.roleId)).toEqual(["supplier:read"]);
    });

    test("AC21/AB4: a wildcard, an empty slug, or a malformed slug answers 422", async () => {
        const target = await createRoleFixture(PREFIX, "wh-wild");
        for (const key of ["warehouse:read:*", "warehouse:read:", "warehouse:read:A B", "warehouse:read:a:b"]) {
            expect((await put(target.roleId, superToken, [key])).status).toBe(422);
        }
        expect(await saved(target.roleId)).toEqual([]);
    });

    test("AC25: an actor with warehouse:read adds the key of any Warehouse", async () => {
        const target = await createRoleFixture(PREFIX, "wh-deleg-all");
        expect((await put(target.roleId, readAllToken, [keyOf(WH_B)])).status).toBe(200);
        expect(await saved(target.roleId)).toEqual([keyOf(WH_B)]);
    });

    test("AC26/AB5: an actor with only another Warehouse key is refused 403 and the Role is unchanged", async () => {
        const target = await createRoleFixture(PREFIX, "wh-deleg-no");
        const res = await put(target.roleId, onlyAToken, [keyOf(WH_B)]);
        expect(res.status).toBe(403);
        expect(((await res.json()) as { message: string }).message).toContain(keyOf(WH_B));
        expect(await saved(target.roleId)).toEqual([]);
    });

    test("AC27: the same actor adds the key it holds", async () => {
        const target = await createRoleFixture(PREFIX, "wh-deleg-own");
        expect((await put(target.roleId, onlyAToken, [keyOf(WH_A)])).status).toBe(200);
        expect(await saved(target.roleId)).toEqual([keyOf(WH_A)]);
    });

    test("AC31/BR17: a master key with only a Warehouse key answers 422 and the Role keys stay", async () => {
        const target = await createRoleFixture(PREFIX, "wh-br17", { permissions: ["supplier:read"] });
        const res = await put(target.roleId, superToken, [keyOf(WH_A), "warehouse:update"]);
        expect(res.status).toBe(422);
        const body = (await res.json()) as { code: string; message: string };
        expect(body.code).toBe("VALIDATION_ERROR");
        expect(body.message).toBe("Kelola master gudang butuh cakupan Semua gudang.");
        expect(await saved(target.roleId)).toEqual(["supplier:read"]);
    });

    test("BR17: a master key with warehouse:read saves, and a scoped read key with warehouse:stock:read saves", async () => {
        const master = await createRoleFixture(PREFIX, "wh-br17-all");
        expect((await put(master.roleId, superToken, ["warehouse:read", "warehouse:update"])).status).toBe(200);
        expect(await saved(master.roleId)).toEqual(["warehouse:read", "warehouse:update"]);

        const stock = await createRoleFixture(PREFIX, "wh-br17-stock");
        expect((await put(stock.roleId, superToken, [keyOf(WH_A), "warehouse:stock:read"])).status).toBe(200);
        expect(await saved(stock.roleId)).toEqual([keyOf(WH_A), "warehouse:stock:read"]);
    });

    test("an actor with no Warehouse key cannot add one, and keeps removing free", async () => {
        const target = await createRoleFixture(PREFIX, "wh-deleg-plain", { permissions: [keyOf(WH_A)] });
        expect((await put(target.roleId, managerToken, [keyOf(WH_A), keyOf(WH_B)])).status).toBe(403);
        expect((await put(target.roleId, managerToken, [])).status).toBe(200);
    });

    test("a Role keeps its Warehouse key after a save that does not touch it", async () => {
        const target = await createRoleFixture(PREFIX, "wh-keep", { permissions: [keyOf(WH_A)] });
        expect((await put(target.roleId, managerToken, [keyOf(WH_A), "supplier:read"])).status).toBe(200);
        expect(await saved(target.roleId)).toEqual([keyOf(WH_A), "supplier:read"]);
    });
});

// BR29, AC26, AC45 (N3): a key is valid when it is a static key, a client access key, an active catalog key,
// or a retired catalog key that the Jabatan already holds. The delegation rule covers every added key (review r1 F3).
describe("Role routes: catalog keys in a Jabatan save (BR29)", () => {
    let app1: OidcClientFixture;

    beforeEach(async () => {
        await flushRedis();
        app1 = await createOidcClient("rolecat", {}, ["order:read", "order:refund"]);
    });
    afterEach(cleanupOidcClients);

    const put = (roleId: string, permissions: string[], token = superToken) => send("PUT", `/${roleId}/permissions`, token, { permissions });
    const savedPermissions = async (roleId: string) => (await prisma.role.findUniqueOrThrow({ where: { id: roleId } })).permissions;

    test("AC26: an unknown key of the app is 422 VALIDATION_ERROR and nothing is saved", async () => {
        const target = await createRoleFixture(PREFIX, "put-cat-unknown", { permissions: ["supplier:read"] });

        const res = await put(target.roleId, ["supplier:read", app1.key("unknown")]);

        expect(res.status).toBe(422);
        expect(((await res.json()) as { code: string }).code).toBe("VALIDATION_ERROR");
        expect(await savedPermissions(target.roleId)).toEqual(["supplier:read"]);
    });

    test("AC26: the access key and an active catalog key are saved and read back", async () => {
        const target = await createRoleFixture(PREFIX, "put-cat-saved");

        const res = await put(target.roleId, [app1.accessKey, app1.key("order:read")]);

        expect(res.status).toBe(200);
        expect(((await res.json()) as { data: { permissions: string[] } }).data.permissions).toEqual([app1.accessKey, app1.key("order:read")]);
        expect(await savedPermissions(target.roleId)).toEqual([app1.accessKey, app1.key("order:read")]);
    });

    test("AC45: a retired key cannot be added, and a Jabatan that holds it keeps it on a save", async () => {
        await prisma.integrationSsoPermission.update({ where: { key: app1.key("order:refund") }, data: { retired_at: new Date() } });
        const holder = await createRoleFixture(PREFIX, "put-cat-held", { permissions: [app1.key("order:refund")] });
        const other = await createRoleFixture(PREFIX, "put-cat-new");

        const refused = await put(other.roleId, [app1.key("order:refund")]);
        const kept = await put(holder.roleId, [app1.key("order:refund"), "supplier:read"]);

        expect(refused.status).toBe(422);
        expect(await savedPermissions(other.roleId)).toEqual([]);
        expect(kept.status).toBe(200);
        expect(await savedPermissions(holder.roleId)).toEqual([app1.key("order:refund"), "supplier:read"]);
    });

    test("a key of another app is 422: the catalog of one client does not open the keys of another", async () => {
        const second = await createOidcClient("rolecat2", {}, ["x:read"]);
        const target = await createRoleFixture(PREFIX, "put-cat-prefix");

        const res = await put(target.roleId, [`${second.code}:order:read`]);

        expect(res.status).toBe(422);
    });

    test("a direct PUT by an actor without the catalog key is 403 from the delegation rule (BR29, review r1 F3)", async () => {
        const target = await createRoleFixture(PREFIX, "put-cat-deleg");

        const res = await put(target.roleId, [app1.key("order:refund")], managerToken);

        expect(res.status).toBe(403);
        expect(((await res.json()) as { message: string }).message).toContain(app1.key("order:refund"));
        expect(await savedPermissions(target.roleId)).toEqual([]);
    });
});

// BR21, AC27 (be security F2): an edit of the key list of a Jabatan that adds or removes a satellite key or an
// `sso:*:access` key ends the satellite sessions of its accounts. The ERP sessions stay.
describe("Role routes: satellite sessions after a key-list edit (BR21, AC27)", () => {
    const FAMILY = "rolesso0123456789abcdef012345678";
    let drp: OidcClientFixture;

    beforeEach(async () => {
        await flushRedis();
        drp = await createOidcClient(`role${Date.now()}`, {}, ["integration:read"]);
    });
    afterEach(async () => {
        await cleanupOidcClients();
        await prisma.refreshToken.deleteMany({ where: { account: { email: { startsWith: PREFIX } } } });
    });

    async function holder(key: string, permissions: string[], client: OidcClientFixture = drp) {
        const role = await createRoleFixture(PREFIX, key, { permissions });
        const accountId = await createAccountFixture(PREFIX, key, role.roleId);
        await prisma.refreshToken.create({ data: { jti: crypto.randomUUID(), family_id: FAMILY, account_id: accountId, expires_at: new Date(Date.now() + 3_600_000) } });
        const sid = `sid-role-${key}-${Date.now()}`;
        await prisma.ssoSession.create({ data: { sid, client_id: client.clientId, subject: accountId, erp_family_id: FAMILY } });
        return { roleId: role.roleId, accountId, sid };
    }

    const endJobs = async () => (await getSsoEndQueue().getJobs(["waiting", "delayed", "active"])).map((job) => job.data);

    test("AC27: removing a catalog key queues one end job for B, the DRP session ends, the ERP session stays", async () => {
        const b = await holder("ac27", [drp.accessKey, drp.key("integration:read"), "supplier:read"]);

        const res = await send("PUT", `/${b.roleId}/permissions`, superToken, { permissions: [drp.accessKey, "supplier:read"] });

        expect(res.status).toBe(200);
        const jobs = await endJobs();
        expect(jobs).toHaveLength(1);
        expect(jobs[0]).toMatchObject({ kind: "account", subject: b.accountId });
        await processEndSsoSessionsJob({ data: jobs[0] as never });
        expect((await prisma.ssoSession.findUniqueOrThrow({ where: { sid: b.sid } })).ended_at).not.toBeNull();
        expect((await getSsoLogoutQueue().getJob(`sid-${b.sid}`))?.data).toEqual({ sid: b.sid });
        expect(await prisma.refreshToken.count({ where: { account_id: b.accountId, revoked_at: null } })).toBe(1);
    });

    test("AC53, BR21: removing a key of an app code with an underscore ends the sessions of that app", async () => {
        const myApp = await createOidcClient("my_app", {}, ["report:read"]);
        const b = await holder("ac53", [myApp.accessKey, myApp.key("report:read")], myApp);

        const res = await send("PUT", `/${b.roleId}/permissions`, superToken, { permissions: [myApp.accessKey] });

        expect(res.status).toBe(200);
        const jobs = await endJobs();
        expect(jobs).toHaveLength(1);
        await processEndSsoSessionsJob({ data: jobs[0] as never });
        expect((await prisma.ssoSession.findUniqueOrThrow({ where: { sid: b.sid } })).ended_at).not.toBeNull();
    });

    test("a retired key that the Jabatan drops ends the sessions too (BR21 counts the prefix, not the catalog state)", async () => {
        await prisma.integrationSsoPermission.update({ where: { key: drp.key("integration:read") }, data: { retired_at: new Date() } });
        const b = await holder("retired-drop", [drp.accessKey, drp.key("integration:read")]);

        const res = await send("PUT", `/${b.roleId}/permissions`, superToken, { permissions: [drp.accessKey] });

        expect(res.status).toBe(200);
        expect(await endJobs()).toHaveLength(1);
    });

    test("adding or removing the access key queues the end job as well", async () => {
        const added = await holder("add-access", ["supplier:read"]);
        const removed = await holder("rem-access", [drp.accessKey]);

        await send("PUT", `/${added.roleId}/permissions`, superToken, { permissions: ["supplier:read", drp.accessKey] });
        await send("PUT", `/${removed.roleId}/permissions`, superToken, { permissions: [] });

        expect((await endJobs()).map((data) => (data as { subject: string }).subject).sort()).toEqual([added.accountId, removed.accountId].sort());
    });

    test("an edit that changes no satellite key and no access key queues nothing, even when the Jabatan holds them", async () => {
        const b = await holder("plain", [drp.accessKey, drp.key("integration:read"), "supplier:read"]);

        const res = await send("PUT", `/${b.roleId}/permissions`, superToken, { permissions: [drp.accessKey, drp.key("integration:read"), "inventory:fg:read"] });

        expect(res.status).toBe(200);
        expect(await endJobs()).toEqual([]);
        expect((await prisma.ssoSession.findUniqueOrThrow({ where: { sid: b.sid } })).ended_at).toBeNull();
    });

    test("a refused edit (unknown key) queues nothing", async () => {
        const b = await holder("refused", [drp.key("integration:read")]);

        const res = await send("PUT", `/${b.roleId}/permissions`, superToken, { permissions: [drp.key("unknown")] });

        expect(res.status).toBe(422);
        expect(await endJobs()).toEqual([]);
    });

    test("C05: a Jabatan with 105 accounts gets one job per account, from one account query", async () => {
        const role = await createRoleFixture(PREFIX, "many", { permissions: [drp.key("integration:read")] });
        await prisma.account.createMany({
            data: Array.from({ length: 105 }, (_, index) => ({ email: `${PREFIX}-many-${index}@test.local`, password: "x", status: "ACTIVE" as const, role_id: role.roleId })),
        });

        const res = await send("PUT", `/${role.roleId}/permissions`, superToken, { permissions: [] });

        expect(res.status).toBe(200);
        const subjects = new Set((await endJobs()).map((data) => (data as { subject: string }).subject));
        expect(subjects.size).toBe(105);
    });
});

// BR4 (server part), AC30, AC38: while FG Forecast is active, the save keeps the stored RM Issuance keys. The web
// payload carries the loaded keys; a grant made after the load must survive a save made after FG Forecast turns active.
describe("Role routes — RM Issuance keys and FG Forecast (BR4, AC30, AC38)", () => {
    const RM_READ = "inventory:rm-issuance:read";
    const RM_WRITE = "inventory:rm-issuance:write";
    const RM_LOCK = "inventory:rm-issuance:lock";
    const FG_READ = "inventory:fg-issuance:read";

    // T06: the settings singleton outlives this file. Save it before the tests and restore it after them.
    let forecastSettingBefore: ForecastSettingSnapshot | undefined;
    beforeAll(async () => { forecastSettingBefore = await snapshotForecastSetting(); });
    afterAll(async () => {
        if (forecastSettingBefore !== undefined) await restoreForecastSetting(forecastSettingBefore);
    });

    async function setFgForecastActive(active: boolean) {
        await prisma.forecastSetting.upsert({
            where: { id: 1 },
            create: { id: 1, fg_forecast_active: active },
            update: { fg_forecast_active: active },
        });
    }

    const storedKeys = async (roleId: string): Promise<string[]> =>
        (await prisma.role.findUniqueOrThrow({ where: { id: roleId }, select: { permissions: true } })).permissions;

    const loadedKeys = async (roleId: string): Promise<string[]> =>
        (await (await send("GET", `/${roleId}`, superToken)).json()).data.permissions;

    beforeEach(async () => {
        await setFgForecastActive(true);
    });

    test("AC30 case 1: a copy saved while FG Forecast is active stores the three keys", async () => {
        const target = await createRoleFixture(PREFIX, "ac30-active", { permissions: [RM_READ, RM_WRITE] });

        const res = await send("PUT", `/${target.roleId}/permissions`, superToken, { permissions: [FG_READ, RM_READ, RM_WRITE] });

        expect(res.status).toBe(200);
        expect((await storedKeys(target.roleId)).sort()).toEqual([FG_READ, RM_READ, RM_WRITE].sort());
    });

    test("AC30 case 2: a copy saved after FG Forecast turns inactive stores the three keys", async () => {
        const target = await createRoleFixture(PREFIX, "ac30-inactive", { permissions: [RM_READ, RM_WRITE] });
        await setFgForecastActive(false);

        const res = await send("PUT", `/${target.roleId}/permissions`, superToken, { permissions: [FG_READ, RM_READ, RM_WRITE] });

        expect(res.status).toBe(200);
        expect((await storedKeys(target.roleId)).sort()).toEqual([FG_READ, RM_READ, RM_WRITE].sort());
    });

    test("AC38: a lock granted while FG Forecast is inactive survives a save made after it turns active", async () => {
        const role = await createRoleFixture(PREFIX, "ac38", { permissions: [RM_READ] });
        await setFgForecastActive(false);
        const loaded = await loadedKeys(role.roleId);

        const granted = await send("PUT", `/${role.roleId}/permissions`, superToken, { permissions: [...loaded, RM_LOCK] });
        expect(granted.status).toBe(200);
        expect(await storedKeys(role.roleId)).toContain(RM_LOCK);

        await setFgForecastActive(true);
        const saved = await send("PUT", `/${role.roleId}/permissions`, superToken, { permissions: [...loaded, FG_READ] });

        expect(saved.status).toBe(200);
        const after = await storedKeys(role.roleId);
        expect(after).toContain(RM_LOCK);
        expect(after).toContain(FG_READ);
    });
});
