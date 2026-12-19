import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { ResponseStockTransferListSchema } from "../../../modules/application/warehouse/transfer/transfer.schema.js";
import { ensureSystemWarehouse, resetTransferPolicy } from "../../fixtures/system-warehouse.js";
import { transfers } from "../../fixtures/transfer-api.js";
import { actorOf, cleanupTransferFixtures, seedItemStock, seedTransferFixture, type TransferFixture } from "../../fixtures/transfer.js";
import { TEST_STAFF_ID } from "../../setup.js";

// Warehouse scope over HTTP (transfer README BR28-BR31; AC26, AC41, AC47, AB11): T1 goes from A to B, T2 from A to C.
// T1 and T2 are ITEM drafts of the item RM (S12b: the old RM fixture is gone). A create request names item_id.
const BASE = "/api/app/warehouse/transfer";
const P = PERMISSIONS.warehouse;
const TRANSFER_KEYS = [P.transferRead, P.transferWrite, P.transferPrepare, P.transferApproveSend, P.transferSend, P.transferReceive, P.transferApproveReceive, P.transferApproveLoss];

let fx: TransferFixture;
let t1: { slug: string; version: number };
let t2: { slug: string; version: number };
const tokenWith = (perms: string[]) => encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email: "staff@test.local" });
const call = (method: string, path: string, token: string | null, body?: unknown) =>
    app.request(`${BASE}${path === "/" ? "" : path}`, {
        method,
        headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
const key = () => crypto.randomUUID();
const maker = actorOf("dddddddd-0000-0000-0000-000000000001", "scope-maker@test.local");

beforeEach(async () => {
    await cleanupTransferFixtures();
    await resetTransferPolicy();
    await ensureSystemWarehouse();
    fx = await seedTransferFixture();
    const c =await prisma.warehouse.create({ data: { slug: `trf-t-c-${fx.source.slug.slice(-8)}`, name: "TRF-T C", type: ["RAW_MATERIAL"] }, select: { id: true, slug: true } });
    await prisma.warehouseSupply.create({ data: { warehouse_id: c.id, supplier_warehouse_id: fx.source.id } });
    await seedItemStock(fx.itemRm, "RM", fx.source.id, 100);
    const itemDraft = async (destination: { slug: string }) => {
        const created = await transfers.create({
            entity_type: "RM", source_warehouse_slug: fx.source.slug, destination_warehouse_slug: destination.slug,
            items: [{ item_id: fx.itemRm.id, qty: 5 }], idempotency_key: key(),
        }, maker);
        return { slug: created.slug, version: created.version };
    };
    t1 = await itemDraft(fx.destination);
    t2 = await itemDraft(c);
});
afterEach(async () => { await cleanupTransferFixtures(); await resetTransferPolicy(); });

const readB = () => tokenWith([...TRANSFER_KEYS, `warehouse:read:${fx.destination.slug}`]);
const readA = () => tokenWith([...TRANSFER_KEYS, `warehouse:read:${fx.source.slug}`]);

describe("reads outside the scope", () => {
    test("AC47: RB lists T1 only, RA lists both, with the shared list schema", async () => {
        const forB = await call("GET", "/", await readB());
        expect(forB.status).toBe(200);
        const bodyB = ResponseStockTransferListSchema.parse((await forB.json() as { data: unknown }).data);
        expect(bodyB.items.map((item) => item.slug)).toEqual([t1.slug]);
        expect(bodyB.total).toBe(1);

        const forA = ResponseStockTransferListSchema.parse(((await (await call("GET", "/", await readA())).json()) as { data: unknown }).data);
        expect(forA.total).toBe(2);
    });

    test("AB11: the detail and a printout of T2 answer 404 for RB, the same as a missing slug", async () => {
        const token = await readB();

        const detail = await call("GET", `/${t2.slug}`, token);
        const missing = await call("GET", "/trf-tidak-ada", token);
        expect(detail.status).toBe(404);
        const withoutId = async (res: Response) => ({ ...((await res.json()) as Record<string, unknown>), requestId: undefined });
        expect(await withoutId(detail)).toEqual(await withoutId(missing));
        const print = await call("GET", `/${t2.slug}/print?kind=PACKING_LIST`, token);
        expect(print.status).toBe(404);
        expect((await call("GET", `/${t1.slug}`, token)).status).toBe(200);
    });

    test("AB11: a write on the slug of T2 answers 404 for RB", async () => {
        const res = await call("POST", `/${t2.slug}/submit`, await readB(), { expected_version: t2.version, idempotency_key: key() });
        expect(res.status).toBe(404);
        expect((await prisma.stockTransfer.findUniqueOrThrow({ where: { slug: t2.slug } })).status).toBe("DRAFT");
    });

    test("AC48: a token with transfer keys and no Warehouse key lists nothing", async () => {
        const res = await call("GET", "/", await tokenWith(TRANSFER_KEYS));

        expect(res.status).toBe(200);
        expect(((await res.json()) as { data: { total: number } }).data.total).toBe(0);
    });
});

describe("writes outside the scope", () => {
    test("AC41: RB creating from A answers 400 and RB item options of A answer 400", async () => {
        const token = await readB();

        const create = await call("POST", "/", token, {
            entity_type: "RM", source_warehouse_slug: fx.source.slug, destination_warehouse_slug: fx.destination.slug,
            items: [{ item_id: fx.itemRm.id, qty: 1 }], idempotency_key: key(),
        });
        expect(create.status).toBe(400);
        expect(((await create.json()) as { code: string }).code).toBe("STOCK_TRANSFER_INVALID");
        const options = await call("GET", `/item-options?source_warehouse_slug=${fx.source.slug}&entity_type=RM`, token);
        expect(options.status).toBe(400);
    });

    test("AB12: RB cannot submit T1 (source side): 403 STOCK_TRANSFER_SCOPE_FORBIDDEN, RA can", async () => {
        const denied = await call("POST", `/${t1.slug}/submit`, await readB(), { expected_version: t1.version, idempotency_key: key() });
        expect(denied.status).toBe(403);
        expect(((await denied.json()) as { code: string }).code).toBe("STOCK_TRANSFER_SCOPE_FORBIDDEN");
        expect((await prisma.stockTransfer.findUniqueOrThrow({ where: { slug: t1.slug } })).status).toBe("DRAFT");

        const ok = await call("POST", `/${t1.slug}/submit`, await readA(), { expected_version: t1.version, idempotency_key: key() });
        expect(ok.status).toBe(200);
    });

    test("AC26: a token with a scope but without warehouse:transfer:write answers 403, no token answers 401", async () => {
        const body = {
            entity_type: "RM", source_warehouse_slug: fx.source.slug, destination_warehouse_slug: fx.destination.slug,
            items: [{ item_id: fx.itemRm.id, qty: 1 }], idempotency_key: key(),
        };
        const noWrite = await tokenWith([P.transferRead, P.read]);

        expect((await call("POST", "/", noWrite, body)).status).toBe(403);
        expect((await call("POST", "/", null, body)).status).toBe(401);
        const ok = await call("POST", "/", await tokenWith([P.transferWrite, P.read]), body);
        expect(ok.status).toBe(201);
    });
});
