/** @vitest-environment jsdom */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider, matchQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { ResponseFGRecipeImportPreviewDTO, ResponseFGRecipeImportStatusDTO } from "@erp/shared/forecast/recipe/import/import.schema";
vi.mock("@/features/forecast/recipe/import/import.service", () => ({ preview: vi.fn(), execute: vi.fn(), getPreview: vi.fn(), getStatus: vi.fn() }));
import * as service from "@/features/forecast/recipe/import/import.service";
import { useRecipeImportWizard, useRecipeImportStatus } from "@/features/forecast/recipe/import/use.import";
const id = "00000000-0000-4000-8000-000000000001";
const preview: ResponseFGRecipeImportPreviewDTO = { import_id: id, payload_hash: "a".repeat(64), total_fg: 1, total_rows: 1, valid_fg: 1, invalid_fg: 0, orphan_rows: 0, rows: [], groups: [], orphan_errors: [] };
const status: ResponseFGRecipeImportStatusDTO = { import_id: id, state: "failed", progress: 50, attempts_made: 3, failed_reason: "Gagal", result: { import_id: id, total_fg: 1, total_rows: 1, created: 1, replaced: 0, appended: 0, skipped_fg: 0, rows_applied: 1, rows_skipped: 0, groups: [], orphan_errors: [] } };
function setup() {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    return { client, wrapper: ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider> };
}
beforeEach(() => {
    vi.clearAllMocks(); vi.mocked(service.preview).mockResolvedValue(preview);
    vi.mocked(service.execute).mockResolvedValue({ import_id: id, state: "queued" });
    vi.mocked(service.getStatus).mockResolvedValue(status);
});
describe("recipe import hooks", () => {
    it("empty ID cannot call transport even through manual refetch", async () => {
        const { wrapper } = setup(); const { result } = renderHook(() => useRecipeImportStatus(""), { wrapper });
        await act(async () => { await result.current.refetch(); });
        expect(service.getStatus).not.toHaveBeenCalled();
    });
    it("invalidates both projections exactly once on terminal partial failure", async () => {
        const { client, wrapper } = setup(); const invalidate = vi.spyOn(client, "invalidateQueries");
        const { result } = renderHook(() => useRecipeImportStatus(id), { wrapper });
        await waitFor(() => expect(result.current.failed).toBe(true));
        expect(invalidate).toHaveBeenCalledWith({ queryKey: ["forecast.recipes"], type: "all" });
        for (const section of ["list", "workorders", "open-po"]) {
            const query = client.getQueryCache().build(client, { queryKey: ["forecast-rm", section] });
            expect(invalidate.mock.calls.filter(([filter]) => matchQuery(filter ?? {}, query))).toHaveLength(1);
        }
        for (const queryKey of [["forecast-rm", "run", "job"], ["unrelated", "list"]]) {
            const query = client.getQueryCache().build(client, { queryKey });
            expect(invalidate.mock.calls.filter(([filter]) => matchQuery(filter ?? {}, query))).toHaveLength(0);
        }
        expect(invalidate).toHaveBeenCalledWith({ queryKey: ["forecast.recipe.bom"], type: "all" });
        await act(async () => { await result.current.refetch(); }); expect(invalidate).toHaveBeenCalledTimes(3);
    });
    it.each(["replace", "append"] as const)("requires explicit mode and sends %s exactly", async mode => {
        const { wrapper } = setup(); const { result } = renderHook(() => useRecipeImportWizard(), { wrapper });
        act(() => result.current.selectFile(new File(["csv"], "r.csv")));
        await act(async () => { await result.current.upload(); await result.current.execute(); });
        expect(service.execute).not.toHaveBeenCalled();
        act(() => result.current.setMode(mode)); await act(async () => { await result.current.execute(); });
        expect(service.execute).toHaveBeenCalledWith({ import_id: id, mode });
        act(() => result.current.selectFile(new File(["new"], "new.csv")));
        expect(result.current.mode).toBeNull(); expect(result.current.importId).toBe(""); expect(result.current.step).toBe("upload");
    });
    it("ignores a preview response from before restart", async () => {
        let finish!: (value: ResponseFGRecipeImportPreviewDTO) => void;
        vi.mocked(service.preview).mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
        const { wrapper } = setup(); const { result } = renderHook(() => useRecipeImportWizard(), { wrapper });
        act(() => result.current.selectFile(new File(["csv"], "old.csv")));
        let request!: Promise<void>; act(() => { request = result.current.upload(); });
        act(() => result.current.restart()); await act(async () => { finish(preview); await request; });
        expect(result.current.step).toBe("upload"); expect(result.current.importId).toBe("");
    });
    it("ignores an enqueue response from before restart", async () => {
        let finish!: (value: { import_id: string; state: "queued" }) => void;
        vi.mocked(service.execute).mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
        const { wrapper } = setup(); const { result } = renderHook(() => useRecipeImportWizard(), { wrapper });
        act(() => result.current.selectFile(new File(["csv"], "old.csv")));
        await act(async () => { await result.current.upload(); }); act(() => result.current.setMode("append"));
        let request!: Promise<void>; act(() => { request = result.current.execute(); });
        act(() => result.current.restart()); await act(async () => { finish({ import_id: id, state: "queued" }); await request; });
        expect(result.current.step).toBe("upload"); expect(service.getStatus).not.toHaveBeenCalled();
    });
});
