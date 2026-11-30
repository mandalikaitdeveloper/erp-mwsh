import { describe, expect, it } from "vitest";
import { ApiClientError } from "@/lib/api";
import {
  DISCARD_CANCEL_LABEL, DISCARD_CONFIRM_LABEL, DISCARD_TITLE, itemHasSuppliersSkus, SIZE_NOT_FOUND_MESSAGE,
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
