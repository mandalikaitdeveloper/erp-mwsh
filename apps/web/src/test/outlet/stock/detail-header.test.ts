import { describe, expect, it } from "vitest";
import { resolveOutletHeaderSource } from "@/features/outlet/components/detail-header";

describe("resolveOutletHeaderSource", () => {
    it("returns skeleton state when user has stock permission only and query is loading", () => {
        const result = resolveOutletHeaderSource({
            canInfo: false,
            isStockLoading: true,
            stockOutlet: null,
        });

        expect(result).toEqual({
            state: "skeleton",
            isTrashed: false,
        });
    });

    it("returns stock outlet data when user has stock permission only and query succeeds", () => {
        const result = resolveOutletHeaderSource({
            canInfo: false,
            isStockLoading: false,
            stockOutlet: {
                name: "Outlet Sudirman",
                code: "OUT-001",
                type: "RETAIL",
            },
        });

        expect(result).toEqual({
            state: "stock",
            name: "Outlet Sudirman",
            code: "OUT-001",
            type: "RETAIL",
            isTrashed: false,
        });
    });

    it("returns master outlet data when user has outlet:read permission", () => {
        const result = resolveOutletHeaderSource({
            canInfo: true,
            outlet: {
                name: "Outlet Master",
                code: "OUT-MST",
                type: "ONLINE",
                deleted_at: null,
            },
            isStockLoading: false,
            stockOutlet: null,
        });

        expect(result).toEqual({
            state: "master",
            name: "Outlet Master",
            code: "OUT-MST",
            type: "ONLINE",
            isTrashed: false,
        });
    });

    it("marks isTrashed true when master outlet has deleted_at timestamp", () => {
        const result = resolveOutletHeaderSource({
            canInfo: true,
            outlet: {
                name: "Outlet Trashed",
                code: "OUT-TR",
                type: "POPUP",
                deleted_at: new Date("2026-01-01T00:00:00.000Z"),
            },
            isStockLoading: false,
        });

        expect(result).toEqual({
            state: "master",
            name: "Outlet Trashed",
            code: "OUT-TR",
            type: "POPUP",
            isTrashed: true,
        });
    });
});
