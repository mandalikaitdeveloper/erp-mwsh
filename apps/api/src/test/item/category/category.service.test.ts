import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import {
    findOrCreateItemCategory,
    listItemCategories,
} from "../../../modules/application/item/category/category.service.js";

const PREFIX = "ICS-";

async function cleanup(): Promise<void> {
    await prisma.itemCategory.deleteMany({ where: { name: { startsWith: PREFIX } } });
}

beforeEach(cleanup);
afterEach(cleanup);

describe("item category service", () => {
    test("lists categories by name and filters by a case-insensitive search", async () => {
        await prisma.itemCategory.createMany({
            data: [
                { name: `${PREFIX}Botol`, slug: "ics-botol" },
                { name: `${PREFIX}Aroma`, slug: "ics-aroma" },
                { name: `${PREFIX}Dus`, slug: "ics-dus" },
            ],
        });

        const all = await listItemCategories({ search: PREFIX.toLowerCase(), take: 25 });
        const filtered = await listItemCategories({ search: "ICS-BOT", take: 25 });

        expect(all.map((row) => row.name)).toEqual([`${PREFIX}Aroma`, `${PREFIX}Botol`, `${PREFIX}Dus`]);
        expect(all[0]).toEqual({ id: expect.any(Number), slug: "ics-aroma", name: `${PREFIX}Aroma` });
        expect(filtered.map((row) => row.name)).toEqual([`${PREFIX}Botol`]);
    });

    test("bounds the result with take and defaults to 25 rows", async () => {
        await prisma.itemCategory.createMany({
            data: Array.from({ length: 30 }, (_, index) => ({
                name: `${PREFIX}Row${String(index).padStart(2, "0")}`,
                slug: `ics-row${String(index).padStart(2, "0")}`,
            })),
        });

        const two = await listItemCategories({ search: PREFIX, take: 2 });
        const byDefault = await listItemCategories({ search: PREFIX });

        expect(two.map((row) => row.name)).toEqual([`${PREFIX}Row00`, `${PREFIX}Row01`]);
        expect(byDefault).toHaveLength(25);
    });

    test("creates a missing category with a normalized slug and returns the same row for the same name", async () => {
        const first = await prisma.$transaction((tx) => findOrCreateItemCategory(tx, `${PREFIX}Botol Kaca`));
        const second = await prisma.$transaction((tx) => findOrCreateItemCategory(tx, `${PREFIX}Botol Kaca`));

        expect(first.id).toBe(second.id);
        const rows = await prisma.itemCategory.findMany({ where: { name: { startsWith: PREFIX } } });
        expect(rows).toEqual([{ id: first.id, slug: "ics-botol-kaca", name: `${PREFIX}Botol Kaca` }]);
    });

    test("reuses the category that differs only in letter case", async () => {
        const first = await prisma.$transaction((tx) => findOrCreateItemCategory(tx, `${PREFIX}Dus`));
        const second = await prisma.$transaction((tx) => findOrCreateItemCategory(tx, `${PREFIX}DUS`));

        expect(second.id).toBe(first.id);
        expect(await prisma.itemCategory.count({ where: { name: { startsWith: PREFIX } } })).toBe(1);
    });

    test("parallel find-or-create of one name gives one row and one id", async () => {
        const results = await Promise.all(
            Array.from({ length: 8 }, () =>
                prisma.$transaction((tx) => findOrCreateItemCategory(tx, `${PREFIX}Parallel`)),
            ),
        );

        expect(new Set(results.map((row) => row.id)).size).toBe(1);
        expect(await prisma.itemCategory.count({ where: { name: { startsWith: PREFIX } } })).toBe(1);
    });
});
