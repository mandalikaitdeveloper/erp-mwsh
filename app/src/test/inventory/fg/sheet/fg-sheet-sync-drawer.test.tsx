/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import type { ReactNode } from "react";

vi.mock("@/features/inventory/fg/sheet/sheet.service", () => ({
    resyncOne: vi.fn(),
    resyncFailed: vi.fn(),
    resyncAll: vi.fn(),
    getResyncAllStatus: vi.fn(),
}));

import * as sheetService from "@/features/inventory/fg/sheet/sheet.service";
import { FGSheetSyncDrawer } from "@/features/inventory/fg/components/fg-sheet-sync-drawer";
import { sheetSyncDisabledAtom } from "@/features/inventory/fg/sheet/use.sheet";
import { ApiClientError } from "@/lib/api";

function renderDrawer(opts: { open?: boolean; disabled?: boolean } = {}) {
    const store = createStore();
    if (opts.disabled) store.set(sheetSyncDisabledAtom, true);
    const qc = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    const Wrapper = ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={qc}>
            <JotaiProvider store={store}>{children}</JotaiProvider>
        </QueryClientProvider>
    );
    const onOpenChange = vi.fn();
    const utils = render(
        <Wrapper>
            <FGSheetSyncDrawer open={opts.open ?? true} onOpenChange={onOpenChange} />
        </Wrapper>,
    );
    return { ...utils, onOpenChange, store };
}

beforeEach(() => {
    vi.mocked(sheetService.resyncFailed).mockReset();
    vi.mocked(sheetService.resyncAll).mockReset();
    vi.mocked(sheetService.getResyncAllStatus).mockReset();
    // Default: no resync-all job running → status query 404s on drawer open.
    vi.mocked(sheetService.getResyncAllStatus).mockRejectedValue(
        new ApiClientError(404, "Job resync tidak ditemukan", undefined),
    );
});

afterEach(() => {
    cleanup();
});

describe("FGSheetSyncDrawer", () => {
    it("renders resync-failed and resync-all buttons when open", () => {
        renderDrawer({ open: true });
        expect(screen.getByRole("button", { name: /resync semua kegagalan/i })).toBeDefined();
        expect(screen.getByRole("button", { name: /sync ulang seluruh sheet/i })).toBeDefined();
    });

    it("calls resyncFailed and shows last result on success", async () => {
        vi.mocked(sheetService.resyncFailed).mockResolvedValueOnce({ enqueued: 2, total: 5 });
        renderDrawer({ open: true });

        await act(async () => {
            fireEvent.click(screen.getByRole("button", { name: /resync semua kegagalan/i }));
        });

        expect(sheetService.resyncFailed).toHaveBeenCalledTimes(1);
        // The component should display last result (enqueued/total) via mutation.data
        expect(await screen.findByText("2")).toBeDefined();
        expect(screen.getByText("5")).toBeDefined();
    });

    it("shows 503 banner and disables button when sheetSyncDisabledAtom=true", () => {
        renderDrawer({ open: true, disabled: true });
        const btn = screen.getByRole("button", { name: /resync semua kegagalan/i }) as HTMLButtonElement;
        expect(btn.disabled).toBe(true);
        expect(screen.getByText(/sheet sync nonaktif/i)).toBeDefined();
    });

    it("renders the progress bar with live counters after starting a resync-all", async () => {
        vi.mocked(sheetService.resyncAll).mockResolvedValueOnce({
            jobId: "fg-sheet-resync-all",
            state: "queued",
        });
        vi.mocked(sheetService.getResyncAllStatus).mockReset();
        vi.mocked(sheetService.getResyncAllStatus).mockResolvedValue({
            jobId: "fg-sheet-resync-all",
            state: "active",
            synced: 7500,
            total: 12000,
            percent: 62.5,
        });

        renderDrawer({ open: true });

        await act(async () => {
            fireEvent.click(screen.getByRole("button", { name: /sync ulang seluruh sheet/i }));
        });

        expect(await screen.findByText("7500/12000 (62.5%)")).toBeDefined();
        // "Sinkronisasi berjalan" shows on both the button and the state label.
        expect(screen.getAllByText(/sinkronisasi berjalan/i).length).toBeGreaterThan(0);
    });
});
