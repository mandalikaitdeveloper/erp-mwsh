import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { ResponseItemSchema } from "@erp/shared/item/item.schema";
import { z } from "zod";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import { encryptAccess } from "../../lib/paseto.js";
import { bulkChangeItemPlanPurchase } from "../../modules/application/item/fg/fg-plan-purchase.service.js";
import { archiveTrashedItems } from "../../modules/application/item/retention/item-retention.service.js";
import { createItem, updateItem } from "../../modules/application/item/item.service.js";
import { TEST_STAFF_ID } from "../setup.js";

// qc special-test-required BR1–BR3, AC1–AC4, AB2, AB3: the flag "Wajib uji khusus" on RM and FG items.

const PREFIX = "IST-";
const UNIT = `${PREFIX}UNIT`;
const SIZE = 9951;
const WRITER = "item-special-writer@test.local";
const SEED = "seed@test.local";

const tokens: Record<"rmWrite" | "fgWrite" | "qcOnly", string> = { rmWrite: "", fgWrite: "", qcOnly: "" };
const mint = (perms: string[], email: string) =>
    encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email });
const json = (token: string) => ({ Authorization: `Bearer ${token}`, "Content-Type": "application/json" });
const ItemEnvelope = z.object({ data: ResponseItemSchema });

const rmData = (sku: string, extra: Record<string, unknown> = {}) => ({
    sku, name: `${PREFIX}Botol`, category: `${PREFIX}Botol`, unit: UNIT, ...extra,
});
const fgData = (sku: string, extra: Record<string, unknown> = {}) => ({
    sku, name: `${PREFIX}Parfum`, category: `${PREFIX}Parfum`, unit: UNIT, size: SIZE, gender: "MEN" as const, ...extra,
});
const seedRm = (sku: string, extra: Record<string, unknown> = {}) =>
    createItem({ type: "RM", data: rmData(sku, extra) }, SEED);
const seedFg = (sku: string, extra: Record<string, unknown> = {}) =>
    createItem({ type: "FG", data: fgData(sku, extra) }, SEED);
const stored = (id: string) => prisma.item.findUniqueOrThrow({ where: { id } });

async function cleanup(): Promise<void> {
    await prisma.itemArchive.deleteMany({ where: { sku: { startsWith: PREFIX } } });
    await prisma.finishGoodForecastParam.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    await prisma.item.deleteMany({ where: { sku: { startsWith: PREFIX } } });
    await prisma.itemCategory.deleteMany({ where: { name: { startsWith: PREFIX } } });
    await prisma.unit.deleteMany({ where: { name: UNIT } });
    await prisma.finishGoodSize.deleteMany({ where: { size: SIZE } });
    await prisma.loggingActivity.deleteMany({ where: { email: WRITER } });
}

beforeAll(async () => {
    tokens.rmWrite = await mint(["item:rm:read", "item:rm:write"], WRITER);
    tokens.fgWrite = await mint(["item:fg:read", "item:fg:write", "item:fg:plan-purchase"], WRITER);
    tokens.qcOnly = await mint(["qc:incoming:read", "qc:incoming:decide"], WRITER);
});
beforeEach(cleanup);
afterAll(cleanup);

describe("item special test required: RM (AC1, AC4, AB3)", () => {
    test("AC1 saves the flag on an RM create and returns it", async () => {
        const created = await seedRm(`${PREFIX}RM-1`, { special_test_required: true });

        expect(created.special_test_required).toBe(true);
        expect((await stored(created.id)).special_test_required).toBe(true);
    });

    test("an RM create without the field writes false", async () => {
        const created = await seedRm(`${PREFIX}RM-2`);

        expect(created.special_test_required).toBe(false);
    });

    test("an RM edit without the field keeps the stored value", async () => {
        const rm = await seedRm(`${PREFIX}RM-3`, { special_test_required: true });

        const edited = await updateItem({ type: "RM", id: rm.id, data: { ...rmData("x"), sku: undefined, version: rm.version } as never }, SEED);

        expect(edited.special_test_required).toBe(true);
    });

    test("AC1, AC4 route edit saves the flag and the activity log names the change", async () => {
        const rm = await seedRm(`${PREFIX}RM-4`);
        const { sku: _sku, ...body } = rmData("x");

        const response = await app.request(`/api/app/item/rm/${rm.id}`, {
            method: "PUT",
            headers: json(tokens.rmWrite),
            body: JSON.stringify({ ...body, special_test_required: true, version: rm.version }),
        });

        expect(response.status).toBe(200);
        const parsed = ItemEnvelope.parse(await response.json());
        expect(parsed.data.special_test_required).toBe(true);
        const logs = await prisma.loggingActivity.findMany({ where: { email: WRITER } });
        expect(logs).toHaveLength(1);
        expect(logs[0]?.description).toContain("special_test_required false -> true");
    });

    test("AB3 answers 403 for a QC-only token and changes nothing", async () => {
        const rm = await seedRm(`${PREFIX}RM-5`);
        const { sku: _sku, ...body } = rmData("x");

        const response = await app.request(`/api/app/item/rm/${rm.id}`, {
            method: "PUT",
            headers: json(tokens.qcOnly),
            body: JSON.stringify({ ...body, special_test_required: true, version: rm.version }),
        });

        expect(response.status).toBe(403);
        expect(await stored(rm.id)).toMatchObject({ special_test_required: false, version: 1 });
    });
});

describe("item special test required: FG (AC2, AC3, AB2)", () => {
    test("AC2 refuses true on an FG create without plan_purchase with 422 and writes nothing", async () => {
        await expect(seedFg(`${PREFIX}FG-1`, { special_test_required: true })).rejects.toMatchObject({
            statusCode: 422,
            code: "ITEM_SPECIAL_TEST_NOT_PURCHASABLE",
        });

        expect(await prisma.item.count({ where: { sku: `${PREFIX}FG-1` } })).toBe(0);
    });

    test("AB2 route create refuses the flag on an FG without plan_purchase", async () => {
        const response = await app.request("/api/app/item/fg", {
            method: "POST",
            headers: json(tokens.fgWrite),
            body: JSON.stringify(fgData(`${PREFIX}FG-2`, { special_test_required: true })),
        });

        expect(response.status).toBe(422);
        expect((await response.json()) as { code?: string }).toMatchObject({ code: "ITEM_SPECIAL_TEST_NOT_PURCHASABLE" });
    });

    test("an FG create with plan_purchase holds the flag", async () => {
        const fg = await seedFg(`${PREFIX}FG-3`, { plan_purchase: true, special_test_required: true });

        expect(fg.special_test_required).toBe(true);
        expect(await stored(fg.id)).toMatchObject({ plan_purchase: true, special_test_required: true });
    });

    test("an FG edit that sets the flag without plan_purchase answers 422 and keeps the row", async () => {
        const fg = await seedFg(`${PREFIX}FG-4`);

        await expect(
            updateItem({ type: "FG", id: fg.id, data: { ...fgData("x"), sku: undefined, special_test_required: true, version: fg.version } as never }, SEED),
        ).rejects.toMatchObject({ statusCode: 422, code: "ITEM_SPECIAL_TEST_NOT_PURCHASABLE" });

        expect(await stored(fg.id)).toMatchObject({ special_test_required: false, version: 1 });
    });

    test("AC3 the form turning plan_purchase off clears the flag", async () => {
        const fg = await seedFg(`${PREFIX}FG-5`, { plan_purchase: true, special_test_required: true });

        const edited = await updateItem(
            { type: "FG", id: fg.id, data: { ...fgData("x"), sku: undefined, plan_purchase: false, version: fg.version } as never },
            SEED,
        );

        expect(edited).toMatchObject({ plan_purchase: false, special_test_required: false });
        expect(await stored(fg.id)).toMatchObject({ plan_purchase: false, special_test_required: false });
    });

    test("AC3 the form turning plan_purchase off with the flag sent as true still clears the flag", async () => {
        const fg = await seedFg(`${PREFIX}FG-6`, { plan_purchase: true, special_test_required: true });

        const edited = await updateItem(
            { type: "FG", id: fg.id, data: { ...fgData("x"), sku: undefined, plan_purchase: false, special_test_required: true, version: fg.version } as never },
            SEED,
        );

        expect(edited).toMatchObject({ plan_purchase: false, special_test_required: false });
    });

    test("AC3 the bulk plan-purchase off clears the flag of each row", async () => {
        const one = await seedFg(`${PREFIX}FG-7`, { plan_purchase: true, special_test_required: true });
        const two = await seedFg(`${PREFIX}FG-8`, { plan_purchase: true });

        await bulkChangeItemPlanPurchase("FG", { ids: [one.id, two.id], plan_purchase: false }, SEED);

        expect(await stored(one.id)).toMatchObject({ plan_purchase: false, special_test_required: false });
        expect(await stored(two.id)).toMatchObject({ plan_purchase: false, special_test_required: false });
    });

    test("the bulk plan-purchase on keeps the flag", async () => {
        const fg = await seedFg(`${PREFIX}FG-9`, { plan_purchase: true, special_test_required: true });

        await bulkChangeItemPlanPurchase("FG", { ids: [fg.id], plan_purchase: true }, SEED);

        expect(await stored(fg.id)).toMatchObject({ plan_purchase: true, special_test_required: true });
    });
});

describe("item special test required: retention (data.md §3)", () => {
    test("the archive copies the flag", async () => {
        const rm = await seedRm(`${PREFIX}RM-6`, { special_test_required: true });
        await prisma.item.update({ where: { id: rm.id }, data: { deleted_at: new Date(Date.now() - 100 * 86_400_000) } });

        await archiveTrashedItems(new Date());

        expect(await prisma.itemArchive.findUniqueOrThrow({ where: { id: rm.id } })).toMatchObject({ special_test_required: true });
    });
});

describe("item special test required: security follow-ups (BE-SEC-01, BE-SEC-02)", () => {
    test("BE-SEC-01 the bulk activity text names the SKUs whose flag the action cleared", async () => {
        const flagged = await seedFg(`${PREFIX}FG-L1`, { plan_purchase: true, special_test_required: true });
        const plain = await seedFg(`${PREFIX}FG-L2`, { plan_purchase: true });

        const response = await app.request("/api/app/item/fg/plan-purchase", {
            method: "PATCH",
            headers: json(tokens.fgWrite),
            body: JSON.stringify({ ids: [flagged.id, plain.id], plan_purchase: false }),
        });

        expect(response.status).toBe(200);
        const [log] = await prisma.loggingActivity.findMany({ where: { email: WRITER } });
        expect(log?.description).toContain("Set Rencanakan Pembelian off on 2 FG items");
        expect(log?.description).toContain(`cleared Wajib uji khusus on 1: "${PREFIX}FG-L1"`);
        expect(log?.description).not.toContain(`cleared Wajib uji khusus on 2`);
    });

    test("BE-SEC-02 a check violation of the flag CHECK answers 422 ITEM_SPECIAL_TEST_NOT_PURCHASABLE on edit and create", async () => {
        const fg = await seedFg(`${PREFIX}FG-C1`);
        // A real driver error: a raw write that the service guard does not cover.
        const violation = await prisma.$executeRaw`UPDATE items SET special_test_required = true WHERE id = ${fg.id}`.then(() => null, (error: unknown) => error);
        expect(violation).not.toBeNull();
        // spyOn(prisma, "$transaction") does not intercept the PrismaClient 7 proxy; replace the property in this test only.
        const original = prisma.$transaction;
        prisma.$transaction = (async () => { throw violation; }) as unknown as typeof prisma.$transaction;
        try {
            await expect(
                updateItem({ type: "FG", id: fg.id, data: { ...fgData("x"), sku: undefined, version: fg.version } as never }, SEED),
            ).rejects.toMatchObject({ statusCode: 422, code: "ITEM_SPECIAL_TEST_NOT_PURCHASABLE" });
            await expect(seedRm(`${PREFIX}RM-C2`)).rejects.toMatchObject({ statusCode: 422, code: "ITEM_SPECIAL_TEST_NOT_PURCHASABLE" });
        } finally {
            prisma.$transaction = original;
        }
    });
});
