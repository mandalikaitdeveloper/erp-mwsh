import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { checkLegacyConditionDocuments, checkPreconditions } from "../../../../scripts/item-migration/preconditions.js";
import { ITEM_KEY_TABLES } from "../../../../scripts/item-migration/item-key-tables.js";
import {
    cleanupLegacyFixtures, createChannel, createFg, createFgStock, createItemForecast, createItemIssuanceRow, createItemMovement, createItemRecipe,
    createItemRow, createItemSupplierRow, createLegacyOpname, createLegacyTransfer, createPair, createRm, createRmStock, createSupplier,
    createWarehouse, cutoverMonthDate,
} from "./legacy-fixture.js";

beforeEach(cleanupLegacyFixtures);
afterEach(cleanupLegacyFixtures);

const messages = async () => (await checkPreconditions(prisma)).map((refusal) => refusal.message);

describe("checkPreconditions: clean database", () => {
    test("a database with legacy rows and no item row has no refusal", async () => {
        const { fg } = await createPair("A30-GOR");
        await createFgStock(fg.id, await createWarehouse(), 40, await cutoverMonthDate());

        expect(await checkPreconditions(prisma)).toEqual([]);
    });
});

describe("checkPreconditions: BR12 item-world tables (AC20)", () => {
    test("AC20: one item refuses with 'Tabel item sudah berisi'", async () => {
        await createItemRow({ sku: "ITEM-1" });

        expect(await messages()).toEqual(["Tabel item sudah berisi: items"]);
    });

    test("item_stock_movements", async () => {
        const item = await createItemRow({ sku: "ITEM-M" });
        await createItemMovement(item.id, "RM", await createWarehouse());

        expect(await messages()).toEqual(["Tabel item sudah berisi: items", "Tabel item sudah berisi: item_stock_movements"]);
    });

    test("item_issuances", async () => {
        const item = await createItemRow({ sku: "ITEM-I" });
        await createItemIssuanceRow(item.id, "RM", await createChannel("IMIG-CH"));

        expect(await messages()).toContain("Tabel item sudah berisi: item_issuances");
    });

    test("production_recipes", async () => {
        const item = await createItemRow({ sku: "ITEM-R", type: "FG" });
        await createItemRecipe(item.id);

        expect(await messages()).toContain("Tabel item sudah berisi: production_recipes");
    });

    test("item_suppliers", async () => {
        const item = await createItemRow({ sku: "ITEM-S" });
        await createItemSupplierRow(item.id, await createSupplier("IMIG-S1"));

        expect(await messages()).toContain("Tabel item sudah berisi: item_suppliers");
    });

    test("an ADR 0029 row with item_id set (forecasts)", async () => {
        const item = await createItemRow({ sku: "ITEM-F", type: "FG" });
        await createItemForecast(item.id);

        expect(await messages()).toContain("Tabel item sudah berisi: forecasts");
    });

    test("the ADR 0029 list holds 24 tables and each has an item_id column", async () => {
        const columns = await prisma.$queryRaw<Array<{ table_name: string }>>`
            SELECT table_name FROM information_schema.columns
            WHERE table_schema = 'public' AND column_name = 'item_id' AND table_name = ANY(${[...ITEM_KEY_TABLES]}::text[])`;

        expect(ITEM_KEY_TABLES).toHaveLength(24);
        expect(columns.map((column) => column.table_name).sort()).toEqual([...ITEM_KEY_TABLES].sort());
    });
});

describe("checkPreconditions: BR12 open legacy documents (AC21)", () => {
    test("AC21: a legacy transfer that is not final is refused with its number", async () => {
        const [a, b] = [await createWarehouse(), await createWarehouse()];
        await createLegacyTransfer("IN_TRANSIT", "IMIG-TR-0001", [a, b]);

        expect(await messages()).toEqual(["Transfer lama masih terbuka: IMIG-TR-0001"]);
    });

    test("a COMPLETED or CANCELLED legacy transfer is final", async () => {
        const [a, b] = [await createWarehouse(), await createWarehouse()];
        await createLegacyTransfer("COMPLETED", "IMIG-TR-0002", [a, b]);
        await createLegacyTransfer("CANCELLED", "IMIG-TR-0003", [a, b]);

        expect(await messages()).toEqual([]);
    });

    test("a LEGACY opname that is not POSTED or CANCELLED is refused with its number", async () => {
        const warehouse = await createWarehouse();
        await createLegacyOpname("COUNTING", "IMIG-OP-0001", warehouse);

        expect(await messages()).toEqual(["Opname lama masih terbuka: IMIG-OP-0001"]);
    });

    test("a POSTED or CANCELLED LEGACY opname is final", async () => {
        const warehouse = await createWarehouse();
        await createLegacyOpname("POSTED", "IMIG-OP-0002", warehouse);
        await createLegacyOpname("CANCELLED", "IMIG-OP-0003", warehouse);

        expect(await messages()).toEqual([]);
    });

    test("an open legacy condition document is refused with its number", async () => {
        // The enum ConditionDocumentStatus holds only the final values POSTED and REVERSED, so no real row can be open
        // (a constraint is never changed by hand, L214). A stub of the query proves the refusal text.
        const stub = { $queryRaw: async () => [{ document_number: "IMIG-CD-0001" }] };

        expect(await checkLegacyConditionDocuments(stub as never)).toEqual([
            { kind: "CONDITION_DOCUMENT_OPEN", message: "Dokumen kondisi lama masih terbuka: IMIG-CD-0001" },
        ]);
    });

    test("no legacy condition document is open in a database without one", async () => {
        expect(await checkLegacyConditionDocuments(prisma)).toEqual([]);
    });
});

describe("checkPreconditions: BR9 negative balance in the cutover month", () => {
    test("a negative GOOD FG balance is refused with SKU, location, and condition", async () => {
        const fg = await createFg({ code: "BTL-30" });
        const warehouse = await createWarehouse();
        await createFgStock(fg.id, warehouse, -5, await cutoverMonthDate());

        expect(await messages()).toEqual([`Saldo negatif: BTL-30 ${warehouse} GOOD`]);
    });

    test("rm_stocks holds no negative balance (CHECK rm_stocks_qty_nonnegative_check), so only fg_stocks can refuse", async () => {
        const rm = await createRm({ barcode: "RM-NEG" });

        await expect(createRmStock(rm.id, await createWarehouse(), -1, await cutoverMonthDate())).rejects.toThrow();
    });

    test("a negative balance in an older month, and a zero or positive balance, are no refusal", async () => {
        const fg = await createFg({ code: "GOR-30" });
        const warehouse = await createWarehouse();
        const current = await cutoverMonthDate();
        const previous = new Date(Date.UTC(current.getUTCFullYear(), current.getUTCMonth() - 1, 1));
        await createFgStock(fg.id, warehouse, -9, previous);
        await createFgStock(fg.id, warehouse, 0, current);
        const rm = await createRm({ barcode: "RM-OK" });
        await createRmStock(rm.id, warehouse, 4, current);

        expect(await messages()).toEqual([]);
    });
});
