import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../config/prisma.js";
import { registryOwnerOfMissingItem } from "../../../prisma/seed-data/item-sku-registry.js";

// IM1 (dev seed): a SKU kept in item_sku_registry for a cleaned item is not handed to a new item id.

const SKU = "SEEDREG-GONE";
const cleanup = () => prisma.itemSkuRegistry.deleteMany({ where: { sku: SKU } });
beforeEach(cleanup);
afterAll(cleanup);

describe("registryOwnerOfMissingItem", () => {
    test("returns the old item id for a registered SKU, null for a free one", async () => {
        expect(await registryOwnerOfMissingItem(prisma, SKU)).toBeNull();
        await prisma.itemSkuRegistry.create({ data: { sku: SKU, item_id: "old-item-id" } });

        expect(await registryOwnerOfMissingItem(prisma, SKU)).toBe("old-item-id");
    });
});
