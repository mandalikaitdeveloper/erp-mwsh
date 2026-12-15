import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { ResponsePurchaseTrackingDestinationWarehouseListSchema } from "@erp/shared/purchase/tracking/tracking.schema";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { TEST_STAFF_ID } from "../../setup.js";
import { setMainWarehouse } from "../../fixtures/main-warehouse.js";
import { ensureQcWarehouse } from "../../fixtures/qc-warehouse.js";

// bun test --serial src/test/qc/incoming/incoming.destination-warehouses.test.ts
// GET /api/app/qc/incoming/destination-warehouses: the Terima Fisik destinations (FS01-B1, BR14).
// The list is the same as the Tandai Tiba lookup: the live main Warehouses (BR13, AC46). It needs qc:incoming:receive only (401, 403).
const ENDPOINT = "/api/app/qc/incoming/destination-warehouses";
const TRACKING_ENDPOINT = "/api/app/purchase/tracking/destination-warehouses";
const PREFIX = "qdw-";
const P = PERMISSIONS.purchase;
const QC = PERMISSIONS.qc;

const token = (perms: string[]) =>
    encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email: "staff@test.local" });
const get = (path: string, t?: string) => app.request(path, t ? { headers: { Authorization: `Bearer ${t}` } } : {});

const tokens = { receiveOnly: "", noReceive: "", trackingOnly: "", none: "" };

beforeAll(async () => {
    tokens.receiveOnly = await token([QC.incomingReceive]);
    tokens.noReceive = await token([QC.incomingRead, QC.incomingCreate]);
    tokens.trackingOnly = await token([P.trackingWrite, P.trackingRead]);
    tokens.none = await token([]);
});

// The list reads the main marks of the whole table, so each test starts with no holder.
const cleanup = async () => {
    await prisma.warehouse.updateMany({ where: { main_kind: { not: null } }, data: { main_kind: null } });
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: PREFIX } } });
};
beforeEach(cleanup);
afterEach(cleanup);

const seed = (name: string, over: { type?: Array<"RAW_MATERIAL" | "FINISH_GOODS">; stock_role?: "QC_INCOMING" | "STANDARD" } = {}) =>
    prisma.warehouse.create({
        data: {
            slug: `${PREFIX}${name.toLowerCase().replaceAll(" ", "-")}`,
            name: `${PREFIX}${name}`,
            type: over.type ?? ["RAW_MATERIAL"],
            stock_role: over.stock_role ?? "STANDARD",
            updated_by: "qc-destination-warehouses-fixture@test.local",
        },
        select: { id: true, slug: true, name: true },
    });

const readList = async (path: string, t: string) => {
    const response = await get(path, t);
    expect(response.status).toBe(200);
    return ResponsePurchaseTrackingDestinationWarehouseListSchema.parse((await response.json() as { data: unknown }).data);
};

describe("GET /qc/incoming/destination-warehouses: 401 and 403 (FS01-B1)", () => {
    test("FS01-B1: 401 without a token", async () => {
        expect((await get(ENDPOINT)).status).toBe(401);
    });

    test("FS01-B1: 403 without qc:incoming:receive, even with the read and create keys", async () => {
        expect((await get(ENDPOINT, tokens.noReceive)).status).toBe(403);
    });

    test("FS01-B1: 403 for a tracking-only token and for a token without keys", async () => {
        expect((await get(ENDPOINT, tokens.trackingOnly)).status).toBe(403);
        expect((await get(ENDPOINT, tokens.none)).status).toBe(403);
    });
});

describe("GET /qc/incoming/destination-warehouses: 200 (FS01-B1, BR13 reader part, AC46)", () => {
    test("FS01-B1: 200 for a token with qc:incoming:receive only (no tracking key)", async () => {
        const rm = await seed("Gudang RM");
        await setMainWarehouse("RAW_MATERIAL", rm.id);

        const data = await readList(ENDPOINT, tokens.receiveOnly);

        expect(data).toEqual([{ slug: `${PREFIX}gudang-rm`, name: `${PREFIX}Gudang RM`, kind: "RM" }]);
    });

    test("AC46: lists W1 and F1 only (W1 main RM, F1 main FG, W2, F2, Q live), the same as the Tandai Tiba lookup", async () => {
        const w1 = await seed("A Gudang W1");
        const f1 = await seed("B Gudang F1", { type: ["FINISH_GOODS"] });
        await seed("C Gudang W2");
        await seed("D Gudang F2", { type: ["FINISH_GOODS"] });
        await ensureQcWarehouse();
        await setMainWarehouse("RAW_MATERIAL", w1.id);
        await setMainWarehouse("FINISH_GOODS", f1.id);
        const trackingToken = await token([P.trackingWrite, QC.incomingCreate]);

        const fromQc = await readList(ENDPOINT, tokens.receiveOnly);
        const fromTracking = await readList(TRACKING_ENDPOINT, trackingToken);

        expect(fromQc).toEqual([
            { slug: w1.slug, name: `${PREFIX}A Gudang W1`, kind: "RM" },
            { slug: f1.slug, name: `${PREFIX}B Gudang F1`, kind: "FG" },
        ]);
        expect(fromQc).toEqual(fromTracking);
    });

    test("AC46: no holder gives an empty list", async () => {
        await seed("Gudang RM");
        await ensureQcWarehouse();

        expect(await readList(ENDPOINT, tokens.receiveOnly)).toEqual([]);
    });
});
