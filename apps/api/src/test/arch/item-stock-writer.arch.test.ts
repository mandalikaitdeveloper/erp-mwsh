import { expect, test } from "bun:test";
import { Glob } from "bun";

// SOP 11 (plan N8): only lib/item-stock-ledger.ts writes item_stock_balances and item_stock_movements.
// Reads stay open to the module services. The scan covers src/ and skips the tests.
const OWNER = "src/lib/item-stock-ledger.ts";
const RAW_WRITE = /\b(?:INSERT\s+INTO|UPDATE|DELETE\s+FROM|TRUNCATE(?:\s+TABLE)?)\s+"?item_stock_(?:balances|movements)\b/i;
const DELEGATE_WRITE = /\bitemStock(?:Balance|Movement)\s*\.\s*(?:create|createMany|createManyAndReturn|update|updateMany|upsert|delete|deleteMany)\b/;

const isWrite = (source: string): boolean => RAW_WRITE.test(source) || DELEGATE_WRITE.test(source);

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

test("SOP 11: a read of either table is not a write", () => {
    expect(isWrite("await tx.itemStockBalance.findMany({ where: { warehouse_id } })")).toBe(false);
    expect(isWrite("await tx.$queryRaw`SELECT qty FROM item_stock_balances WHERE id = ${id}`")).toBe(false);
});

test("SOP 11: only lib/item-stock-ledger.ts writes item_stock_balances or item_stock_movements", async () => {
    expect(await findWriters()).toEqual([OWNER]);
});
