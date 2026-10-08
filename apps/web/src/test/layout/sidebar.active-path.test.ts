import { describe, expect, it } from "vitest";
import { isPathActive } from "@/components/layout/sidebar.config";

describe("isPathActive", () => {
    it("does not mark read-only Sales/BARDAT active on separate upload routes", () => {
        expect(isPathActive("/outlet/sales/upload", "/outlet/sales")).toBe(false);
        expect(isPathActive("/outlet/bardat/upload", "/outlet/bardat")).toBe(false);
    });
    it("matches an exact path", () => {
        expect(isPathActive("/forecast", "/forecast")).toBe(true);
    });

    it("does not mark /forecast active on /forecast/settings — that child has its own nav item", () => {
        expect(isPathActive("/forecast/settings", "/forecast")).toBe(false);
    });

    it("still marks /forecast active on an unrelated nested path (e.g. a detail route)", () => {
        expect(isPathActive("/forecast/some-fg-id", "/forecast")).toBe(true);
    });

    it("does not mark /suppliers active on /suppliers/fragrance (pre-existing precedent)", () => {
        expect(isPathActive("/suppliers/fragrance", "/suppliers")).toBe(false);
    });

    it("root path only matches exactly", () => {
        expect(isPathActive("/", "/")).toBe(true);
        expect(isPathActive("/forecast", "/")).toBe(false);
    });
});
