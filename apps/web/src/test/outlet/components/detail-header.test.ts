import { describe, expect, it } from "vitest";
import { resolveOutletHeaderSource } from "@/features/outlet/components/detail-header";

describe("resolveOutletHeaderSource", () => {
    it("returns the skeleton state while the outlet master data is not loaded", () => {
        expect(resolveOutletHeaderSource({ outlet: undefined })).toEqual({ state: "skeleton", isTrashed: false });
        expect(resolveOutletHeaderSource({ outlet: null })).toEqual({ state: "skeleton", isTrashed: false });
    });

    it("returns master outlet data with its slug", () => {
        const result = resolveOutletHeaderSource({
            outlet: { slug: "out-mst", name: "Outlet Master", code: "OUT-MST", type: "ONLINE", deleted_at: null },
        });

        expect(result).toEqual({
            state: "master",
            slug: "out-mst",
            name: "Outlet Master",
            code: "OUT-MST",
            type: "ONLINE",
            isTrashed: false,
        });
    });

    it("marks isTrashed true when master outlet has deleted_at timestamp", () => {
        const result = resolveOutletHeaderSource({
            outlet: { slug: "out-tr", name: "Outlet Trashed", code: "OUT-TR", type: "POPUP", deleted_at: new Date("2026-01-01T00:00:00.000Z") },
        });

        expect(result).toEqual({
            state: "master",
            slug: "out-tr",
            name: "Outlet Trashed",
            code: "OUT-TR",
            type: "POPUP",
            isTrashed: true,
        });
    });
});
