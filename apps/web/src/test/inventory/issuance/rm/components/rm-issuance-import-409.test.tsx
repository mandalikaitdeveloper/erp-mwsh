/** @vitest-environment jsdom */
import type { ReactNode } from "react";
import { createStore, Provider } from "jotai";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { rmIssuanceEnabledAtom } from "@/features/auth/auth.store";
import * as authService from "@/features/auth/auth.service";
import { ApiClientError } from "@/lib/api";
import { makeIssuanceUser, seedRmIssuance } from "../rm-issuance-flag";

vi.mock("@tanstack/react-router", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@tanstack/react-router")>();
    return {
        ...actual,
        useNavigate: () => vi.fn(),
        Link: ({ children, to }: { children: ReactNode; to: string }) => <a href={to}>{children}</a>,
    };
});

// The real import hooks and the real `useRmIssuanceDisabled` run here; only the HTTP services and the channel list are faked.
vi.mock("@/features/inventory/issuance/rm/import/import.service", () => ({
    preview: vi.fn(),
    getPreview: vi.fn(),
    execute: vi.fn(),
    getStatus: vi.fn(),
}));

vi.mock("@/features/inventory/issuance/rm/use.issuance", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/features/inventory/issuance/rm/use.issuance")>();
    return { ...actual, useActiveChannels: () => ({ options: [{ value: "ALL", label: "ALL" }], isLoading: false, isError: false }) };
});

import { RMIssuanceImport } from "@/features/inventory/issuance/rm/import/components";
import * as importService from "@/features/inventory/issuance/rm/import/import.service";

const previewMock = vi.mocked(importService.preview);
const executeMock = vi.mocked(importService.execute);

const INFO = "RM Issuance nonaktif karena FG Forecast aktif";
const PREVIEW = {
    import_id: "11111111-1111-4111-8111-111111111111",
    total: 1,
    valid: 1,
    invalid: 0,
    created_at: 0,
    rows: [{ rm_slug: "rm-1", barcode: "RM-001", qty: 1.5, errors: [] }],
};
const disabled = () => new ApiClientError(409, INFO, { success: false, code: "RM_ISSUANCE_DISABLED" });

function renderPage() {
    const store = createStore();
    seedRmIssuance(store, true);
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    render(
        <QueryClientProvider client={queryClient}>
            <Provider store={store}>
                <RMIssuanceImport />
            </Provider>
        </QueryClientProvider>,
    );
    return { store };
}

function dropCsv() {
    fireEvent.drop(screen.getByTestId("rm-issuance-import-dropzone"), {
        dataTransfer: { files: [new File(["BARCODE,QTY\nRM-001,1.5"], "issuance.csv", { type: "text/csv" })] },
    });
}

function expectInfoPageOnly() {
    expect(screen.getByRole("alert").textContent).toContain(INFO);
    expect(screen.getByRole("alert").textContent).toContain("Kebutuhan RM dihitung dari FG Forecast dan BOM.");
    expect(screen.queryAllByRole("button")).toHaveLength(0);
    expect(screen.queryByTestId("rm-issuance-import-dropzone")).toBeNull();
}

beforeEach(() => {
    vi.spyOn(authService, "me").mockResolvedValue({ account: makeIssuanceUser(false) } as never);
});

afterEach(() => {
    vi.clearAllMocks();
    vi.restoreAllMocks();
});

describe("import wizard answers 409 RM_ISSUANCE_DISABLED (BR3, BR4, AC36)", () => {
    test("a preview that answers 409 sets the flag false and the page shows the info page", async () => {
        previewMock.mockRejectedValueOnce(disabled());
        const { store } = renderPage();
        expect(store.get(rmIssuanceEnabledAtom)).toBe(true);

        dropCsv();

        await waitFor(() => expect(store.get(rmIssuanceEnabledAtom)).toBe(false));
        await waitFor(() => expectInfoPageOnly());
        expect(previewMock).toHaveBeenCalledTimes(1);
    });

    test("an execute that answers 409 without a jobId sets the flag false and the page shows the info page", async () => {
        previewMock.mockResolvedValueOnce(PREVIEW as never);
        executeMock.mockRejectedValueOnce(disabled());
        const { store } = renderPage();
        dropCsv();
        fireEvent.click(await screen.findByRole("button", { name: "Jalankan Import" }));

        await waitFor(() => expect(store.get(rmIssuanceEnabledAtom)).toBe(false));
        await waitFor(() => expectInfoPageOnly());
        expect(executeMock).toHaveBeenCalledTimes(1);
    });
});
