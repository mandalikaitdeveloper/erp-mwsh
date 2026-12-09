import { describe, expect, test } from "vitest";
import { QueryFGIssuanceSchema } from "@erp/shared/inventory/issuance/fg/issuance.schema";
import { QueryRMIssuanceSchema } from "@erp/shared/inventory/issuance/rm/issuance.schema";
import { QueryFGIssuanceRekapSchema } from "@erp/shared/inventory/issuance/fg/issuance.schema";
import { QueryActivityLogSchema } from "@erp/shared/activity-log/activity-log.schema";
import { QuerySupplierSchema } from "@erp/shared/suppliers/supplier.schema";
import { validateIssuanceListSearch } from "@/features/item/issuance/issuance-search";
import { parseListSearch } from "@/lib/list-search";

// AC47: a list route URL with a bad value and an unknown key renders with the defaults. It never throws (BR33).
describe("list route search (AC47)", () => {
    const bad = { page: "abc", foo: "1" };

    test.each([
        ["activity log", QueryActivityLogSchema],
        ["supplier", QuerySupplierSchema],
        ["FG issuance", QueryFGIssuanceSchema],
        ["RM issuance", QueryRMIssuanceSchema],
    ])("%s: a bad page gives page 1 and the unknown key is dropped", (_name, schema) => {
        const result = parseListSearch(schema, bad);

        expect(result).toMatchObject({ page: 1 });
        expect(result).not.toHaveProperty("foo");
    });

    test("FG issuance keeps the valid keys next to a bad page", () => {
        expect(parseListSearch(QueryFGIssuanceSchema, { ...bad, take: "50" })).toMatchObject({ page: 1, take: 50 });
    });

    test("RM issuance keeps the valid keys next to a bad page", () => {
        expect(parseListSearch(QueryRMIssuanceSchema, { ...bad, take: "50" })).toMatchObject({ page: 1, take: 50 });
    });

    test("the item issuance list route helper gives page 1 for a bad page", () => {
        expect(validateIssuanceListSearch(bad)).toMatchObject({ page: 1 });
    });

    test("an issuance rekap route uses the current period for a missing or a bad period", () => {
        const defaults = { year: 2026, month: 12 };

        expect(parseListSearch(QueryFGIssuanceRekapSchema, { year: "abc", month: 13 }, { defaults })).toMatchObject(defaults);
    });
});
