import { describe, test, expect } from "bun:test";
import { buildRMSearchWhere } from "../../../modules/application/forecast/rm/internal/rm-forecast.read.shared.js";

describe("buildRMSearchWhere", () => {
    test("filters is_can_forecast:true and deleted_at:null unconditionally", () => {
        const where = buildRMSearchWhere({});
        expect(where.deleted_at).toBeNull();
        expect(where.is_can_forecast).toBe(true);
    });

    test("adds a name/barcode OR clause when search is provided", () => {
        const where = buildRMSearchWhere({ search: "katun" });
        expect(where.OR).toBeDefined();
        expect(where.OR).toHaveLength(2);
    });
});
