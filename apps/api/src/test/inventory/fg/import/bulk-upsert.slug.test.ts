import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { Prisma } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { bulkUpsertFG, type BulkFGRow } from "../../../../modules/application/inventory/fg/import/bulk/bulk.upsert.js";

// D09 (L145): the bulk FG writer reads the taken slugs once for all new code rows, never once per row.
const PREFIX = "BUSLUG-";
const NAME = "Bulk Slug Probe";
const SIZE = 9_731;

async function cleanup(): Promise<void> {
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: PREFIX } } });
}

describe("bulkUpsertFG slug generation", () => {
    beforeEach(cleanup);
    afterEach(cleanup);

    test("gives new code rows with one name distinct slugs from one read of the taken slugs", async () => {
        const size = await prisma.finishGoodSize.upsert({ where: { size: SIZE }, create: { size: SIZE }, update: {} });
        const row = (code: string): BulkFGRow => ({
            slug: null, code, name: NAME, gender: "UNISEX", category_id: null, size_id: size.id, unit_id: null,
            safety_percentage: 100, distribution_percentage: 100, is_others: undefined, z_value: null, lead_time: null,
            updated_by: "buslug.actor@test.local",
        });

        const slugReads: unknown[] = [];
        // A proxy over the transaction client records each FG read that probes slugs (`startsWith`).
        const counting = (tx: Prisma.TransactionClient): Prisma.TransactionClient => new Proxy(tx, {
            get(target, key, receiver) {
                const value: unknown = Reflect.get(target, key, receiver);
                if (key !== "finishGood") return value;
                const delegate = value as Prisma.TransactionClient["finishGood"];
                return new Proxy(delegate, {
                    get(inner, innerKey, innerReceiver) {
                        const member: unknown = Reflect.get(inner, innerKey, innerReceiver);
                        if (innerKey !== "findMany" || typeof member !== "function") return member;
                        return (args: unknown) => {
                            if (JSON.stringify(args).includes("startsWith")) slugReads.push(args);
                            return Reflect.apply(member, inner, [args]);
                        };
                    },
                });
            },
        });
        const result = await prisma.$transaction((tx) =>
            bulkUpsertFG(counting(tx), [row(`${PREFIX}1`), row(`${PREFIX}2`), row(`${PREFIX}3`)], "skip"));

        expect(result.saved.map((saved) => saved.slug).sort()).toEqual(["bulk-slug-probe", "bulk-slug-probe-2", "bulk-slug-probe-3"]);
        expect(slugReads).toHaveLength(1);
    });
});
