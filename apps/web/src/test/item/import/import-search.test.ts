import { describe, expect, it } from "vitest";
import { validateItemImportSearch } from "@/features/item/import/import-search";

const IMPORT_ID = "11111111-1111-4111-8111-111111111111";

describe("import_id in the import page URL (ui.md → Import page, AC12)", () => {
  it("keeps a valid import id so a reload can load the preview", () => {
    expect(validateItemImportSearch({ import_id: IMPORT_ID })).toEqual({ import_id: IMPORT_ID });
  });

  it("drops an import id that is not a GUID, so the page opens with no preview", () => {
    expect(validateItemImportSearch({ import_id: "abc" })).toEqual({});
  });

  it("returns no import id when the URL has none", () => {
    expect(validateItemImportSearch({})).toEqual({});
  });
});
