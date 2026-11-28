import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { warehouseRoleKeys } from "@erp/shared/rbac/warehouse-roles";
import { ResponseStockTransferListSchema, ResponseStockTransferSchema } from "../../../modules/application/warehouse/transfer/transfer.schema.js";
import { createAccountFixture, cleanupRbacFixtures, createRoleFixture } from "../../fixtures/rbac.js";
import { ensureSystemWarehouse, resetTransferPolicy } from "../../fixtures/system-warehouse.js";
import { cleanupTransferFixtures, seedRmStock, seedTransferFixture, TRF_PREFIX, type TransferFixture } from "../../fixtures/transfer.js";
import { TEST_SUPERADMIN_ID } from "../../setup.js";

// Perlu Tindakan Saya over HTTP (README AC18–AC21, AB2; api.md C4, C5). Each person is a real active account, so
// the auth middleware resolves it (requireActive). Writes go through the routes, so every step is the real one.
const BASE = "/api/app/warehouse/transfer";
const P = PERMISSIONS.warehouse;
const PREFIX = "wh-mt";
type Who = "ani" | "budi" | "citra" | "dedi";
const accountOf: Partial<Record<Who, string>> = {};

let fx: TransferFixture;
let cbb: { id: string; slug: string };
let superadmin: string;

// Tokens depend on the fixture Warehouses of the test, so each test mints them in beforeEach (encryptAccess is async).
let TOK: Record<Who, string>;
const mint = (who: Who, role: "staff" | "head", scope: string[]) => encryptAccess({
    sub: accountOf[who]!, role, perms: [...warehouseRoleKeys(role), ...scope.map((slug) => `warehouse:read:${slug}`)],
    is_system: false, email: `${PREFIX}-${who}@test.local`,
});
const ANI = () => TOK.ani;
const BUDI = () => TOK.budi;
const CITRA = () => TOK.citra;
const DEDI = () => TOK.dedi;

const url = (path: string) => `${BASE}${path.replace(/^\/(?=\?|$)/, "")}`;
const call = (method: string, path: string, token: string, body?: unknown) =>
    app.request(url(path), {
        method,
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
const key = () => crypto.randomUUID();
const versionOf = async (slug: string) => (await prisma.stockTransfer.findUniqueOrThrow({ where: { slug }, select: { version: true } })).version;
type Data = { slug: string; version: number; items: Array<{ id: string }>; next_steps?: Array<{ code: string; can_act: boolean; reason: string | null }> };
const data = async (res: Response) => (await res.json() as { data: Data }).data;

/** A write that carries the current version and a new key. */
async function act(slug: string, step: string, token: string, body: Record<string, unknown> = {}): Promise<Data> {
    const res = await call("POST", `/${slug}/${step}`, token, { expected_version: await versionOf(slug), idempotency_key: key(), ...body });
    expect(res.status).toBe(200);
    return data(res);
}

async function createDraft(token: string, source = fx.source.slug, destination = fx.destination.slug, qty = 40): Promise<Data> {
    const res = await call("POST", "/", token, {
        entity_type: "RM", source_warehouse_slug: source, destination_warehouse_slug: destination,
        items: [{ item_slug: fx.rm.slug, stock_condition: "GOOD", qty }], idempotency_key: key(),
    });
    expect(res.status).toBe(201);
    return data(res);
}

/** Ani's or Budi's transfer waiting for the send approval (prepare and request-send by the same person). */
async function requestSend(token: string, source = fx.source.slug): Promise<Data> {
    const created = await createDraft(token, source);
    await act(created.slug, "submit", token);
    const prepared = await act(created.slug, "prepare", token, { items: created.items.map((item) => ({ line_id: item.id, prepared_qty: 35 })) });
    return act(prepared.slug, "request-send", token);
}

/** A transfer in transit: Budi approves the send, Ani sends it. */
async function inTransit(): Promise<Data> {
    const pending = await requestSend(ANI());
    await act(pending.slug, "approve", BUDI());
    return act(pending.slug, "send", ANI());
}

/** The slugs on the Perlu Tindakan Saya tab, sorted. The response must hold the list schema. */
async function tasks(token: string, extra = ""): Promise<string[]> {
    const res = await call("GET", `/?status_group=my_tasks${extra}`, token);
    expect(res.status).toBe(200);
    const body = ResponseStockTransferListSchema.parse((await res.json() as { data: unknown }).data);
    return body.items.map((item) => item.slug).sort();
}

beforeAll(async () => {
    for (const [who, role] of [["ani", "staff"], ["budi", "head"], ["citra", "head"], ["dedi", "staff"]] as const) {
        const role_ = await createRoleFixture(PREFIX, who, { permissions: [] });
        accountOf[who] = await createAccountFixture(PREFIX, who, role_.roleId);
    }
    superadmin = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: [], is_system: true, email: "superadmin@test.local" });
});
afterAll(async () => { await cleanupRbacFixtures(PREFIX); });

beforeEach(async () => {
    await cleanupTransferFixtures();
    await resetTransferPolicy();
    await ensureSystemWarehouse();
    fx = await seedTransferFixture();
    await seedRmStock(fx.rm.id, fx.source.id, 100);
    // Cibubur (gfg-cbb in the README): a source for AB2, supplying Pusat SBY.
    cbb = await prisma.warehouse.create({ data: { slug: `${TRF_PREFIX}cbb-${fx.source.slug.slice(-8)}`, name: "TRF-T CBB", type: ["RAW_MATERIAL"] }, select: { id: true, slug: true } });
    await prisma.warehouseSupply.create({ data: { warehouse_id: fx.source.id, supplier_warehouse_id: cbb.id } });
    await seedRmStock(fx.rm.id, cbb.id, 100);
    TOK = {
        ani: await mint("ani", "staff", [fx.source.slug]),
        budi: await mint("budi", "head", [fx.source.slug]),
        citra: await mint("citra", "head", [fx.destination.slug]),
        dedi: await mint("dedi", "staff", [fx.destination.slug]),
    };
});
afterEach(async () => { await cleanupTransferFixtures(); await resetTransferPolicy(); });

describe("Perlu Tindakan Saya over HTTP (BR16, AC18–AC21, AB2)", () => {
    test("AC18: Budi lists T1 waiting for the send approval over HTTP; Ani and Citra do not", async () => {
        const t1 = await requestSend(ANI());

        expect(await tasks(BUDI())).toEqual([t1.slug]);
        expect(await tasks(ANI())).toEqual([]);
        expect(await tasks(CITRA())).toEqual([]);
    });

    test("AC19: Budi, the preparer of T3, does not list T3; he lists T1 of Ani only", async () => {
        const t1 = await requestSend(ANI());
        const t3 = await requestSend(BUDI());

        expect(await tasks(BUDI())).toEqual([t1.slug]);
        const own = await data(await call("GET", `/${t3.slug}`, BUDI()));
        expect(own.next_steps).toMatchObject([{ code: "APPROVE_SEND", can_act: false, reason: "ACTOR_RULE" }]);
    });

    test("AC20: Dedi lists T1 in transit; after his receipt check Citra lists it and Dedi does not", async () => {
        const t1 = await inTransit();
        expect(await tasks(DEDI())).toEqual([t1.slug]);

        const line = t1.items[0]!.id;
        const receipt = await call("POST", `/${t1.slug}/receipts`, DEDI(), { items: [{ line_id: line, qty: 10 }], expected_version: await versionOf(t1.slug), idempotency_key: key() });
        expect(receipt.status).toBe(201);
        expect(await tasks(CITRA())).toEqual([t1.slug]);
        expect(await tasks(DEDI())).toEqual([]);
    });

    test("AC21: Citra lists the loss that Dedi recorded; Dedi does not", async () => {
        const t1 = await inTransit();
        const loss = await call("POST", `/${t1.slug}/resolutions`, DEDI(), {
            line_id: t1.items[0]!.id, kind: "LOSS", qty: 35, reason: "Barang rusak", expected_version: await versionOf(t1.slug), idempotency_key: key(),
        });
        expect(loss.status).toBe(201);

        expect(await tasks(CITRA())).toEqual([t1.slug]);
        expect(await tasks(DEDI())).toEqual([]);
    });

    test("AB2: Citra with source_warehouse gfg-cbb gets no row, and her unfiltered tab keeps her own row", async () => {
        const own = await inTransit();
        // A draft from gfg-cbb to gfg-sby: Citra's scope holds neither side.
        await call("POST", "/", superadmin, {
            entity_type: "RM", source_warehouse_slug: cbb.slug, destination_warehouse_slug: fx.source.slug,
            items: [{ item_slug: fx.rm.slug, stock_condition: "GOOD", qty: 5 }], idempotency_key: key(),
        });

        expect(await tasks(CITRA(), `&source_warehouse=${cbb.slug}`)).toEqual([]);
        expect(await tasks(CITRA())).toEqual([own.slug]);
    });

    test("C4: the list rejects the my_tasks filter for a token without warehouse:transfer:read (403)", async () => {
        const noRead = await encryptAccess({ sub: accountOf.dedi!, role: "staff", perms: [P.transferWrite, `warehouse:read:${fx.destination.slug}`], is_system: false, email: `${PREFIX}-dedi@test.local` });

        expect((await call("GET", "/?status_group=my_tasks", noRead)).status).toBe(403);
    });

    test("C5: detail next_steps lists Budi's step as can_act, and Ani's as NO_PERMISSION, on the shared detail schema", async () => {
        const t1 = await requestSend(ANI());

        const forBudi = await call("GET", `/${t1.slug}`, BUDI());
        expect(forBudi.status).toBe(200);
        const budiBody = await forBudi.json() as { data: unknown };
        expect(ResponseStockTransferSchema.safeParse(budiBody.data).success).toBe(true);
        expect((budiBody.data as Data).next_steps).toMatchObject([{ code: "APPROVE_SEND", can_act: true, reason: null }]);

        const forAni = await data(await call("GET", `/${t1.slug}`, ANI()));
        expect(forAni.next_steps).toMatchObject([{ code: "APPROVE_SEND", can_act: false, reason: "NO_PERMISSION" }]);
    });
});
