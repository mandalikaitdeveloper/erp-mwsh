import { describe, expect, test } from "vitest";
import { chargeCategoryQueries } from "@/features/master/charge-category/charge-category.queries";

describe("chargeCategoryQueries", () => {
    test("keys are namespaced and include params", () => {
        expect(chargeCategoryQueries.list({ is_active: true }).queryKey).toEqual(["master.charge-category", { is_active: true }]);
        expect(chargeCategoryQueries.detail(3).queryKey).toEqual(["master.charge-category", 3]);
    });
});
