import { describe, expect, test } from "bun:test";
import { describeRecipeDelete, describeRecipeSave } from "../../../modules/application/production/recipe/recipe-log.shared.js";

// S26, L139: the FG SKU is user input. The recipe log lines drop its control characters; a normal SKU keeps the exact text.
describe("recipe log lines", () => {
    test("a normal SKU keeps the exact text", () => {
        expect(describeRecipeSave("GOR-30", 3, true)).toBe("Buat resep GOR-30 (3 bahan baku)");
        expect(describeRecipeSave("GOR-30", 2, false)).toBe("Ubah resep GOR-30 (2 bahan baku)");
        expect(describeRecipeDelete("GOR-30", 3)).toBe("Hapus resep GOR-30 (3 bahan baku)");
    });

    test("a SKU with a line break or another control character writes one line", () => {
        expect(describeRecipeSave("AB\nCD\u0007", 1, true)).toBe("Buat resep ABCD (1 bahan baku)");
        expect(describeRecipeSave("AB\r\nCD", 1, false)).toBe("Ubah resep ABCD (1 bahan baku)");
        expect(describeRecipeDelete("AB\tCD\u007f", 1)).toBe("Hapus resep ABCD (1 bahan baku)");
    });
});
