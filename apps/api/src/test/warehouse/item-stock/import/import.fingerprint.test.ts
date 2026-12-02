import { createHash } from "node:crypto";
import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import {
    buildItemStockImportFingerprint,
    type ItemStockImportFingerprintEntry,
} from "../../../../modules/application/warehouse/item-stock/import/import-preview.shared.js";
import { preview } from "../../../../modules/application/warehouse/item-stock/import/import.service.js";
import { cleanupItemStock } from "../stock.fixture.js";
import { csvFile, IMPORT_OWNER, readStoredPreview, seedItems, seedWarehouse } from "./import.fixture.js";

// The content fingerprint of a preview (data.md → Import state → Request hash, S7d-2; flow.md → Request hash). It is
// the SHA-256 hex of the JSON array of [item_id, qty text] of every VALID row, sorted by item_id, with the qty text
// as `qty.toFixed(2)`. The worker compares it again at each attempt.

const entry = (item_id: string, qty: number | null, result: "VALID" | "SKIPPED" | "ERROR" = "VALID"): ItemStockImportFingerprintEntry => ({
    item_id,
    qty,
    result,
});

const BASE = [entry("item-c", 12), entry("item-a", 8), entry("item-b", 2.5)];

describe("buildItemStockImportFingerprint", () => {
    test("is the SHA-256 hex of the sorted [item_id, qty text] tuples", () => {
        const expected = createHash("sha256")
            .update(JSON.stringify([["item-a", "8.00"], ["item-b", "2.50"], ["item-c", "12.00"]]))
            .digest("hex");

        expect(buildItemStockImportFingerprint(BASE)).toBe(expected);
    });

    test("is the same for every row order of the same content", () => {
        const permutations = [
            [BASE[0]!, BASE[1]!, BASE[2]!],
            [BASE[2]!, BASE[1]!, BASE[0]!],
            [BASE[1]!, BASE[2]!, BASE[0]!],
            [BASE[1]!, BASE[0]!, BASE[2]!],
        ];

        const fingerprints = new Set(permutations.map(buildItemStockImportFingerprint));

        expect(fingerprints.size).toBe(1);
    });

    test("differs for another QTY", () => {
        const changed = [entry("item-c", 12), entry("item-a", 9), entry("item-b", 2.5)];

        expect(buildItemStockImportFingerprint(changed)).not.toBe(buildItemStockImportFingerprint(BASE));
    });

    test("differs for another item", () => {
        const changed = [entry("item-c", 12), entry("item-a", 8), entry("item-z", 2.5)];

        expect(buildItemStockImportFingerprint(changed)).not.toBe(buildItemStockImportFingerprint(BASE));
    });

    test("differs when a row is missing", () => {
        expect(buildItemStockImportFingerprint(BASE.slice(0, 2))).not.toBe(buildItemStockImportFingerprint(BASE));
    });

    test("the qty text has two decimals, so 12 and 12.0 are one value and 12.01 is another", () => {
        const one = buildItemStockImportFingerprint([entry("item-a", 12)]);

        expect(buildItemStockImportFingerprint([entry("item-a", 12.0)])).toBe(one);
        expect(buildItemStockImportFingerprint([entry("item-a", 12.01)])).not.toBe(one);
    });

    test("holds only the VALID rows: a skipped row or an error row changes nothing", () => {
        const withOthers = [...BASE, entry("item-x", null, "SKIPPED"), entry("item-y", 3, "ERROR"), entry("item-w", null, "ERROR")];

        expect(buildItemStockImportFingerprint(withOthers)).toBe(buildItemStockImportFingerprint(BASE));
    });

    test("a tuple is a JSON array, so an item id cannot imitate another tuple (L267)", () => {
        const one = buildItemStockImportFingerprint([entry('a","1.00"],["b', 2)]);
        const two = buildItemStockImportFingerprint([entry("a", 1), entry("b", 2)]);

        expect(one).not.toBe(two);
    });
});

describe("the fingerprint of a stored preview", () => {
    const P = "isf-";
    beforeEach(async () => {
        await cleanupItemStock(P);
        await seedWarehouse(P, "gfg-sby");
        await seedItems(P, "FG", ["A", "B", "C"]);
    });
    afterAll(() => cleanupItemStock(P));

    test("equals the fingerprint rebuilt from the stored entries, and the file row order does not change it", async () => {
        // Each preview is read before the next one: a new preview removes the older one of the same owner and type (T14 F2).
        const storedAfter = async (lines: string[]) => {
            const result = await preview("FG", csvFile(lines), { location_slug: `${P}gfg-sby` }, IMPORT_OWNER);
            return readStoredPreview(result.import_id);
        };
        const a = await storedAfter(["SKU,QTY", `${P}A,5`, `${P}B,6`, `${P}C,`]);
        const b = await storedAfter(["SKU,QTY", `${P}B,6`, `${P}C,`, `${P}A,5`]);
        const c = await storedAfter(["SKU,QTY", `${P}A,5`, `${P}B,7`]);
        const rebuilt = buildItemStockImportFingerprint(a!.data.entries as ItemStockImportFingerprintEntry[]);

        expect(a!.data.fingerprint).toBe(rebuilt);
        expect(b!.data.fingerprint).toBe(a!.data.fingerprint);
        expect(c!.data.fingerprint).not.toBe(a!.data.fingerprint);
    });
});
