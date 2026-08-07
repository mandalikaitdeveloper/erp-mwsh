import { describe, test, expect } from "bun:test";
import { buildRMSearchWhere } from "../../../modules/application/forecast/rm/internal/rm-forecast.read.shared.js";

describe("buildRMSearchWhere", () => {
    test("filters deleted_at:null only — no eligibility gate", () => {
        const where = buildRMSearchWhere({});
        expect(where.deleted_at).toBeNull();
        expect(where).not.toHaveProperty("is_can_forecast");
        expect(where).not.toHaveProperty("is_others");
    });

    test("adds a name/barcode OR clause when search is provided", () => {
        const where = buildRMSearchWhere({ search: "katun" });
        expect(where.OR).toBeDefined();
        expect(where.OR).toHaveLength(2);
    });
});