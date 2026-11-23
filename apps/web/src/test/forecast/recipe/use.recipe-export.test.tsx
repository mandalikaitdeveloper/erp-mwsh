/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
vi.mock("@/features/forecast/recipe/recipe.service", () => ({ exportCsv: vi.fn(), exportRows: vi.fn(), detail: vi.fn() }));
import * as service from "@/features/forecast/recipe/recipe.service";
import { useActionRecipeExport } from "@/features/forecast/recipe/use.recipe";
function wrapper({ children }: { children: ReactNode }) { return <QueryClientProvider client={new QueryClient({ defaultOptions: { mutations: { retry: false } } })}>{children}</QueryClientProvider>; }
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.clearAllMocks(); });
describe("recipe export actions", () => {
    it("exports only scope/search/sort and always revokes the object URL", async () => {
        vi.mocked(service.exportCsv).mockResolvedValue(new Blob(["csv"]));
        const revoke = vi.fn(); vi.stubGlobal("URL", { createObjectURL: vi.fn(() => "blob:recipe"), revokeObjectURL: revoke });
        vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => { throw new Error("download failed"); });
        const { result } = renderHook(() => useActionRecipeExport(), { wrapper });
        await act(async () => { await result.current.download({ recipe_state: "without_recipe", search: "A", sortBy: "fg_code", sortOrder: "asc", page: 3, take: 10 }); });
        expect(service.exportCsv).toHaveBeenCalledWith({ recipe_state: "without_recipe", search: "A", sortBy: "fg_code", sortOrder: "asc" });
        expect(revoke).toHaveBeenCalledWith("blob:recipe");
    });
    it("passes the FG status filter to the CSV and print services", async () => {
        vi.mocked(service.exportCsv).mockResolvedValue(new Blob(["csv"]));
        vi.mocked(service.exportRows).mockResolvedValue([]);
        vi.stubGlobal("URL", { createObjectURL: vi.fn(() => "blob:recipe"), revokeObjectURL: vi.fn() });
        vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
        vi.spyOn(window, "open").mockReturnValue({ document: { open: vi.fn(), write: vi.fn(), close: vi.fn() }, close: vi.fn() } as unknown as Window);
        const { result } = renderHook(() => useActionRecipeExport(), { wrapper });
        await act(async () => { await result.current.download({ recipe_state: "with_recipe", fg_status: "DISCONTINUE", page: 2 }); });
        expect(service.exportCsv).toHaveBeenCalledWith(expect.objectContaining({ fg_status: "DISCONTINUE" }));
        await act(async () => { await result.current.printList({ recipe_state: "with_recipe", fg_status: "DISCONTINUE" }); });
        expect(service.exportRows).toHaveBeenCalledWith(expect.objectContaining({ fg_status: "DISCONTINUE" }));
    });
    it("opens synchronously before report fetch and closes on failure", async () => {
        const close = vi.fn(); const open = vi.spyOn(window, "open").mockReturnValue({ close } as unknown as Window);
        vi.mocked(service.exportRows).mockRejectedValue(new Error("offline"));
        const { result } = renderHook(() => useActionRecipeExport(), { wrapper });
        await act(async () => { const request = result.current.printList({ recipe_state: "with_recipe" }); expect(open).toHaveBeenCalledTimes(1); await request; });
        expect(close).toHaveBeenCalledTimes(1);
    });
    it("does not fetch a report when the popup is blocked", async () => {
        vi.spyOn(window, "open").mockReturnValue(null);
        const { result } = renderHook(() => useActionRecipeExport(), { wrapper });
        await act(async () => { await result.current.printList({ recipe_state: "with_recipe" }); });
        expect(service.exportRows).not.toHaveBeenCalled();
    });
    it("releases pending when opening the popup throws and permits another attempt", async () => {
        const open = vi.spyOn(window, "open").mockImplementationOnce(() => { throw new Error("popup unavailable"); }).mockReturnValue(null);
        const { result } = renderHook(() => useActionRecipeExport(), { wrapper });
        await act(async () => { await result.current.printList({ recipe_state: "with_recipe" }); });
        expect(result.current.pending).toBe(false);
        await act(async () => { await result.current.printList({ recipe_state: "with_recipe" }); });
        expect(open).toHaveBeenCalledTimes(2);
        expect(service.exportRows).not.toHaveBeenCalled();
    });
    it("prints current full detail rather than a list row", async () => {
        const write = vi.fn(); const close = vi.fn();
        vi.spyOn(window, "open").mockReturnValue({ document: { open: vi.fn(), write, close: vi.fn() }, close } as unknown as Window);
        vi.mocked(service.detail).mockResolvedValue({ fg_slug: "a", fg_code: "A", fg_name: "FG", fg_unit: null, description: null, item_count: 2, updated_by: null, updated_at: new Date(), items: [true, false].map(flag => ({ rm_slug: "rm", rm_name: "RM", rm_barcode: "00123", rm_unit: "KG", quantity: 1, use_size_calc: flag })) });
        const { result } = renderHook(() => useActionRecipeExport(), { wrapper });
        await act(async () => { await result.current.printSingle("a"); });
        expect(service.detail).toHaveBeenCalledWith("a"); expect(write.mock.calls[0]?.[0]).toContain("Tidak"); expect(close).not.toHaveBeenCalled();
    });
});
