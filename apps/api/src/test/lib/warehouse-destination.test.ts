import { afterEach, describe, expect, test } from "bun:test";
import prisma from "../../config/prisma.js";
import { findMainWarehouse, mainWarehouseDestinationKind, warehouseDestinationKind } from "../../lib/warehouse-destination.js";
import { setMainWarehouse } from "../fixtures/main-warehouse.js";

const PREFIX = "wdh-";

describe("mainWarehouseDestinationKind (BR13: kind comes from main_kind)", () => {
    test("RAW_MATERIAL maps to RM and FINISH_GOODS to FG", () => {
        expect(mainWarehouseDestinationKind("RAW_MATERIAL")).toBe("RM");
        expect(mainWarehouseDestinationKind("FINISH_GOODS")).toBe("FG");
    });
});

describe("findMainWarehouse (N4 holder reader)", () => {
    const holderRow = { id: "w1", slug: "w1", name: "W1", type: ["RAW_MATERIAL"], stock_role: "STANDARD", deleted_at: null, main_kind: "RAW_MATERIAL" };

    // A fake client: `$queryRaw` answers the queued results in order and counts its calls.
    const fakeDb = (results: unknown[][]) => {
        const calls: string[] = [];
        const db = {
            $queryRaw: async (strings: TemplateStringsArray) => {
                calls.push(strings.join("?"));
                return results.shift() ?? [];
            },
            warehouse: { findFirst: async () => null },
        };
        return { db: db as unknown as Parameters<typeof findMainWarehouse>[0], calls };
    };

    test("with the lock: one FOR SHARE read when the holder exists", async () => {
        const { db, calls } = fakeDb([[holderRow]]);
        const found = await findMainWarehouse(db, "RAW_MATERIAL", { lock: "share" });
        expect(found?.slug).toBe("w1");
        expect(calls).toHaveLength(1);
        expect(calls[0]).toContain("FOR SHARE");
    });

    test("with the lock: an empty first read is read once more and returns the new holder", async () => {
        const { db, calls } = fakeDb([[], [holderRow]]);
        const found = await findMainWarehouse(db, "RAW_MATERIAL", { lock: "share" });
        expect(found?.slug).toBe("w1");
        expect(calls).toHaveLength(2);
    });

    test("with the lock: two empty reads return null (no third read)", async () => {
        const { db, calls } = fakeDb([[], []]);
        expect(await findMainWarehouse(db, "RAW_MATERIAL", { lock: "share" })).toBeNull();
        expect(calls).toHaveLength(2);
    });

    describe("against Postgres", () => {
        afterEach(async () => {
            await prisma.warehouse.deleteMany({ where: { slug: { startsWith: PREFIX } } });
        });

        test("without the lock: reads the holder of one type, and null when no row holds the mark", async () => {
            const w = await prisma.warehouse.create({ data: { slug: `${PREFIX}rm`, name: `${PREFIX}RM`, type: ["RAW_MATERIAL"], stock_role: "STANDARD" } });
            await prisma.warehouse.updateMany({ where: { main_kind: "RAW_MATERIAL" }, data: { main_kind: null } });
            expect(await findMainWarehouse(prisma, "RAW_MATERIAL")).toBeNull();

            await setMainWarehouse("RAW_MATERIAL", w.id);

            expect((await findMainWarehouse(prisma, "RAW_MATERIAL"))?.id).toBe(w.id);
            expect(await findMainWarehouse(prisma, "FINISH_GOODS")).toBeNull();
        });

        test("with the lock: reads the holder inside a transaction", async () => {
            const w = await prisma.warehouse.create({ data: { slug: `${PREFIX}fg`, name: `${PREFIX}FG`, type: ["FINISH_GOODS"], stock_role: "STANDARD" } });
            await setMainWarehouse("FINISH_GOODS", w.id);

            const found = await prisma.$transaction((tx) => findMainWarehouse(tx, "FINISH_GOODS", { lock: "share" }));

            expect(found).toMatchObject({ id: w.id, slug: w.slug, main_kind: "FINISH_GOODS" });
            await prisma.warehouse.update({ where: { id: w.id }, data: { main_kind: null } });
        });
    });
});

describe("warehouseDestinationKind (README BR1)", () => {
    const row = (type: Array<"RAW_MATERIAL" | "FINISH_GOODS">, stock_role: "STANDARD" | "QC_INCOMING" = "STANDARD", deleted = false) =>
        ({ type, stock_role, deleted_at: deleted ? new Date() : null });

    test("a STANDARD RAW_MATERIAL warehouse is RM, also when it is FINISH_GOODS too", () => {
        expect(warehouseDestinationKind(row(["RAW_MATERIAL"]))).toBe("RM");
        expect(warehouseDestinationKind(row(["RAW_MATERIAL", "FINISH_GOODS"]))).toBe("RM");
    });

    test("a STANDARD warehouse that is FINISH_GOODS only is FG", () => {
        expect(warehouseDestinationKind(row(["FINISH_GOODS"]))).toBe("FG");
    });

    test("a QC warehouse, a deleted warehouse, or no type is not a destination", () => {
        expect(warehouseDestinationKind(row(["RAW_MATERIAL"], "QC_INCOMING"))).toBeNull();
        expect(warehouseDestinationKind(row(["FINISH_GOODS"], "STANDARD", true))).toBeNull();
        expect(warehouseDestinationKind(row([]))).toBeNull();
    });
});
