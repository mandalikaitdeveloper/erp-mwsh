import { describe, expect, it } from "vitest";
import {
  catatTargetOf, closeCatatSearch, listSearchOf, openCatatSearch, validateIssuanceListSearch, validateIssuanceRekapSearch,
} from "@/features/item/issuance/issuance-search";

// T16 (BR12, ui.md → Catat side panel): the panel keys of the list and rekap search. The keys are `panel`,
// `catat_item_id`, `catat_year`, `catat_month`; the rekap keeps `year` and `month` for its period (ARC decision).

const ITEM_ID = "3f2c9a1e-8b7d-4c6a-9e5f-1a2b3c4d5e6f";

describe("Catat panel search: validation (BR12)", () => {
  it("keeps a valid panel with its item and period", () => {
    expect(validateIssuanceListSearch({ panel: "catat", catat_item_id: ITEM_ID, catat_year: 2026, catat_month: 10 }))
      .toMatchObject({ panel: "catat", catat_item_id: ITEM_ID, catat_year: 2026, catat_month: 10 });
  });

  it("opens the panel without an item when the item key is missing", () => {
    expect(validateIssuanceListSearch({ panel: "catat" }))
      .toMatchObject({ panel: "catat", catat_item_id: undefined, catat_year: undefined, catat_month: undefined });
  });

  it("opens no panel for any other panel value, and drops its keys", () => {
    expect(validateIssuanceListSearch({ panel: "edit", catat_item_id: ITEM_ID, catat_year: 2026, catat_month: 10 }))
      .toMatchObject({ panel: undefined, catat_item_id: undefined, catat_year: undefined, catat_month: undefined });
  });

  it("drops an invalid item id, and a period with one invalid part", () => {
    expect(validateIssuanceListSearch({ panel: "catat", catat_item_id: "abc", catat_year: 2026, catat_month: 13 }))
      .toMatchObject({ panel: "catat", catat_item_id: undefined, catat_year: undefined, catat_month: undefined });
  });

  it("keeps the rekap period when the panel keys are set", () => {
    expect(validateIssuanceRekapSearch({ year: 2026, month: 9, panel: "catat", catat_year: 2026, catat_month: 10 }))
      .toMatchObject({ year: 2026, month: 9, panel: "catat", catat_year: 2026, catat_month: 10 });
  });
});

describe("Catat panel search: updaters (ARC decision, AC29)", () => {
  it("opening keeps every list key and sets the panel keys", () => {
    const prev = { page: 2, take: 25, search: "GOR", sortBy: "total_qty", sortOrder: "desc" };

    expect(openCatatSearch({ itemId: ITEM_ID, period: { year: 2026, month: 10 } })(prev)).toEqual({
      ...prev, panel: "catat", catat_item_id: ITEM_ID, catat_year: 2026, catat_month: 10,
    });
  });

  it("closing removes only the panel keys", () => {
    const prev = { page: 2, search: "GOR", year: 2026, month: 9, panel: "catat", catat_item_id: ITEM_ID, catat_year: 2026, catat_month: 10 };

    expect(closeCatatSearch(prev)).toEqual({
      page: 2, search: "GOR", year: 2026, month: 9, panel: undefined, catat_item_id: undefined, catat_year: undefined, catat_month: undefined,
    });
  });
});

describe("Catat panel search: the list query has no panel keys (strict API schema)", () => {
  it("drops the panel keys and keeps the list filters", () => {
    expect(listSearchOf({ page: 2, search: "GOR", panel: "catat", catat_item_id: ITEM_ID, catat_year: 2026, catat_month: 10 }))
      .toEqual({ page: 2, search: "GOR" });
  });
});

describe("Catat panel search: target of the panel", () => {
  it("is null while the panel is closed", () => {
    expect(catatTargetOf({})).toBeNull();
  });

  it("maps the panel keys to the entry of the Catat panel", () => {
    expect(catatTargetOf({ panel: "catat", catat_item_id: ITEM_ID, catat_year: 2026, catat_month: 10 }))
      .toEqual({ item_id: ITEM_ID, year: 2026, month: 10 });
  });
});

describe("Issuance search: take (AC4, BR2)", () => {
  it("keeps take 500 on the list and the rekap", () => {
    expect(validateIssuanceListSearch({ take: "500" }).take).toBe(500);
    expect(validateIssuanceRekapSearch({ take: 500 }).take).toBe(500);
  });
});
