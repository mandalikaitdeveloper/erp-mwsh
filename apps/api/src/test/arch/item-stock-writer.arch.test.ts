import { expect, test } from "bun:test";
import { Glob } from "bun";

// SOP 11 (plan N8): only lib/item-stock-ledger.ts writes item_stock_balances and item_stock_movements.
// Reads stay open to the module services. The scan covers src/ and skips the tests.
const OWNER = "src/lib/item-stock-ledger.ts";
// The table name with an optional schema qualifier and optional quotes: public.item_stock_balances, "item_stock_movements".
const TABLE = String.raw`(?:"?public"?\s*\.\s*)?"?item_stock_(?:balances|movements)\b`;
// Raw SQL writes. UPDATE ONLY and MERGE INTO write the table too.
const RAW_WRITE = new RegExp(String.raw`\b(?:INSERT\s+INTO|UPDATE|DELETE\s+FROM|TRUNCATE(?:\s+TABLE)?|MERGE\s+INTO)\s+(?:ONLY\s+)?${TABLE}`, "i");
// COPY writes only with FROM. COPY ... TO reads the table.
const RAW_COPY_IN = new RegExp(String.raw`\bCOPY\s+${TABLE}(?:\s*\([^)]*\))?\s+FROM\b`, "i");
// Prisma delegate writes on the two models, including the bulk-return forms.
const DELEGATE_WRITE = /\bitemStock(?:Balance|Movement)\s*\.\s*(?:create|createMany|createManyAndReturn|update|updateMany|updateManyAndReturn|upsert|delete|deleteMany)\b/;
// Nested writes through a parent relation, for example item.update({ data: { item_stock_movements: { createMany: ... } } }).
const NESTED_WRITE = /\b(?:item_stock_balances|item_stock_movements|stock_balances|stock_movements)\s*:\s*\{\s*(?:create|createMany|createManyAndReturn|update|updateMany|updateManyAndReturn|upsert|delete|deleteMany|connect|connectOrCreate|set|disconnect)\b/;

const isWrite = (source: string): boolean =>
    RAW_WRITE.test(source) || RAW_COPY_IN.test(source) || DELEGATE_WRITE.test(source) || NESTED_WRITE.test(source);

async function findWriters(): Promise<string[]> {
    const writers: string[] = [];
    let scanned = 0;
    for await (const path of new Glob("src/**/*.ts").scan(".")) {
        if (path.startsWith("src/test/")) continue;
        scanned += 1;
        if (isWrite(await Bun.file(path).text())) writers.push(path);
    }
    // A wrong glob or cwd must fail, not pass with zero files.
    expect(scanned).toBeGreaterThan(100);
    return writers.sort();
}

test("SOP 11: the scanner catches a write to either table outside the ledger", () => {
    expect(isWrite("await tx.$executeRaw`INSERT INTO item_stock_balances (item_id) VALUES (${id})`")).toBe(true);
    expect(isWrite('await tx.$executeRaw`UPDATE "item_stock_movements" SET qty = 1`')).toBe(true);
    expect(isWrite("await tx.itemStockMovement.createManyAndReturn({ data })")).toBe(true);
    expect(isWrite("await tx.itemStockBalance.deleteMany()")).toBe(true);
});

test("SOP 11: the scanner catches the write forms that a plain INSERT or UPDATE pattern misses", () => {
    expect(isWrite("await tx.$executeRaw`UPDATE ONLY item_stock_balances SET qty = 1`")).toBe(true);
    expect(isWrite("await tx.$executeRaw`UPDATE public.item_stock_balances SET qty = 1`")).toBe(true);
    expect(isWrite('await tx.$executeRaw`UPDATE "public"."item_stock_movements" SET qty = 1`')).toBe(true);
    expect(isWrite("await tx.$executeRaw`MERGE INTO item_stock_balances AS b USING src ON true`")).toBe(true);
    expect(isWrite("await tx.$executeRaw`COPY item_stock_movements (qty) FROM STDIN`")).toBe(true);
    expect(isWrite("await tx.itemStockBalance.updateManyAndReturn({ data })")).toBe(true);
    expect(isWrite("await tx.item.update({ where: { id }, data: { item_stock_movements: { createMany: { data } } } })")).toBe(true);
});

test("SOP 11: a read of either table, or a COPY TO, is not a write", () => {
    expect(isWrite("await tx.itemStockBalance.findMany({ where: { warehouse_id } })")).toBe(false);
    expect(isWrite("await tx.$queryRaw`SELECT qty FROM item_stock_balances WHERE id = ${id}`")).toBe(false);
    expect(isWrite("await tx.$executeRaw`COPY item_stock_balances TO STDOUT`")).toBe(false);
});

test("SOP 11: only lib/item-stock-ledger.ts writes item_stock_balances or item_stock_movements", async () => {
    expect(await findWriters()).toEqual([OWNER]);
});
