import { expect, test } from "bun:test";
import { Glob } from "bun";

// IM16 / K9: the old tables are frozen history after the item master release. No source writes them:
// not a module, not a lib primitive, not the seed, not a script. Tests may still build old-shape history
// rows; they are outside this scan on purpose (they are not shipped code).
const FROZEN_DELEGATES = [
    "finishGood", "rawMaterial", "fGStock", "rMStock", "fGIssuance", "rMIssuance",
    "finishGoodCategory", "rawMatCategories",
];
const FROZEN_TABLES = [
    "finish_goods", "raw_materials", "fg_stocks", "rm_stocks", "fg_issuances", "rm_issuances",
    "finish_good_categories", "raw_mat_categories",
];
const WRITE_ACTIONS = ["create", "createMany", "createManyAndReturn", "update", "updateMany", "upsert", "delete", "deleteMany"];

const DELEGATE_WRITE = new RegExp(`\\.(?:${FROZEN_DELEGATES.join("|")})\\.(?:${WRITE_ACTIONS.join("|")})\\s*[(<]`);
const TABLE = `"?(?:${FROZEN_TABLES.join("|")})"?\\b`;
const SQL_WRITE = new RegExp(`\\b(?:INSERT\\s+INTO|UPDATE|DELETE\\s+FROM|TRUNCATE(?:\\s+TABLE)?)\\s+(?:ONLY\\s+)?${TABLE}`, "i");
// A row lock on an old table is a write path in disguise: the item lock is the only lock (IM4).
const SQL_LOCK = new RegExp(`\\bFROM\\s+${TABLE}[^;\`]*?\\bFOR\\s+(?:NO\\s+KEY\\s+UPDATE|UPDATE|KEY\\s+SHARE|SHARE)\\b`, "is");

export const findFrozenWrites = (source: string): string[] => {
    const hits: string[] = [];
    if (DELEGATE_WRITE.test(source)) hits.push("delegate write");
    if (SQL_WRITE.test(source)) hits.push("raw SQL write");
    if (SQL_LOCK.test(source)) hits.push("raw SQL row lock");
    return hits;
};

const SCOPES = ["src/**/*.ts", "prisma/seed.ts", "prisma/seed-data/**/*.ts", "scripts/**/*.ts"];

test("IM16: the detector sees each kind of write to an old table", () => {
    expect(findFrozenWrites("await tx.rawMaterial.upsert({ where })")).toEqual(["delegate write"]);
    expect(findFrozenWrites("await prisma.fGStock.createMany({ data })")).toEqual(["delegate write"]);
    expect(findFrozenWrites("await tx.$executeRaw`UPDATE raw_materials rm SET x = 1`")).toEqual(["raw SQL write"]);
    expect(findFrozenWrites("await tx.$executeRaw`DELETE FROM \"fg_issuances\" WHERE id = 1`")).toEqual(["raw SQL write"]);
    expect(findFrozenWrites("await tx.$queryRaw`SELECT id FROM raw_materials WHERE id = ${id} FOR UPDATE`")).toEqual(["raw SQL row lock"]);
    // Reads and the new tables are fine.
    expect(findFrozenWrites("await tx.item.upsert({})")).toEqual([]);
    expect(findFrozenWrites("await tx.finishGood.findMany({})")).toEqual([]);
    expect(findFrozenWrites("await tx.$queryRaw`SELECT id FROM items WHERE id = ${id} FOR UPDATE`")).toEqual([]);
});

test("IM16: no shipped source, seed, or script writes an old table", async () => {
    const scanned: string[] = [];
    const offenders: string[] = [];
    for (const pattern of SCOPES) {
        for await (const path of new Glob(pattern).scan(".")) {
            if (path.startsWith("src/test/") || path.includes("node_modules")) continue;
            scanned.push(path);
            const hits = findFrozenWrites(await Bun.file(path).text());
            if (hits.length > 0) offenders.push(`${path}: ${hits.join(", ")}`);
        }
    }
    // A wrong glob or cwd must fail, not pass with zero files.
    expect(scanned).toContain("prisma/seed.ts");
    expect(scanned).toContain("src/modules/application/inventory/shared/rm-write.shared.ts");
    expect(scanned).toContain("scripts/backfill-paired-rm.ts");
    expect(offenders).toEqual([]);
});
