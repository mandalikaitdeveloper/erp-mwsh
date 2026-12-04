import { afterAll, afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import pg from "pg";
import prisma from "../../config/prisma.js";
import * as warehouseService from "../../modules/application/warehouse/warehouse.service.js";
import type { WarehouseScope } from "../../modules/application/warehouse/warehouse.shared.js";
import { TEST_SUPERADMIN_ID } from "../setup.js";
import { cleanupOpnames, createItemOpnameRow, createPlanRow } from "./stock-opname/fixtures.js";

// S7c2 Warehouse guards (item-stock api.md → Changed responses, Error cases; flow.md → Guards 4 and 5; stock-opname
// flow.md → Guards around ITEM opnames). The Warehouse detail names the one active opname of either domain. A type
// change and a Clean Trash refuse while an opname holds the Warehouse. Each case uses a Warehouse of its own.

const P = "wog-";
const ACTOR = "warehouse-opname-guards@test.local";
const ALL: WarehouseScope = { all: true };
const ACTIVE = ["COUNTING", "COUNTED", "WAITING_APPROVAL"] as const;

let seq = 0;
async function newWarehouse(types: Array<"FINISH_GOODS" | "RAW_MATERIAL"> = ["FINISH_GOODS"]) {
    seq += 1;
    return prisma.warehouse.create({ data: { slug: `${P}w${seq}-${crypto.randomUUID().slice(0, 6)}`, name: `${P}Gudang ${seq}`, type: types, updated_by: ACTOR } });
}

async function cleanup(): Promise<void> {
    await cleanupOpnames(P);
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: P } } });
}

beforeEach(cleanup);
afterEach(cleanup);
afterAll(cleanup);

describe("Warehouse detail active_opname (S7c2)", () => {
    test("names the active ITEM opname with its slug, number, status, and domain", async () => {
        const warehouse = await newWarehouse();
        const opname = await createItemOpnameRow({ warehouseId: warehouse.id, pjId: TEST_SUPERADMIN_ID, status: "COUNTING" });

        const detail = await warehouseService.detail(warehouse.slug, ALL);

        expect(detail.active_opname).toEqual({ slug: opname.slug, document_number: opname.document_number, status: "COUNTING", stock_domain: "ITEM" });
    });

    test("names an active LEGACY opname with stock_domain LEGACY", async () => {
        const warehouse = await newWarehouse();
        const opname = await createPlanRow({ warehouseId: warehouse.id, pjId: TEST_SUPERADMIN_ID, status: "WAITING_APPROVAL" });

        const detail = await warehouseService.detail(warehouse.slug, ALL);

        expect(detail.active_opname).toEqual({ slug: opname.slug, document_number: opname.document_number, status: "WAITING_APPROVAL", stock_domain: "LEGACY" });
    });

    test.each(ACTIVE)("treats %s as active", async (status) => {
        const warehouse = await newWarehouse();
        await createItemOpnameRow({ warehouseId: warehouse.id, pjId: TEST_SUPERADMIN_ID, status });

        expect((await warehouseService.detail(warehouse.slug, ALL)).active_opname?.status).toBe(status);
    });

    test.each(["PLANNED", "POSTED", "CANCELLED"] as const)("answers null for a %s opname only", async (status) => {
        const warehouse = await newWarehouse();
        await createItemOpnameRow({ warehouseId: warehouse.id, pjId: TEST_SUPERADMIN_ID, status });

        expect((await warehouseService.detail(warehouse.slug, ALL)).active_opname).toBeNull();
    });

    test("answers null for a Warehouse without any opname", async () => {
        const warehouse = await newWarehouse();

        expect((await warehouseService.detail(warehouse.slug, ALL)).active_opname).toBeNull();
    });

    test("reads the opname with one query, and the list rows carry no active_opname", async () => {
        const warehouse = await newWarehouse();
        await createItemOpnameRow({ warehouseId: warehouse.id, pjId: TEST_SUPERADMIN_ID, status: "COUNTED" });
        // A pass-through spy on the pg client counts the statements that read the opname table. It mocks nothing.
        const spy = spyOn(pg.Client.prototype, "query");
        spy.mockClear();
        try {
            await warehouseService.detail(warehouse.slug, ALL);
            const texts = spy.mock.calls.map((call) => (typeof call[0] === "string" ? call[0] : (call[0] as { text?: string }).text ?? ""));
            expect(texts.filter((text) => text.includes('"stock_opnames"')).length).toBe(1);
        } finally {
            spy.mockRestore();
        }

        const page = await warehouseService.list({ search: warehouse.name } as Parameters<typeof warehouseService.list>[0], ALL);
        expect(page.items.map((row) => ("active_opname" in row ? row.active_opname : undefined))).toEqual([undefined]);
    });
});

describe("Warehouse type change and an active opname (S7c2, ARC decision 2)", () => {
    test.each(["ITEM", "LEGACY"] as const)("refuses a type change with 409 WAREHOUSE_STOCK_OPNAME_ACTIVE while a %s opname is active", async (domain) => {
        const warehouse = await newWarehouse(["FINISH_GOODS"]);
        if (domain === "ITEM") await createItemOpnameRow({ warehouseId: warehouse.id, pjId: TEST_SUPERADMIN_ID, status: "COUNTING" });
        else await createPlanRow({ warehouseId: warehouse.id, pjId: TEST_SUPERADMIN_ID, status: "COUNTING" });

        await expect(warehouseService.update(warehouse.slug, { type: ["RAW_MATERIAL"] }, ACTOR, ALL)).rejects.toMatchObject({
            statusCode: 409,
            code: "WAREHOUSE_STOCK_OPNAME_ACTIVE",
        });

        expect((await prisma.warehouse.findUniqueOrThrow({ where: { id: warehouse.id } })).type).toEqual(["FINISH_GOODS"]);
    });

    test("refuses adding a type too, because the type set changes", async () => {
        const warehouse = await newWarehouse(["FINISH_GOODS"]);
        await createItemOpnameRow({ warehouseId: warehouse.id, pjId: TEST_SUPERADMIN_ID, status: "COUNTED" });

        await expect(warehouseService.update(warehouse.slug, { type: ["FINISH_GOODS", "RAW_MATERIAL"] }, ACTOR, ALL)).rejects.toMatchObject({
            statusCode: 409,
            code: "WAREHOUSE_STOCK_OPNAME_ACTIVE",
        });
    });

    test("allows a type change after the opname is POSTED or CANCELLED", async () => {
        const warehouse = await newWarehouse(["FINISH_GOODS"]);
        await createItemOpnameRow({ warehouseId: warehouse.id, pjId: TEST_SUPERADMIN_ID, status: "POSTED" });

        const updated = await warehouseService.update(warehouse.slug, { type: ["RAW_MATERIAL"] }, ACTOR, ALL);

        expect(updated.type).toEqual(["RAW_MATERIAL"]);
    });

    test("allows the same type set again and a rename during an active opname", async () => {
        const warehouse = await newWarehouse(["FINISH_GOODS"]);
        await createItemOpnameRow({ warehouseId: warehouse.id, pjId: TEST_SUPERADMIN_ID, status: "COUNTING" });

        const same = await warehouseService.update(warehouse.slug, { type: ["FINISH_GOODS"], name: `${P}Renamed` }, ACTOR, ALL);

        expect(same.name).toBe(`${P}Renamed`);
        expect(same.type).toEqual(["FINISH_GOODS"]);
    });
});

describe("Warehouse Clean Trash and an opname header (S7c2)", () => {
    test.each(["ITEM", "LEGACY"] as const)("refuses with 409 WAREHOUSE_REFERENCED when a trashed Warehouse has a %s opname header, and deletes nothing", async (domain) => {
        const referenced = await newWarehouse();
        const free = await newWarehouse();
        if (domain === "ITEM") await createItemOpnameRow({ warehouseId: referenced.id, pjId: TEST_SUPERADMIN_ID, status: "POSTED" });
        else await createPlanRow({ warehouseId: referenced.id, pjId: TEST_SUPERADMIN_ID, status: "CANCELLED" });
        await warehouseService.softDelete(referenced.slug, ACTOR, ALL);
        await warehouseService.softDelete(free.slug, ACTOR, ALL);

        // The foreign key backstop already gives this code with a generic text. The precheck names the Warehouse.
        await expect(warehouseService.clean(ACTOR)).rejects.toMatchObject({
            statusCode: 409,
            code: "WAREHOUSE_REFERENCED",
            message: `Gudang masih direferensikan stock opname: ${referenced.slug}`,
        });

        expect(await prisma.warehouse.count({ where: { id: { in: [referenced.id, free.id] } } })).toBe(2);
    });

    test("the next clean passes after the referenced Warehouse leaves Trash: the batch continues", async () => {
        const referenced = await newWarehouse();
        const free = await newWarehouse();
        await createItemOpnameRow({ warehouseId: referenced.id, pjId: TEST_SUPERADMIN_ID, status: "POSTED" });
        await warehouseService.softDelete(referenced.slug, ACTOR, ALL);
        await warehouseService.softDelete(free.slug, ACTOR, ALL);
        await expect(warehouseService.clean(ACTOR)).rejects.toMatchObject({ code: "WAREHOUSE_REFERENCED" });
        await warehouseService.restore(referenced.slug, ACTOR, ALL);

        const result = await warehouseService.clean(ACTOR);

        expect(result.deleted).toBeGreaterThanOrEqual(1);
        expect(await prisma.warehouse.count({ where: { id: free.id } })).toBe(0);
        expect(await prisma.warehouse.count({ where: { id: referenced.id } })).toBe(1);
    });

    test("a trashed Warehouse without an opname header is deleted", async () => {
        const warehouse = await newWarehouse();
        await warehouseService.softDelete(warehouse.slug, ACTOR, ALL);

        const result = await warehouseService.clean(ACTOR);

        expect(result.deleted).toBeGreaterThanOrEqual(1);
        expect(await prisma.warehouse.count({ where: { id: warehouse.id } })).toBe(0);
    });
});
