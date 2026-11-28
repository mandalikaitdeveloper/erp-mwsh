import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { warehouseRoleKeys } from "@erp/shared/rbac/warehouse-roles";
import { ResponseStockOpnameListSchema } from "@erp/shared/warehouse/stock-opname/stock-opname.schema";
import { ResponseWarehouseMyTasksCountSchema } from "@erp/shared/warehouse/warehouse.schema";
import { ResponseStockTransferListSchema } from "../../../modules/application/warehouse/transfer/transfer.schema.js";
import { createAccountFixture, cleanupRbacFixtures, createRoleFixture } from "../../fixtures/rbac.js";
import { ensureSystemWarehouse, resetTransferPolicy } from "../../fixtures/system-warehouse.js";
import { cleanupTransferFixtures, seedRmStock, seedTransferFixture, type TransferFixture } from "../../fixtures/transfer.js";
import { cleanupOpnames, createPlanRow } from "../stock-opname/fixtures.js";
import { TEST_SUPERADMIN_ID } from "../../setup.js";

// Badge count "Perlu Tindakan Saya" over HTTP (BR17, AC22, AB3; api.md C8). Real accounts and real tokens: the
// count must equal the total of the same actor's my_tasks tab, and never hold a Warehouse outside the actor's scope.

const COUNT = "/api/app/warehouse/my-tasks/count";
const TRF = "/api/app/warehouse/transfer";
const OPN = "/api/app/warehouse/stock-opname";
const PREFIX = "wh-mc";
const OPN_PREFIX = "wh-mc-opn-";
const OPN_SLUG = `${OPN_PREFIX}sby`;

type Who = "ani" | "budi" | "citra";
const accountOf = {} as Record<Who, string>;
let fx: TransferFixture;
let opnWarehouseId: string;

// Tokens depend on the fixture Warehouses, so each test mints them in beforeEach (encryptAccess is async).
const TOK = {} as Record<Who, string>;
const mint = (who: Who, perms: string[]) => encryptAccess({
    sub: accountOf[who], role: "test", perms, is_system: false, email: `${PREFIX}-${who}@test.local`,
});

const get = (path: string, token: string | null) =>
    app.request(path, { method: "GET", headers: token ? { Authorization: `Bearer ${token}` } : {} });
const post = (path: string, token: string, body: unknown) =>
    app.request(path, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(body),
    });
const key = () => crypto.randomUUID();
const versionOf = async (slug: string) => (await prisma.stockTransfer.findUniqueOrThrow({ where: { slug }, select: { version: true } })).version;
type TransferData = { slug: string; items: Array<{ id: string }> };
const transferData = async (res: Response) => (await res.json() as { data: TransferData }).data;

/** Ani drafts T1 from the source Warehouse, submits, prepares, and requests the send approval. */
async function waitingForBudi(): Promise<TransferData> {
    const created = await transferData(await post(TRF, TOK.ani, {
        entity_type: "RM", source_warehouse_slug: fx.source.slug, destination_warehouse_slug: fx.destination.slug,
        items: [{ item_slug: fx.rm.slug, stock_condition: "GOOD", qty: 40 }], idempotency_key: key(),
    }));
    await post(`${TRF}/${created.slug}/submit`, TOK.ani, { expected_version: await versionOf(created.slug), idempotency_key: key() });
    const prepared = await transferData(await post(`${TRF}/${created.slug}/prepare`, TOK.ani, {
        items: created.items.map((item) => ({ line_id: item.id, prepared_qty: 35 })),
        expected_version: await versionOf(created.slug), idempotency_key: key(),
    }));
    return transferData(await post(`${TRF}/${prepared.slug}/request-send`, TOK.ani, { expected_version: await versionOf(prepared.slug), idempotency_key: key() }));
}

/** The count of the actor, parsed with the shared schema (401/403 bodies are not parsed). */
async function countOf(token: string) {
    const res = await get(COUNT, token);
    expect(res.status).toBe(200);
    return ResponseWarehouseMyTasksCountSchema.parse((await res.json() as { data: unknown }).data);
}

/** The total of the transfer tab `status_group=my_tasks` for the same actor, with no other filter. */
async function transferTabTotal(token: string): Promise<number> {
    const res = await get(`${TRF}?status_group=my_tasks&take=100`, token);
    expect(res.status).toBe(200);
    return ResponseStockTransferListSchema.parse((await res.json() as { data: unknown }).data).total;
}

/** The total of the opname tab `view=my_tasks` for the same actor, with no other filter. */
async function opnameTabTotal(token: string): Promise<number> {
    const res = await get(`${OPN}?view=my_tasks&take=100`, token);
    expect(res.status).toBe(200);
    return ResponseStockOpnameListSchema.parse((await res.json() as { data: unknown }).data).total;
}

beforeAll(async () => {
    for (const who of ["ani", "budi", "citra"] as const) {
        const role = await createRoleFixture(PREFIX, who, { permissions: [] });
        accountOf[who] = await createAccountFixture(PREFIX, who, role.roleId);
    }
    await cleanupOpnames(OPN_PREFIX);
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: OPN_PREFIX } } });
    opnWarehouseId = (await prisma.warehouse.create({ data: { slug: OPN_SLUG, name: "WH-MC OPN SBY", type: ["FINISH_GOODS"] }, select: { id: true } })).id;
});

beforeEach(async () => {
    await cleanupTransferFixtures();
    await resetTransferPolicy();
    await ensureSystemWarehouse();
    await cleanupOpnames(OPN_PREFIX);
    fx = await seedTransferFixture();
    await seedRmStock(fx.rm.id, fx.source.id, 100);
    // Budi and Ani: Kepala Gudang and Staf Gudang of the source and the opname Warehouse. Citra: the destination only.
    const sourceAndOpname = [`warehouse:read:${fx.source.slug}`, `warehouse:read:${OPN_SLUG}`];
    TOK.ani = await mint("ani", [...warehouseRoleKeys("staff"), ...sourceAndOpname]);
    TOK.budi = await mint("budi", [...warehouseRoleKeys("head"), ...sourceAndOpname]);
    TOK.citra = await mint("citra", [...warehouseRoleKeys("head"), `warehouse:read:${fx.destination.slug}`]);
});

afterEach(async () => {
    await cleanupTransferFixtures();
    await cleanupOpnames(OPN_PREFIX);
});

afterAll(async () => {
    await cleanupOpnames(OPN_PREFIX);
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: OPN_PREFIX } } });
    await cleanupRbacFixtures(PREFIX);
});

describe("Badge count of Perlu Tindakan Saya over HTTP (BR17, AC22, AB3; api.md C8)", () => {
    test("answers 401 without a token", async () => {
        expect((await get(COUNT, null)).status).toBe(401);
    });

    test("answers 403 without the transfer read key and without the opname read key", async () => {
        const noRead = await encryptAccess({
            sub: accountOf.ani, role: "test", perms: ["warehouse:transfer:write", "warehouse:opname:write", `warehouse:read:${fx.source.slug}`],
            is_system: false, email: `${PREFIX}-ani@test.local`,
        });
        expect((await get(COUNT, noRead)).status).toBe(403);
    });

    test("omits transfer for a token with only the opname read key (C8: transfer needs warehouse:transfer:read)", async () => {
        const opnameOnly = await encryptAccess({
            sub: accountOf.budi, role: "test", perms: ["warehouse:opname:read", `warehouse:read:${OPN_SLUG}`],
            is_system: false, email: `${PREFIX}-budi@test.local`,
        });
        const body = await countOf(opnameOnly);
        expect(body).not.toHaveProperty("transfer");
        expect(body.opname).toBe(0);
    });

    test("omits opname for a token with only the transfer read key (C8: opname needs warehouse:opname:read)", async () => {
        const transferOnly = await encryptAccess({
            sub: accountOf.budi, role: "test", perms: ["warehouse:transfer:read", `warehouse:read:${fx.source.slug}`],
            is_system: false, email: `${PREFIX}-budi@test.local`,
        });
        const body = await countOf(transferOnly);
        expect(body).not.toHaveProperty("opname");
        expect(body.transfer).toBe(0);
    });

    test("AC22 clause 1: Budi's transfer badge is 1 before he approves T1", async () => {
        await waitingForBudi();
        expect((await countOf(TOK.budi)).transfer).toBe(1);
    });

    test("AC22 clause 2: after Budi approves T1, the badge stays 1 with the open step SEND (Kepala Gudang holds the send key, BR13)", async () => {
        const t1 = await waitingForBudi();
        const approve = await post(`${TRF}/${t1.slug}/approve`, TOK.budi, { expected_version: await versionOf(t1.slug), idempotency_key: key() });
        expect(approve.status).toBe(200);

        expect((await countOf(TOK.budi)).transfer).toBe(1);
        const detail = await get(`${TRF}/${t1.slug}`, TOK.budi);
        expect(detail.status).toBe(200);
        const { next_steps } = (await detail.json() as { data: { next_steps: Array<{ code: string; can_act: boolean }> } }).data;
        expect(next_steps).toEqual(expect.arrayContaining([expect.objectContaining({ code: "SEND", can_act: true })]));
    });

    test("AC22 clause 3: after Ani sends T1, no badge shows for Budi (the receipt is at the destination, outside his scope)", async () => {
        const t1 = await waitingForBudi();
        const approve = await post(`${TRF}/${t1.slug}/approve`, TOK.budi, { expected_version: await versionOf(t1.slug), idempotency_key: key() });
        expect(approve.status).toBe(200);

        const send = await post(`${TRF}/${t1.slug}/send`, TOK.ani, { expected_version: await versionOf(t1.slug), idempotency_key: key() });
        expect(send.status).toBe(200);
        expect((await countOf(TOK.budi)).transfer).toBe(0);
    });

    test("AB3: Budi's counts equal the totals of his two tabs, and both are 1 with T1 and one opname waiting", async () => {
        await waitingForBudi();
        await createPlanRow({ warehouseId: opnWarehouseId, pjId: accountOf.ani, status: "WAITING_APPROVAL", scheduledOn: "2026-11-20" });

        const body = await countOf(TOK.budi);
        expect(body).toEqual({ transfer: 1, opname: 1 });
        expect(body.transfer).toBe(await transferTabTotal(TOK.budi));
        expect(body.opname).toBe(await opnameTabTotal(TOK.budi));
    });

    test("AB3: Ani's and Citra's counts equal their tab totals, and Ani has no opname count", async () => {
        await waitingForBudi();
        await createPlanRow({ warehouseId: opnWarehouseId, pjId: accountOf.ani, status: "WAITING_APPROVAL", scheduledOn: "2026-11-20" });

        for (const who of ["ani", "citra"] as const) {
            const body = await countOf(TOK[who]);
            expect(body.transfer).toBe(await transferTabTotal(TOK[who]));
            expect(body.opname).toBe(await opnameTabTotal(TOK[who]));
        }
        expect((await countOf(TOK.ani)).opname).toBe(0);
        expect((await countOf(TOK.citra)).transfer).toBe(0);
    });

    test("AB3: Citra, with the destination Warehouse only, counts no transfer that Budi counts", async () => {
        await waitingForBudi();

        expect((await countOf(TOK.budi)).transfer).toBe(1);
        expect((await countOf(TOK.citra)).transfer).toBe(0);
        expect(await transferTabTotal(TOK.citra)).toBe(0);
    });

    test("C8: GET /my-tasks/count does not reach GET /:slug (an opname-only token gets the count, not the 403 of the detail)", async () => {
        const opnameOnly = await encryptAccess({
            sub: accountOf.budi, role: "test", perms: ["warehouse:opname:read"], is_system: false, email: `${PREFIX}-budi@test.local`,
        });
        const res = await get(COUNT, opnameOnly);
        expect(res.status).toBe(200);
        expect(await res.json()).toMatchObject({ data: { opname: 0 } });
    });

    test("C8: a system position gets both counts", async () => {
        const system = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: [], is_system: true, email: "superadmin@test.local" });
        const body = await countOf(system);
        expect(body).toHaveProperty("transfer");
        expect(body).toHaveProperty("opname");
    });
});
