import { describe, expect, test } from "bun:test";
import { ITEM_STOCK_IMPORT_QTY_CAUSES } from "@erp/shared/warehouse/item-stock/import/import-qty";
import {
    ITEM_STOCK_IMPORT_ERROR_TEXT,
    ITEM_STOCK_IMPORT_QTY_CAUSE_TEXT,
    ITEM_STOCK_IMPORT_ROW_TEXT,
} from "../../../../modules/application/warehouse/item-stock/import/import-messages.shared.js";

// The message constants of the import service equal the module docs word for word (api.md → Import messages): the
// QTY cause table of flow.md → QTY text, the row texts of ui.md → Messages, and the error texts of api.md.

const DOCS = "../../../../../../../docs/modules/warehouse/item-stock/";
const doc = (name: string): Promise<string> => Bun.file(new URL(`${DOCS}${name}`, import.meta.url)).text();

// The rows of the cause table: `| 1 | check | `CAUSE` | "text" |`.
const causeRowsOf = (flow: string): Array<{ cause: string; text: string }> =>
    [...flow.matchAll(/^\| \d+ \| .* \| `([A-Z_]+)` \| "(.+)" \|$/gm)].map((match) => ({ cause: match[1]!, text: match[2]! }));

describe("import messages", () => {
    test("the QTY cause text equals the table of flow.md → QTY text, word for word, in the same order", async () => {
        const rows = causeRowsOf(await doc("flow.md"));

        expect(rows.map((row) => row.cause)).toEqual([...ITEM_STOCK_IMPORT_QTY_CAUSES]);
        for (const row of rows) {
            expect(ITEM_STOCK_IMPORT_QTY_CAUSE_TEXT[row.cause as keyof typeof ITEM_STOCK_IMPORT_QTY_CAUSE_TEXT]).toBe(row.text);
        }
    });

    test("the QTY cause text has one entry per cause of the contract and no other", () => {
        expect(Object.keys(ITEM_STOCK_IMPORT_QTY_CAUSE_TEXT).sort()).toEqual([...ITEM_STOCK_IMPORT_QTY_CAUSES].sort());
    });

    test("every QTY cause text and every row text is a quoted text of ui.md → Messages", async () => {
        const ui = await doc("ui.md");
        const texts = [...Object.values(ITEM_STOCK_IMPORT_QTY_CAUSE_TEXT), ...Object.values(ITEM_STOCK_IMPORT_ROW_TEXT)];

        expect(texts.length).toBeGreaterThanOrEqual(12);
        for (const text of texts) expect(ui).toContain(`"${text}"`);
    });

    test("every error text is a text of api.md → Import messages", async () => {
        const api = await doc("api.md");

        for (const text of Object.values(ITEM_STOCK_IMPORT_ERROR_TEXT)) expect(api).toContain(text);
    });

    test("the row texts and the cause texts are all different, so a test can tell the cause by the text", () => {
        const texts = [...Object.values(ITEM_STOCK_IMPORT_QTY_CAUSE_TEXT), ...Object.values(ITEM_STOCK_IMPORT_ROW_TEXT)];

        expect(new Set(texts).size).toBe(texts.length);
    });

    test("the user word is 'Jumlah', never 'Qty' (ux-writing.md)", () => {
        for (const text of Object.values(ITEM_STOCK_IMPORT_QTY_CAUSE_TEXT)) expect(text).not.toMatch(/\bQty\b|\bJml\b/);
    });
});
