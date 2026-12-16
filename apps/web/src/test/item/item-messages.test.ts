import { describe, expect, it } from "vitest";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import {
  cleanTrashDescription, componentUsedMessage, componentUsedRefusal, DISCARD_CANCEL_LABEL,
  DISCARD_CONFIRM_LABEL, DISCARD_TITLE, itemHasRecipeMessage, itemHasSuppliersSkus, itemInRecipeDetails,
  itemInRecipeMessage, recipeNoteText, SIZE_NOT_FOUND_MESSAGE, trashActiveWorkText, trashRecipeOutcomeText,
  trashRecipeRefusalText, unitInRecipeLineText,
} from "@/features/item/item-messages";

const conflict = (body: unknown) => new ApiClientError(409, "Conflict", body);

describe("Indonesian item panel texts (DS-O05, BR9, BR11)", () => {
  it("names the close and leave question Buang perubahan? with Buang and Batal (BR11)", () => {
    expect([DISCARD_TITLE, DISCARD_CONFIRM_LABEL, DISCARD_CANCEL_LABEL]).toEqual(["Buang perubahan?", "Buang", "Batal"]);
  });

  it("says Ukuran tidak ditemukan when no size matches the typed text (BR9)", () => {
    expect(SIZE_NOT_FOUND_MESSAGE).toBe("Ukuran tidak ditemukan");
  });
});

describe("trashActiveWorkText, the refused Trash of an item with open stock work (W4-F1)", () => {
  it.each(["ITEM_HAS_ACTIVE_OPNAME", "ITEM_HAS_ACTIVE_TRANSFER", "ITEM_HAS_OPEN_PURCHASE"])("returns the server message of a 409 %s", (code) => {
    const error = new ApiClientError(409, "Alasan dari server", { success: false, code, message: "Alasan dari server" });

    expect(trashActiveWorkText(error)).toBe("Alasan dari server");
  });

  it("returns undefined for any other conflict or a non-API error", () => {
    expect(trashActiveWorkText(conflict({ success: false, code: "CONFLICT", message: "Item sudah ada di Trash" }))).toBeUndefined();
    expect(trashActiveWorkText(new Error("network"))).toBeUndefined();
  });
});

describe("unitInRecipeLineText, the refused item edit that drops a unit used by a recipe line (BR47, AC105)", () => {
  it("returns the server message of a 409 UNIT_IN_RECIPE_LINE", () => {
    const message = "Satuan PCS KTP masih dipakai di resep: KTP-GOR. Ubah baris resep itu dulu.";
    const error = conflict({ success: false, code: "UNIT_IN_RECIPE_LINE", message });
    const named = new ApiClientError(409, message, { success: false, code: "UNIT_IN_RECIPE_LINE", message });

    expect(unitInRecipeLineText(named)).toBe(message);
    expect(unitInRecipeLineText(error)).toBe("Conflict");
  });

  it("returns undefined for another code, another status, or a non-API error", () => {
    expect(unitInRecipeLineText(conflict({ success: false, code: "STALE_VERSION" }))).toBeUndefined();
    expect(unitInRecipeLineText(new ApiClientError(400, "x", { code: "UNIT_IN_RECIPE_LINE" }))).toBeUndefined();
    expect(unitInRecipeLineText(new Error("UNIT_IN_RECIPE_LINE"))).toBeUndefined();
  });
});

describe("itemHasSuppliersSkus, the refused Rencanakan Pembelian batch (BR10, AC19)", () => {
  it("returns the SKUs that the 409 ITEM_HAS_SUPPLIERS reply lists in details.skus", () => {
    const error = conflict({
      success: false,
      code: "ITEM_HAS_SUPPLIERS",
      message: "Hapus supplier dulu.",
      details: { skus: ["GOR-30", "GOR-50"] },
    });

    expect(itemHasSuppliersSkus(error)).toEqual(["GOR-30", "GOR-50"]);
  });

  it("returns an empty list when the reply carries no SKUs", () => {
    const error = conflict({ success: false, code: "ITEM_HAS_SUPPLIERS", message: "Hapus supplier dulu." });

    expect(itemHasSuppliersSkus(error)).toEqual([]);
  });

  it("returns undefined for any other conflict, so the panel does not treat it as a refusal", () => {
    const error = conflict({ success: false, code: "CONFLICT", message: "Muat ulang", details: { skus: ["GOR-30"] } });

    expect(itemHasSuppliersSkus(error)).toBeUndefined();
  });

  it("returns undefined for an error that is not an API error", () => {
    expect(itemHasSuppliersSkus(new Error("network"))).toBeUndefined();
  });
});

describe("the permanent delete refusals of a recipe (BR26, AC41, AC42)", () => {
  it("says the FG item has a recipe and names the three steps (AC41)", () => {
    expect(itemHasRecipeMessage("GOR-30")).toBe(
      "Produk GOR-30 punya resep, jadi tidak bisa dihapus permanen. Pulihkan produk, hapus resepnya, lalu hapus lagi.",
    );
  });

  it("names the recipes that use the item and counts the rest (AC42)", () => {
    expect(itemInRecipeMessage("Item", "KA-0.4MM", ["KTB-GOR", "KTB-HOL"], 4)).toBe(
      "Item KA-0.4MM dipakai di resep KTB-GOR, KTB-HOL, dan 2 lainnya, jadi tidak bisa dihapus permanen.",
    );
  });

  it("shows at most three recipe SKUs for a raw material (AC42, RM wording)", () => {
    expect(itemInRecipeMessage("Bahan baku", "FO-AAA", ["GS15-B", "GS15-B5", "GS15-P", "GS15-X"], 5)).toBe(
      "Bahan baku FO-AAA dipakai di resep GS15-B, GS15-B5, GS15-P, dan 2 lainnya, jadi tidak bisa dihapus permanen.",
    );
  });

  it("reads the recipes and their total from a 409 ITEM_IN_RECIPE reply", () => {
    const error = conflict({
      success: false,
      code: "ITEM_IN_RECIPE",
      message: "Item dipakai di resep.",
      details: { recipes: ["KTB-GOR", "KTB-HOL"], recipes_total: 4 },
    });

    expect(itemInRecipeDetails(error)).toEqual({ recipes: ["KTB-GOR", "KTB-HOL"], total: 4 });
  });
});

describe("the Rencanakan Pembelian refusal of a recipe (BR30, AC56, AC58)", () => {
  it("names the component, its recipes, and the count of the rest in one Alert text (AC56)", () => {
    const error = conflict({
      success: false,
      code: "COMPONENT_USED_IN_RECIPE",
      message: "Dipakai di resep.",
      details: {
        used_in: [{ sku: "KEM-GIF", recipes: ["GS15-B", "GS15-B5", "GS15-P"], recipes_total: 5 }],
      },
    });
    const used = componentUsedRefusal(error);

    expect(used).toEqual([{ sku: "KEM-GIF", recipes: ["GS15-B", "GS15-B5", "GS15-P"], total: 5 }]);
    expect(componentUsedMessage(used ?? [])).toBe(
      "Rencanakan Pembelian tidak bisa dimatikan. KEM-GIF dipakai di resep GS15-B, GS15-B5, GS15-P, dan 2 lainnya. Keluarkan bahan itu dari resep dulu.",
    );
  });

  it("lists the blocking SKUs of a refused batch (AC58)", () => {
    const used = [
      { sku: "KEM-GIF", recipes: ["GS15-B"], total: 1 },
      { sku: "KTB-HOL", recipes: ["GS15-B"], total: 1 },
    ];

    expect(componentUsedMessage(used)).toBe(
      "Rencanakan Pembelian tidak bisa dimatikan. KEM-GIF dan KTB-HOL dipakai di resep. Keluarkan bahan itu dari resep dulu.",
    );
  });

  it("returns undefined for another conflict, so the panel does not show the recipe Alert", () => {
    expect(componentUsedRefusal(conflict({ success: false, code: "ITEM_HAS_SUPPLIERS", message: "x" }))).toBeUndefined();
  });
});

describe("the Hapus confirmation with a recipe (BR36, AC76, AC79, AC80)", () => {
  it("states the line count and offers the recipe choice to a user who may delete it (AC84)", () => {
    expect(recipeNoteText(2, true)).toBe("Produk ini punya Resep (BOM) dengan 2 bahan.");
    expect(recipeNoteText(1, true)).toBe("Produk ini punya Resep (BOM) dengan 1 bahan.");
  });

  it("says the recipe stays for a user who may only read it (AC79)", () => {
    expect(recipeNoteText(2, false)).toBe(
      "Produk ini punya Resep (BOM) dengan 2 bahan. Resep tetap tersimpan karena Anda tidak punya izin menghapusnya.",
    );
  });

  it("shows the stale-version Alert text for a refused recipe delete (AC81)", () => {
    expect(trashRecipeRefusalText(conflict({ success: false, code: "STALE_VERSION", message: "x" }))).toBe(
      "Data produk atau resepnya sudah diubah orang lain. Muat ulang daftar, lalu coba lagi.",
    );
  });

  it("shows the permission Alert text for a 403 of the recipe delete (AC79)", () => {
    expect(trashRecipeRefusalText(new ApiClientError(403, "Forbidden", { code: "FORBIDDEN" }))).toBe(
      "Anda tidak punya izin menghapus resep. Hapus tanpa resep, atau minta izin ke admin.",
    );
  });

  it("shows the uncertain-outcome Alert text when the answer of the recipe delete is lost (FS12)", () => {
    expect(trashRecipeOutcomeText(new ApiOutcomeUnknownError("network", new TypeError("Failed to fetch")))).toBe(
      "Status pemindahan belum pasti. Muat ulang daftar untuk memastikan status produk dan resepnya.",
    );
  });

  it("keeps the refusal text ahead of the uncertain text for a refused recipe delete", () => {
    expect(trashRecipeOutcomeText(new ApiClientError(403, "Forbidden", { code: "FORBIDDEN" }))).toBe(
      "Anda tidak punya izin menghapus resep. Hapus tanpa resep, atau minta izin ke admin.",
    );
  });

  it("returns undefined for other errors, so the toast path still runs", () => {
    expect(trashRecipeRefusalText(new ApiClientError(500, "Server"))).toBeUndefined();
  });
});

describe("the Kosongkan Sampah texts name the recipe reason (AC42)", () => {
  it("adds the recipe sentence to the confirm text", () => {
    expect(cleanTrashDescription("2", "produk", false)).toBe(
      "Kosongkan Sampah? 2 produk di Sampah dihapus permanen. Produk yang punya data issuance atau riwayat stok tetap di Sampah."
      + " Item yang punya resep atau dipakai di resep tetap di Sampah. SKU-nya bisa dipakai lagi.",
    );
  });
});
