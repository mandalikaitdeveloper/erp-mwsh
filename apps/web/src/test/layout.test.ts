/** @vitest-environment jsdom */
import { describe, expect, it } from "vitest";
import { isPathActive } from "@/components/layout/sidebar.config";

describe("Sidebar Navigation", () => {
    it("isPathActive behaves correctly for /master/unit", () => {
        expect(isPathActive("/master/unit", "/master/unit")).toBe(true);
        expect(isPathActive("/master/unit?page=1", "/master/unit")).toBe(true);
        expect(isPathActive("/master/unit/create", "/master/unit")).toBe(true);
    });

    it("isPathActive blocks explicit blocked submodules", () => {
        expect(isPathActive("/forecast/recipe", "/forecast")).toBe(false);
    });
});
