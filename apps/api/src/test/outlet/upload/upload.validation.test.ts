import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import prisma from "../../../config/prisma.js";
import { BadRequestError, PayloadTooLargeError } from "../../../lib/errors.js";
import { OUTLET_UPLOAD_MAX_FILE_BYTES, OUTLET_UPLOAD_MAX_ROWS } from "../../../modules/application/outlet/upload/upload.schema.js";
import { prepareUpload } from "../../../modules/application/outlet/upload/upload.service.js";

const PREFIX = "UPV-";
const OUT_A = `${PREFIX}OUT-A`;
const OUT_B = `${PREFIX}OUT-B`;
const OUT_DEL = `${PREFIX}OUT-DEL`;
const FG_A = `${PREFIX}FG-A`;
const FG_B = `${PREFIX}FG-B`;
const FG_DEL = `${PREFIX}FG-DEL`;

const fileOf = (value: unknown, name = "sales.json"): File =>
    new File([JSON.stringify(value)], name, { type: "application/json" });

const validRow = (over: Record<string, unknown> = {}) => ({
    outlet_code: OUT_A,
    product_code: FG_A,
    date: "2026-04-07",
    quantity: 1,
    ...over,
});

const FG_LEGACY = `${PREFIX}FG-LEGACY`;
const RM_A = `${PREFIX}RM-A`;
const REF = "upv-ref";

async function cleanup() {
    await prisma.outlet.deleteMany({ where: { code: { startsWith: PREFIX } } });
    await prisma.item.deleteMany({ where: { sku: { startsWith: PREFIX } } });
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: PREFIX } } });
    await prisma.itemCategory.deleteMany({ where: { slug: REF } });
    await prisma.unit.deleteMany({ where: { slug: REF } });
    await prisma.finishGoodSize.deleteMany({ where: { size: 9941 } });
}

// S10 BR1: the product code of an upload row is the SKU of an FG item that is not in Trash.
async function seedItems() {
    const [category, unit, size] = await Promise.all([
        prisma.itemCategory.upsert({ where: { slug: REF }, update: {}, create: { slug: REF, name: "UPV REF" } }),
        prisma.unit.upsert({ where: { slug: REF }, update: {}, create: { slug: REF, name: "UPV REF UNIT" } }),
        prisma.finishGoodSize.upsert({ where: { size: 9941 }, update: {}, create: { size: 9941 } }),
    ]);
    const base = { category_id: category.id, unit_id: unit.id, updated_by: PREFIX };
    const fg = (sku: string, extra: object = {}) => ({ ...base, sku, type: "FG" as const, name: `Upload ${sku}`, size_id: size.id, gender: "WOMEN" as const, ...extra });
    await prisma.item.createMany({ data: [
        fg(FG_A),
        fg(FG_B, { status: "DISCONTINUE" }),
        fg(FG_DEL, { deleted_at: new Date() }),
        { ...base, sku: RM_A, type: "RM" as const, name: "Upload RM" },
    ] });
}

beforeAll(async () => {
    await cleanup();
    await prisma.outlet.create({ data: { code: OUT_A, slug: "upv-out-a", name: "Upload Outlet A" } });
    await prisma.outlet.create({ data: { code: OUT_B, slug: "upv-out-b", name: "Upload Outlet B" } });
    await prisma.outlet.create({
        data: { code: OUT_DEL, slug: "upv-out-del", name: "Upload Outlet Deleted", deleted_at: new Date() },
    });
    await seedItems();
    // A legacy finish_goods row without an item must not count as a product.
    await prisma.finishGood.create({ data: { code: FG_LEGACY, slug: "upv-fg-legacy", name: "Upload FG Legacy" } });
});

afterAll(cleanup);

describe("prepareUpload structural validation", () => {
    test("rejects malformed JSON, non-array root, empty and primitive roots", async () => {
        await expect(prepareUpload("SALES", new File(["{not json"], "bad.json"))).rejects.toThrow(BadRequestError);
        await expect(prepareUpload("SALES", fileOf(42))).rejects.toThrow(BadRequestError);
        await expect(prepareUpload("SALES", fileOf({ outlet_code: OUT_A }))).rejects.toThrow(BadRequestError);
        await expect(prepareUpload("SALES", fileOf([]))).rejects.toThrow(BadRequestError);
    });

    test("enforces file and row limits before parsing rows", async () => {
        const oversized = new File([new Uint8Array(OUTLET_UPLOAD_MAX_FILE_BYTES + 1)], "big.json");
        await expect(prepareUpload("SALES", oversized)).rejects.toThrow(PayloadTooLargeError);

        const many = Array.from({ length: OUTLET_UPLOAD_MAX_ROWS + 1 }, () => validRow());
        await expect(prepareUpload("SALES", fileOf(many))).rejects.toThrow(PayloadTooLargeError);
    });

    test("accepts zero quantity and rejects string/null/boolean/negative quantity with source row_number", async () => {
        const prepared = await prepareUpload("SALES", fileOf([
            validRow({ quantity: 0 }),
            validRow({ quantity: "1" }),
            validRow({ quantity: null }),
            validRow({ quantity: -3 }),
        ]));
        expect(prepared.summary.valid_rows).toBe(1);
        expect(prepared.summary.total_rows).toBe(4);
        expect(prepared.invalid.map((row) => row.row_number)).toEqual([2, 3, 4]);
    });

    test("detects mixed periods from valid calendar dates even when the other fields are invalid", async () => {
        await expect(prepareUpload("SALES", fileOf([
            validRow({ date: "2026-04-07", quantity: "x" }),
            validRow({ date: "2026-05-07", quantity: 1 }),
        ]))).rejects.toThrow(BadRequestError);
    });

    test("rejects a file with no valid calendar date (impossible date only)", async () => {
        await expect(prepareUpload("SALES", fileOf([validRow({ date: "2026-02-30" })]))).rejects.toThrow(BadRequestError);
        await expect(prepareUpload("SALES", fileOf([validRow({ date: "1999-12-31" })]))).rejects.toThrow(BadRequestError);
    });

    test("strips legacy extras from the active rows", async () => {
        const prepared = await prepareUpload("SALES", fileOf([
            validRow({ product_id: 42, outlet_id: null, errors: [], name: "extra" }),
        ]));
        expect(prepared.rows).toEqual([{ outlet_code: OUT_A, product_code: FG_A, date: "2026-04-07", quantity: 1 }]);
    });

    test("merges duplicate valid rows by summing quantity", async () => {
        const prepared = await prepareUpload("SALES", fileOf([
            validRow({ date: "2026-04-01", quantity: 2 }),
            validRow({ date: "2026-04-01", quantity: 3 }),
            validRow({ date: "2026-04-02", quantity: 1 }),
        ]));
        expect(prepared.rows).toHaveLength(2);
        expect(prepared.rows[0]).toEqual({ outlet_code: OUT_A, product_code: FG_A, date: "2026-04-01", quantity: 5 });
        expect(prepared.summary.valid_rows).toBe(3);
        expect(prepared.summary.stored_rows).toBe(2);
    });

    test("rejects an aggregate that overflows to Infinity", async () => {
        await expect(prepareUpload("SALES", fileOf([
            validRow({ date: "2026-04-01", quantity: 1.7e308 }),
            validRow({ date: "2026-04-01", quantity: 1.7e308 }),
        ]))).rejects.toThrow(BadRequestError);
    });

    test("marks rows with missing or soft-deleted master codes as invalid", async () => {
        const prepared = await prepareUpload("SALES", fileOf([
            validRow({ outlet_code: OUT_A, product_code: FG_A }),
            validRow({ outlet_code: `${PREFIX}MISSING`, product_code: FG_A }),
            validRow({ outlet_code: OUT_A, product_code: `${PREFIX}MISSING` }),
            validRow({ outlet_code: OUT_DEL, product_code: FG_A }),
            validRow({ outlet_code: OUT_A, product_code: FG_DEL }),
        ]));
        expect(prepared.summary.valid_rows).toBe(1);
        expect(prepared.invalid).toHaveLength(4);
        expect(prepared.invalid[0]!.reasons.join(" ")).toContain(`${PREFIX}MISSING`);
        expect(prepared.invalid.map((row) => row.row_number)).toEqual([2, 3, 4, 5]);
    });

    test("AC1: accepts a DISCONTINUE FG item whose SKU equals the product code", async () => {
        const prepared = await prepareUpload("SALES", fileOf([validRow({ outlet_code: OUT_A, product_code: FG_B })]));
        expect(prepared.summary.valid_rows).toBe(1);
        expect(prepared.invalid).toHaveLength(0);
    });

    test("AC2: a finish_goods row without an item is invalid", async () => {
        const prepared = await prepareUpload("BARDAT", fileOf([
            validRow({ product_code: FG_A }),
            validRow({ product_code: FG_LEGACY, date: "2026-04-02" }),
        ], "bardat.json"));
        expect(prepared.summary.valid_rows).toBe(1);
        expect(prepared.invalid.map((row) => row.reasons)).toEqual([[`Produk '${FG_LEGACY}' tidak ditemukan`]]);
    });

    test("AC3: an RM item SKU and an FG item in Trash are invalid", async () => {
        const prepared = await prepareUpload("SALES", fileOf([
            validRow({ product_code: FG_A }),
            validRow({ product_code: RM_A, date: "2026-04-02" }),
            validRow({ product_code: FG_DEL, date: "2026-04-03" }),
        ]));
        expect(prepared.summary.valid_rows).toBe(1);
        expect(prepared.invalid.map((row) => row.reasons)).toEqual([
            [`Produk '${RM_A}' tidak ditemukan`], [`Produk '${FG_DEL}' tidak ditemukan`],
        ]);
    });

    test("D09: looks up many distinct codes in batches of 1000, not one query per code", async () => {
        const codes = Array.from({ length: 2500 }, (_, index) => `${PREFIX}BULK-${index}`);
        // The delegate keeps `findMany` as a plain property, so a wrapper counts the calls that the service makes.
        const delegate = prisma.item as unknown as { findMany: (...args: unknown[]) => unknown };
        const original = delegate.findMany;
        let calls = 0;
        delegate.findMany = (...args) => { calls += 1; return original.apply(delegate, args); };
        try {
            const prepared = await prepareUpload("SALES", fileOf([
                validRow({ product_code: FG_A }),
                ...codes.map((code) => validRow({ product_code: code })),
            ]));
            expect(prepared.summary.valid_rows).toBe(1);
            expect(prepared.invalid).toHaveLength(2500);
            expect(calls).toBe(3);
        } finally {
            delegate.findMany = original;
        }
    });

    test("summarizes counts, totals, filename and output hash over the compact rows", async () => {
        const prepared = await prepareUpload("BARDAT", fileOf([
            validRow({ outlet_code: OUT_A, product_code: FG_A, quantity: 2 }),
            validRow({ outlet_code: OUT_B, product_code: FG_B, quantity: 3, date: "2026-04-08" }),
        ], "bardat-april.json"));
        expect(prepared.kind).toBe("BARDAT");
        expect(prepared.month).toBe(4);
        expect(prepared.year).toBe(2026);
        expect(prepared.original_filename).toBe("bardat-april.json");
        expect(prepared.summary).toEqual({
            total_rows: 2, valid_rows: 2, invalid_rows: 0, stored_rows: 2,
            outlet_count: 2, product_count: 2, total_quantity: 5,
        });
        const expected = createHash("sha256").update(JSON.stringify(prepared.rows)).digest("hex");
        expect(prepared.output_hash).toBe(expected);
    });

    test("all-invalid upload is rejected without producing rows", async () => {
        await expect(prepareUpload("SALES", fileOf([
            validRow({ quantity: "x" }),
            validRow({ quantity: null }),
        ]))).rejects.toThrow(BadRequestError);
    });
});
