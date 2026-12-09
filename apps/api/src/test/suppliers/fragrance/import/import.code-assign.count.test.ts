import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../../config/prisma.js";
import { assignSupplierCodes } from "../../../../modules/application/suppliers/fragrance/import/queue/supplier-fragrance-import.worker.js";
import { countingTx } from "../../../fixtures/counting-tx.js";

// D09, BR27, AC44: giving codes to the rows of a supplier import chunk runs the same number of statements for 3 and for
// 30 name prefixes. Codes continue after the highest sequence that exists for the prefix.
const CODE_PREFIX = "SUP-Q";

async function cleanup(): Promise<void> {
    await prisma.supplier.deleteMany({ where: { code: { startsWith: CODE_PREFIX } } });
}
beforeEach(cleanup);
afterEach(cleanup);

type Row = Parameters<typeof assignSupplierCodes>[0][number];
const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
// Prefix of a name is its first 5 letters, upper-cased: "Q" + 4 letters from the index.
const nameOf = (index: number, copy: number): string => `Q${letters[Math.floor(index / 26)]}${letters[index % 26]}ZZ supplier ${copy}`;
const rows = (prefixes: number, perPrefix = 2): Row[] =>
    Array.from({ length: prefixes * perPrefix }, (_, n) => ({ name: nameOf(Math.floor(n / perPrefix), n % perPrefix), code: null } as unknown as Row));

const statementsFor = async (list: Row[]) => {
    let calls = 0;
    await prisma.$transaction((tx) => assignSupplierCodes(list, countingTx(tx, () => { calls += 1; })));
    return calls;
};

describe("assignSupplierCodes statement count (D09, AC44)", () => {
    test("runs the same number of statements for 3 and for 30 prefixes", async () => {
        const few = await statementsFor(rows(3));
        const many = await statementsFor(rows(30));

        expect(many).toBe(few);
    });

    test("continues after the highest existing sequence of each prefix and keeps rows with a code", async () => {
        await prisma.supplier.create({ data: { code: "SUP-QAAZZ-0007", name: "Existing", slug: "q-existing-a" } });
        await prisma.supplier.create({ data: { code: "SUP-QAAZZ-0003", name: "Existing 2", slug: "q-existing-b" } });
        const list = [...rows(2, 2), { name: "Qfixed", code: "SUP-FIXED-0001" } as unknown as Row];

        await assignSupplierCodes(list);

        expect(list.map((row) => row.code)).toEqual(["SUP-QAAZZ-0008", "SUP-QAAZZ-0009", "SUP-QABZZ-0001", "SUP-QABZZ-0002", "SUP-FIXED-0001"]);
    });
});
