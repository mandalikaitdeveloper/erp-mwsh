import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { ResponsePurchaseTrackingDestinationWarehouseListSchema } from "@erp/shared/purchase/tracking/tracking.schema";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { TEST_STAFF_ID } from "../../setup.js";
import { ensureQcWarehouse } from "../../fixtures/qc-warehouse.js";
import { clearMainWarehouse } from "../qc-item.fixture.js";

// bun test --serial src/test/qc/incoming/incoming.destination-warehouses.test.ts
// GET /api/app/qc/incoming/destination-warehouses: the Terima Fisik destinations (FS01-B1, BR14).
// The list is the same as the Tandai Tiba lookup. It needs qc:incoming:receive only (401, 403).
const ENDPOINT = "/api/app/qc/incoming/destination-warehouses";
const TRACKING_ENDPOINT = "/api/app/purchase/tracking/destination-warehouses";
const PREFIX = "qdw-";
const P = PERMISSIONS.purchase;
const QC = PERMISSIONS.qc;

const token = (perms: string[]) =>
    encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email: "staff@test.local" });
const get = (path: string, t?: string) => app.request(path, t ? { headers: { Authorization: `Bearer ${t}` } } : {});

const tokens = { receiveOnly: "", decideOnly: "", noReceive: "", trackingOnly: "", none: "" };

beforeAll(async () => {
    tokens.receiveOnly = await token([QC.incomingReceive]);
    tokens.decideOnly = await token([QC.incomingDecide]);
    tokens.noReceive = await token([QC.incomingRead, QC.incomingCreate]);
    tokens.trackingOnly = await token([P.trackingWrite, P.trackingRead]);
    tokens.none = await token([]);
});

const cleanup = async () => {
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: PREFIX } } });
};
beforeEach(cleanup);
afterEach(cleanup);

// The destinations are the main Warehouses (BR13): one live holder per kind, so a STANDARD fixture takes the mark of its type from the
// holder of an earlier fixture (the mark leaves with the row on cleanup). A QC_INCOMING Warehouse is never a holder.
const seed = async (name: string, over: { type?: Array<"RAW_MATERIAL" | "FINISH_GOODS">; stock_role?: "QC_INCOMING" | "STANDARD" } = {}) => {
    const type = over.type ?? ["RAW_MATERIAL"];
    const stock_role = over.stock_role ?? "STANDARD";
    const main_kind = stock_role === "STANDARD" ? type[0]! : null;
    if (main_kind) await clearMainWarehouse(main_kind);
    return prisma.warehouse.create({
        data: {
            slug: `${PREFIX}${name.toLowerCase().replaceAll(" ", "-")}`,
            name: `${PREFIX}${name}`,
            type,
            stock_role,
            main_kind,
            updated_by: "qc-destination-warehouses-fixture@test.local",
        },
        select: { slug: true, name: true },
    });
};

const mine = <T extends { slug: string }>(data: T[]): T[] => data.filter((option) => option.slug.startsWith(PREFIX));

const readList = async (path: string, t: string) => {
    const response = await get(path, t);
    expect(response.status).toBe(200);
    return ResponsePurchaseTrackingDestinationWarehouseListSchema.parse((await response.json() as { data: unknown }).data);
};

describe("GET /qc/incoming/destination-warehouses: 401 and 403 (FS01-B1)", () => {
    test("FS01-B1: 401 without a token", async () => {
        expect((await get(ENDPOINT)).status).toBe(401);
    });

    test("FS01-B1: 403 without qc:incoming:receive and qc:incoming:decide, even with the read and create keys", async () => {
        expect((await get(ENDPOINT, tokens.noReceive)).status).toBe(403);
    });

    test("FS01-B1: 403 for a tracking-only token and for a token without keys", async () => {
        expect((await get(ENDPOINT, tokens.trackingOnly)).status).toBe(403);
        expect((await get(ENDPOINT, tokens.none)).status).toBe(403);
    });
});

describe("GET /qc/incoming/destination-warehouses: 200 (FS01-B1, BR14)", () => {
    test("FS01-B1: 200 for a token with qc:incoming:receive only (no tracking key)", async () => {
        await seed("Gudang RM");

        // Keputusan Akhir reads it with qc:incoming:decide (final-decision BR26).
        for (const reader of [tokens.receiveOnly, tokens.decideOnly]) {
            expect(mine(await readList(ENDPOINT, reader))).toEqual([{ slug: `${PREFIX}gudang-rm`, name: `${PREFIX}Gudang RM`, kind: "RM" }]);
        }
    });

    test("FS01-B1: lists the same destinations as the Tandai Tiba lookup, with kind RM or FG", async () => {
        await seed("Gudang RM");
        await seed("Gudang FG", { type: ["FINISH_GOODS"] });
        // Only one QC_INCOMING Warehouse exists (unique index): the shared Q stands in for the one that the list must leave out.
        await ensureQcWarehouse();
        const trackingToken = await token([P.trackingWrite, QC.incomingCreate]);

        const fromQc = await readList(ENDPOINT, tokens.receiveOnly);
        const fromTracking = await readList(TRACKING_ENDPOINT, trackingToken);

        expect(mine(fromQc)).toEqual([
            { slug: `${PREFIX}gudang-fg`, name: `${PREFIX}Gudang FG`, kind: "FG" },
            { slug: `${PREFIX}gudang-rm`, name: `${PREFIX}Gudang RM`, kind: "RM" },
        ]);
        expect(fromQc).toEqual(fromTracking);
    });
});
