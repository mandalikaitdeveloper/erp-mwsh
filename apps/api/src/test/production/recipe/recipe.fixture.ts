import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { createItem } from "../../../modules/application/item/shared/item.shared.js";
import { TEST_STAFF_ID } from "../../setup.js";

// Shared fixtures of the recipe route and race tests (docs/modules/production/recipe). Real
// Postgres and real routes (T02). The fixture writes setup rows directly; the routes under test
// write the recipe.

export const RECIPE_URL = "/api/app/production/recipe";
export const PREFIX = "PRD-";
const UNIT = `${PREFIX}UNIT`;
const CATEGORY = `${PREFIX}Parfum`;
const SIZE = 9961;
const SEED_EMAIL = "prd-seed@test.local";
export const WRITER_EMAIL = "prd-recipe-writer@test.local";
export const READ_PERMS = ["production:recipe:read"];
export const WRITE_PERMS = ["production:recipe:read", "production:recipe:write"];

export type Fixture = { id: string; version: number };

export const mint = (perms: string[], email = WRITER_EMAIL): Promise<string> =>
    encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email });

export const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
const jsonHeaders = (token: string) => ({ ...bearer(token), "Content-Type": "application/json" });

export async function seedFg(sku: string): Promise<Fixture> {
    const created = await createItem({
        type: "FG",
        data: { sku, name: `${sku} uji`, category: CATEGORY, unit: UNIT, size: SIZE, gender: "WOMEN" },
    }, SEED_EMAIL);
    return { id: created.id, version: created.version };
}

export async function seedRm(sku: string): Promise<Fixture> {
    const created = await createItem({
        type: "RM",
        data: { sku, name: `${sku} uji`, category: `${PREFIX}Botol`, unit: UNIT },
    }, SEED_EMAIL);
    return { id: created.id, version: created.version };
}

// The fixture sets the flags and the status directly; the item write paths are not under test here.
export const setItem = (id: string, data: { status?: "ACTIVE" | "DISCONTINUE" | "NEW_LAUNCHING"; plan_purchase?: boolean; is_others?: boolean; deleted_at?: Date | null }) =>
    prisma.item.update({ where: { id }, data });

export async function seedRecipe(itemId: string, lines: Array<{ component_item_id: string; quantity: number; use_size_calc?: boolean }>): Promise<void> {
    await prisma.productionRecipe.create({
        data: {
            item_id: itemId,
            item_type: "FG",
            created_by: SEED_EMAIL,
            lines: { create: lines.map((line) => ({ ...line, use_size_calc: line.use_size_calc ?? false })) },
        },
    });
}

export const lineOf = (component_item_id: string, quantity: number, use_size_calc?: boolean) => ({
    component_item_id,
    quantity,
    ...(use_size_calc === undefined ? {} : { use_size_calc }),
});

export const saveBody = (version: number, items: unknown[], description?: string) => ({
    version,
    ...(description === undefined ? {} : { description }),
    items,
});

export const saveRecipe = (token: string, itemId: string, body: unknown) =>
    app.request(`${RECIPE_URL}/${itemId}`, { method: "PUT", headers: jsonHeaders(token), body: JSON.stringify(body) });

export const deleteRecipe = (token: string, itemId: string) =>
    app.request(`${RECIPE_URL}/${itemId}`, { method: "DELETE", headers: bearer(token) });

export const storedLines = (itemId: string) =>
    prisma.productionRecipeLine.findMany({ where: { recipe_item_id: itemId }, orderBy: { id: "asc" } });

export const storedRecipeCount = (itemId: string) =>
    prisma.productionRecipe.count({ where: { item_id: itemId } });

export const writerActivity = (activity: "CREATE" | "UPDATE" | "DELETE") =>
    prisma.loggingActivity.findMany({ where: { email: WRITER_EMAIL, activity } });

export async function cleanup(): Promise<void> {
    // Lines go before the recipes and the recipes before the items (Restrict FKs, L144).
    await prisma.productionRecipeLine.deleteMany({
        where: { OR: [{ recipe: { item: { sku: { startsWith: PREFIX } } } }, { component: { sku: { startsWith: PREFIX } } }] },
    });
    await prisma.productionRecipe.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    await prisma.item.deleteMany({ where: { sku: { startsWith: PREFIX } } });
    await prisma.itemCategory.deleteMany({ where: { name: { startsWith: PREFIX } } });
    await prisma.unit.deleteMany({ where: { name: UNIT } });
    await prisma.finishGoodSize.deleteMany({ where: { size: SIZE } });
    await prisma.loggingActivity.deleteMany({ where: { email: { startsWith: "prd-" } } });
}
