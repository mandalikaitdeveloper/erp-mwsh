/** @vitest-environment jsdom */
import { QueryClient, QueryClientProvider, type QueryClient as QueryClientType } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import * as importService from "@/features/production/recipe/import/import.service";
import { useActionRecipeImport, useRecipeImportStatus } from "@/features/production/recipe/import/use.import";
import { PRODUCTION_RECIPE_KEY } from "@/features/production/recipe/recipe.queries";
import { errorAtom, notificationAtom } from "@/shared/store";
import {
    ResponseProductionRecipeImportPreviewSchema,
    ResponseProductionRecipeImportStatusSchema,
} from "@erp/shared/production/recipe/import/import.schema";

vi.mock("@/features/production/recipe/import/import.service", () => ({
    preview: vi.fn(),
    getPreview: vi.fn(),
    execute: vi.fn(),
    getStatus: vi.fn(),
}));

const IMPORT_ID = "11111111-1111-4111-8111-111111111111";
const EXECUTE_FAILED_MESSAGE = "Import belum dijalankan. Coba lagi.";

type Store = ReturnType<typeof createStore>;

function previewFixture() {
    return ResponseProductionRecipeImportPreviewSchema.parse({
        import_id: IMPORT_ID,
        payload_hash: "a".repeat(64),
        total_fg: 0,
        total_rows: 0,
        valid_fg: 0,
        invalid_fg: 0,
        orphan_rows: 0,
        warning_rows: 0,
        rows: [],
        groups: [],
        orphan_errors: [],
    });
}

function wrapperWith(client: QueryClientType, store: Store) {
    return function Wrapper({ children }: { children: ReactNode }) {
        return (
            <QueryClientProvider client={client}>
                <JotaiProvider store={store}>{children}</JotaiProvider>
            </QueryClientProvider>
        );
    };
}

function freshClient() {
    return new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
}

function statusOf(state: "queued" | "active" | "completed" | "failed") {
    return ResponseProductionRecipeImportStatusSchema.parse({
        import_id: IMPORT_ID,
        state,
        progress: 100,
        attempts_made: 1,
        failed_reason: null,
        result: {
            import_id: IMPORT_ID, total_fg: 1, total_rows: 1, created: 1, replaced: 0, appended: 0, skipped_fg: 0,
            rows_applied: 1, rows_skipped: 0, not_created_pair_only: 0, groups: [], orphan_errors: [],
        },
    });
}

afterEach(() => {
    vi.clearAllMocks();
});

describe("useActionRecipeImport", () => {
    it("passes the chosen file to the preview service", async () => {
        const store = createStore();
        vi.mocked(importService.preview).mockResolvedValueOnce(previewFixture());
        const { result } = renderHook(() => useActionRecipeImport(), { wrapper: wrapperWith(freshClient(), store) });
        const file = new File(["x"], "resep.csv", { type: "text/csv" });

        await act(async () => {
            await result.current.preview.mutateAsync(file);
        });

        expect(vi.mocked(importService.preview).mock.calls).toEqual([[file]]);
    });

    it("sends the import id and the mode, then announces the queued job", async () => {
        const store = createStore();
        vi.mocked(importService.execute).mockResolvedValueOnce({ import_id: IMPORT_ID, state: "queued" });
        const { result } = renderHook(() => useActionRecipeImport(), { wrapper: wrapperWith(freshClient(), store) });

        await act(async () => {
            await result.current.execute.mutateAsync({ importId: IMPORT_ID, mode: "append" });
        });

        expect(vi.mocked(importService.execute).mock.calls).toEqual([[IMPORT_ID, "append"]]);
        expect(store.get(notificationAtom).message).toBe("Import diproses di latar belakang");
    });

    it("shows the fixed message when execute fails, not the server text", async () => {
        const store = createStore();
        vi.mocked(importService.execute).mockRejectedValueOnce(new ApiClientError(409, "Teks server yang mentah", { code: "CONFLICT" }));
        const { result } = renderHook(() => useActionRecipeImport(), { wrapper: wrapperWith(freshClient(), store) });

        await act(async () => {
            await result.current.execute.mutateAsync({ importId: IMPORT_ID, mode: "replace" }).catch(() => undefined);
        });

        expect(store.get(errorAtom).message).toBe(EXECUTE_FAILED_MESSAGE);
    });

    it("shows no failure toast when the answer of execute is lost, because the job may be queued (FS12)", async () => {
        const store = createStore();
        vi.mocked(importService.execute).mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new TypeError("Failed to fetch")));
        const { result } = renderHook(() => useActionRecipeImport(), { wrapper: wrapperWith(freshClient(), store) });

        await act(async () => {
            await result.current.execute.mutateAsync({ importId: IMPORT_ID, mode: "append" }).catch(() => undefined);
        });

        expect(store.get(errorAtom).message).toBe("");
    });
});

describe("useRecipeImportStatus", () => {
    it("reports done when the job completed", async () => {
        const store = createStore();
        vi.mocked(importService.getStatus).mockResolvedValue(statusOf("completed"));
        const { result } = renderHook(() => useRecipeImportStatus(IMPORT_ID), { wrapper: wrapperWith(freshClient(), store) });

        await waitFor(() => expect(result.current.done).toBe(true));
        expect(result.current.failed).toBe(false);
    });

    it("invalidates the production recipe root once when the job completes", async () => {
        const store = createStore();
        const client = freshClient();
        const spy = vi.spyOn(client, "invalidateQueries");
        vi.mocked(importService.getStatus).mockResolvedValue(statusOf("completed"));
        const { result, rerender } = renderHook(() => useRecipeImportStatus(IMPORT_ID), { wrapper: wrapperWith(client, store) });

        await waitFor(() => expect(result.current.done).toBe(true));
        rerender();

        expect(spy.mock.calls).toEqual([[{ queryKey: [PRODUCTION_RECIPE_KEY], type: "all" }]]);
    });
});
