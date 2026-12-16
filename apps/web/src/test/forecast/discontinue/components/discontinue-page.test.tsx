/** @vitest-environment jsdom */
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { PERMISSIONS } from "@/shared/permissions";
import { ApiOutcomeUnknownError } from "@/lib/api";
import type { DiscontinueTab } from "@/features/forecast/discontinue/discontinue-search.schema";
import { makeTable, materialRow, PERIOD, withUser } from "./discontinue.fixtures";

const MATERIAL_QUERY = { ...PERIOD, page: 1, take: 20, order: "asc" as const };

const mocks = vi.hoisted(() => ({ saveWorkOrders: vi.fn(), useDiscontinueMaterials: vi.fn() }));

vi.mock("@/components/providers/page-title", () => ({ usePageTitle: () => undefined }));
vi.mock("@/components/ui/form/month-picker", () => ({ MonthPicker: () => <div /> }));
vi.mock("@/features/auth/use.auth", () => ({ useAuthQuery: () => ({ user: { id: "u1" } }) }));
vi.mock("@/features/forecast/discontinue/sign-off/use.sign-off", () => ({ useDiscontinueSignOff: () => ({ data: { stage: "DRAFT" } }) }));
vi.mock("@/features/forecast/discontinue/components/material-sign-off", () => ({ MaterialSignOff: () => <div /> }));
vi.mock("@/features/forecast/discontinue/components/fg-tab", () => ({ FgTab: () => <div>fg-tab</div> }));
// The tab lives in state so a click on a trigger really mounts and unmounts the tab contents.
vi.mock("@/features/forecast/discontinue/use.discontinue", () => ({
    useDiscontinueTableState: () => {
        const [tab, setTab] = useState<DiscontinueTab>("material");
        return makeTable({ tab, setTab, fgQuery: null, materialQuery: MATERIAL_QUERY });
    },
}));
vi.mock("@/features/forecast/discontinue/discontinue.service", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/features/forecast/discontinue/discontinue.service")>()),
    saveWorkOrders: mocks.saveWorkOrders,
}));
// The real save hook and slot run; only the material read is faked.
vi.mock("@/features/forecast/discontinue/use.discontinue-material", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/features/forecast/discontinue/use.discontinue-material")>()),
    useDiscontinueMaterials: mocks.useDiscontinueMaterials,
}));

import { ForecastDiscontinue } from "@/features/forecast/discontinue/components";

const WRITE = [PERMISSIONS.forecastRm.read, PERMISSIONS.forecastRm.workOrderWrite];

function renderPage() {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(withUser(WRITE, <QueryClientProvider client={client}><ForecastDiscontinue /></QueryClientProvider>));
}

// The open dialog hides the tab list from the accessibility tree; the tab still changes through the URL (back/forward).
const switchTab = (name: string) => fireEvent.mouseDown(screen.getByRole("tab", { name, hidden: true }), { button: 0, ctrlKey: false });

afterEach(() => vi.resetAllMocks());

describe("ForecastDiscontinue page: Work Order save attempt (FS12)", () => {
    it("keeps an uncertain attempt across a tab switch: the dialog shows again and the resend uses the same key and payload", async () => {
        mocks.useDiscontinueMaterials.mockReturnValue({
            data: { items: [materialRow()], total: 1, page: 1, take: 20, query: MATERIAL_QUERY },
            isLoading: false,
            isError: false,
            error: null,
            refetch: vi.fn(),
        });
        mocks.saveWorkOrders
            .mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new TypeError("lost")))
            .mockResolvedValueOnce({ created: 1, updated: 0, deleted: 0, skipped: [], replayed: true });

        renderPage();
        fireEvent.click(screen.getByRole("button", { name: "Simpan Work Order" }));
        fireEvent.click(await screen.findByRole("button", { name: "Simpan" }));
        expect(await screen.findByText("Status penyimpanan belum pasti")).toBeTruthy();
        const firstBody = mocks.saveWorkOrders.mock.calls[0]?.[0];
        expect(firstBody).toMatchObject(PERIOD);

        // The dialog is modal: leave through the tab list by unmounting the Material tab contents.
        await act(async () => { switchTab("FG Discontinue"); });
        await waitFor(() => expect(screen.getByText("fg-tab")).toBeTruthy());
        await act(async () => { switchTab("Kebutuhan Material"); });

        expect(await screen.findByText("Status penyimpanan belum pasti")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));

        await waitFor(() => expect(mocks.saveWorkOrders).toHaveBeenCalledTimes(2));
        expect(mocks.saveWorkOrders.mock.calls[1]?.[0]).toEqual(firstBody);
        expect(mocks.saveWorkOrders.mock.calls[1]?.[0].idempotency_key).toBe(firstBody.idempotency_key);
    });
});
