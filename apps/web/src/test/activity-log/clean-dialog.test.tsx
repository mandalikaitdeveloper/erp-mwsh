/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createElement, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider as JotaiProvider } from "jotai";
import { CleanActivityLogDialog } from "@/features/activity-log/components/clean-dialog";

const { mutateMock, resetJobMock } = vi.hoisted(() => ({
    mutateMock: vi.fn(),
    resetJobMock: vi.fn(),
}));

vi.mock("@/features/activity-log/use.activity-log", () => ({
    useActionCleanActivityLogs: () => ({
        mutate: mutateMock,
        isPending: false,
        jobId: null,
        resetJob: resetJobMock,
    }),
    useCleanStatus: () => ({ data: undefined }),
}));

const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });

function Wrapper({ children }: { children: ReactNode }) {
    return createElement(
        QueryClientProvider,
        { client: qc },
        createElement(JotaiProvider, null, children),
    );
}

function renderDialog() {
    return render(
        createElement(CleanActivityLogDialog, { open: true, onClose: () => {} }),
        { wrapper: Wrapper },
    );
}

describe("CleanActivityLogDialog", () => {
    afterEach(() => vi.clearAllMocks());

    it("offers the presets 365, 730 and 1095 hari and no Semua log option", () => {
        renderDialog();

        expect(screen.getByRole("button", { name: "365 hari" })).toBeDefined();
        expect(screen.getByRole("button", { name: "730 hari" })).toBeDefined();
        expect(screen.getByRole("button", { name: "1095 hari" })).toBeDefined();
        expect(screen.queryByText("Semua log")).toBeNull();
    });

    it("shows Minimal 365 hari and does not clean when the custom value is 364", async () => {
        renderDialog();

        fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "364" } });
        fireEvent.click(screen.getByRole("button", { name: "Bersihkan" }));

        expect(await screen.findByText("Minimal 365 hari")).toBeDefined();
        expect(mutateMock).not.toHaveBeenCalled();
    });

    it("sends exactly { mode: olderThan, days: 730 } after choosing the 730 hari preset", async () => {
        renderDialog();

        fireEvent.click(screen.getByRole("button", { name: "730 hari" }));
        fireEvent.click(screen.getByRole("button", { name: "Bersihkan" }));

        await waitFor(() => {
            expect(mutateMock).toHaveBeenCalledWith(
                { mode: "olderThan", days: 730 },
                expect.any(Object),
            );
        });
    });
});
