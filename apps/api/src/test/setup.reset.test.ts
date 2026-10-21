import { describe, expect, test } from "bun:test";
import prisma from "../config/prisma.js";
import { resetDatabase } from "./setup.js";

describe("resetDatabase", () => {
    test("removes anchor groups and their items before the raw materials they restrict", async () => {
        const anchor = await prisma.rawMaterial.create({
            data: { barcode: "RESET-ANCHOR", slug: "reset-anchor", name: "Reset anchor", is_others: false },
        });
        const member = await prisma.rawMaterial.create({
            data: { barcode: "RESET-MEMBER", slug: "reset-member", name: "Reset member", is_others: false },
        });
        await prisma.rmAnchorGroup.create({
            data: {
                name: "Reset group",
                anchor_unit_label: "lembar",
                units_per_pack: 100,
                stock_per_anchor_unit: 0.5,
                items: {
                    create: [
                        { rm_id: anchor.id, role: "ANCHOR" },
                        { rm_id: member.id, role: "MEMBER", yield_per_anchor_unit: 232 },
                    ],
                },
            },
        });

        await resetDatabase();

        expect(await prisma.rmAnchorGroupItem.count()).toBe(0);
        expect(await prisma.rmAnchorGroup.count()).toBe(0);
        expect(await prisma.rawMaterial.count({ where: { barcode: { startsWith: "RESET-" } } })).toBe(0);
    });
});
