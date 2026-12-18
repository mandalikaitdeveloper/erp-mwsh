// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { buildSupplierReportRequest } from "@/features/suppliers/use.supplier";
import { buildFragranceReportRequest } from "@/features/suppliers/fragrance/use.fragrance";
for (const [name, build] of [["Supplier", buildSupplierReportRequest], ["Fragrance", buildFragranceReportRequest]] as const) {
    describe(`${name} report snapshots`, () => {
        it("strips paging and old display columns while retaining filters and ordering", () => {
            const options = { scope: "SELECTED" as const, query: { page: 3, take: 10, search: "Example", trash: true, sortBy: "updated_at" as const, sortOrder: "asc" as const, visibleColumns: "name" }, selectedIds: ["second", "first", "second"], columnIds: ["select", "name", "actions"] };
            const snapshot = build(options);
            options.selectedIds.push("third"); options.columnIds.reverse();
            expect(snapshot).toEqual({ scope: "SELECTED", query: { search: "Example", trash: true, sortBy: "updated_at", sortOrder: "asc" }, columns: ["name"], selected_ids: ["second", "first"] });
            expect(build({ ...options, scope: "ALL" })).not.toHaveProperty("selected_ids");
        });
        it("keeps chosen column order and rejects empty selected reports", () => {
            expect(build({ scope: "ALL", query: {}, columnIds: ["name", "name"], selectedIds: [] }).columns).toEqual(["name"]);
            expect(() => build({ scope: "SELECTED", query: {}, columnIds: ["name"], selectedIds: [] })).toThrow();
            expect(() => build({ scope: "ALL", query: {}, columnIds: ["select", "actions"], selectedIds: [] })).toThrow();
        });
    });
}

import { type ReactNode } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, vi } from "vitest";
import { SupplierExportButton } from "@/features/suppliers/components/supplier-export-button";
import { SupplierPrintButton } from "@/features/suppliers/components/supplier-print-button";
vi.mock("@tanstack/react-router", async (importOriginal) => {
    const original = await importOriginal<typeof import("@tanstack/react-router")>();
    return { ...original, Link: ({ children }: { children: ReactNode }) => <span>{children}</span> };
});
beforeEach(() => {
    HTMLElement.prototype.scrollIntoView ??= () => {};
    vi.stubGlobal("ResizeObserver", class {
        observe() {}
        unobserve() {}
        disconnect() {}
    });
});
afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
});
const idle = {
    context: undefined, data: undefined, error: null, failureCount: 0, failureReason: null, isError: false, isIdle: true,
    isPaused: false, isPending: false, isSuccess: false, reset: vi.fn(), status: "idle", submittedAt: 0, variables: undefined,
} as const;
for (const [name, Component] of [["Supplier", SupplierExportButton]] as const) {
    it(`${name} CSV picker retains chosen columns through the report callback`, async () => {
        const mutate = vi.fn(), onReport = vi.fn(async (_query: { search?: string; visibleColumns?: string }) => {});
        const exportCsv = { ...idle, mutate, mutateAsync: vi.fn(async () => new Blob()) };
        render(<Component exportCsv={exportCsv} queryParams={{ search: "Example" }} onReport={onReport} />);
        fireEvent.keyDown(screen.getByRole("button", { name: "Pilih kolom ekspor" }), { key: "ArrowDown" });
        const choices = await screen.findAllByRole("menuitemcheckbox");
        fireEvent.click(choices[0]); fireEvent.keyDown(choices[0], { key: "Escape" });
        expect(onReport).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole("button", { name: /CSV/ }));
        expect(onReport).toHaveBeenCalledOnce(); expect(mutate).not.toHaveBeenCalled();
        expect(onReport.mock.calls[0]?.[0]).toMatchObject({ search: "Example", visibleColumns: expect.any(String) });
    });
}
for (const [name, Component] of [["Supplier", SupplierPrintButton]] as const) {
    it(`${name} print picker routes to the report callback and shares pending protection`, () => {
        const mutate = vi.fn(), onReport = vi.fn(async (_query: { search?: string; visibleColumns?: string }) => {});
        const printAll = { ...idle, mutate, mutateAsync: vi.fn(async () => ({ columns: [], rows: [] })) };
        const props = { printAll, queryParams: { search: "Example" }, onReport, onPopupBlocked: vi.fn(), onNoData: vi.fn(), title: "Master" };
        const { rerender } = render(<Component {...props} />);
        fireEvent.click(screen.getByRole("button", { name: /Cetak PDF|Print PDF/ }));
        expect(onReport).toHaveBeenCalledWith({ search: "Example", visibleColumns: undefined }); expect(mutate).not.toHaveBeenCalled();
        rerender(<Component {...props} isReportPending />);
        fireEvent.click(screen.getByRole("button", { name: /Memuat/ }));
        expect(onReport).toHaveBeenCalledOnce();
    });
}
