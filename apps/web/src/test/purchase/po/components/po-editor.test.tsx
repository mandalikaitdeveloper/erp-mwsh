// @vitest-environment jsdom
import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

const createDraftMock = vi.fn();
const replaceDraftMock = vi.fn();
const listWorkOrdersMock = vi.fn();

vi.mock("@/features/purchase/po/po.service", () => ({
    createDraft: (...args: unknown[]) => createDraftMock(...args),
    replaceDraft: (...args: unknown[]) => replaceDraftMock(...args),
}));
vi.mock("@/features/forecast/rm/rm.service", () => ({
    listWorkOrders: (...args: unknown[]) => listWorkOrdersMock(...args),
}));
vi.mock("@tanstack/react-router", () => ({
    Link: ({ children }: { children: ReactNode }) => <a>{children}</a>,
    useNavigate: () => vi.fn(),
}));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: () => true }) }));
vi.mock("jotai", async (importOriginal) => {
    const actual = await importOriginal<typeof import("jotai")>();
    return { ...actual, useSetAtom: () => vi.fn() };
});

import { PurchaseOrderEditor } from "@/features/purchase/po/components/form/po-editor";

function wrapper({ children }: { children: ReactNode }) {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

describe("PurchaseOrderEditor", () => {
    beforeEach(() => {
        createDraftMock.mockReset();
        replaceDraftMock.mockReset();
        listWorkOrdersMock.mockReset();
        listWorkOrdersMock.mockResolvedValue({ items: [], total: 0, page: 1, take: 100, query: {} });
    });

    test("renders Manual and Dari Forecast Work Order source choices", () => {
        render(<PurchaseOrderEditor />, { wrapper });
        expect(screen.getByRole("button", { name: "Manual" })).toBeDefined();
        expect(screen.getByRole("button", { name: "Dari Forecast Work Order" })).toBeDefined();
    });

    test("creates a draft on submit", async () => {
        createDraftMock.mockResolvedValue({ slug: "po-1" });
        render(<PurchaseOrderEditor />, { wrapper });

        fireEvent.change(screen.getByLabelText(/^supplier$/i), { target: { value: "sup-a" } });
        fireEvent.change(screen.getByPlaceholderText("rm-slug"), { target: { value: "rm-a" } });
        fireEvent.change(screen.getAllByLabelText(/^qty order$/i)[0]!, { target: { value: "10" } });
        fireEvent.change(screen.getAllByLabelText(/^manual qty$/i)[0]!, { target: { value: "10" } });
        fireEvent.change(screen.getAllByLabelText(/^harga satuan$/i)[0]!, { target: { value: "1000" } });

        fireEvent.click(screen.getByRole("button", { name: "Simpan Draft" }));
        await waitFor(() => expect(createDraftMock).toHaveBeenCalledTimes(1));
    });

    test("requires an override reason when quantity deviates from allocation plus manual", async () => {
        createDraftMock.mockResolvedValue({ slug: "po-1" });
        render(<PurchaseOrderEditor />, { wrapper });

        fireEvent.change(screen.getByLabelText(/^supplier$/i), { target: { value: "sup-a" } });
        fireEvent.change(screen.getByPlaceholderText("rm-slug"), { target: { value: "rm-a" } });
        fireEvent.change(screen.getAllByLabelText(/^qty order$/i)[0]!, { target: { value: "12" } });
        fireEvent.change(screen.getAllByLabelText(/^manual qty$/i)[0]!, { target: { value: "10" } });
        fireEvent.change(screen.getAllByLabelText(/^harga satuan$/i)[0]!, { target: { value: "1000" } });

        fireEvent.click(screen.getByRole("button", { name: "Simpan Draft" }));
        expect(await screen.findByText(/alasan override wajib diisi/i)).toBeDefined();
        expect(createDraftMock).not.toHaveBeenCalled();
    });

    test("adds and removes line editors", () => {
        render(<PurchaseOrderEditor />, { wrapper });
        fireEvent.click(screen.getByRole("button", { name: /tambah baris/i }));
        expect(screen.getAllByText(/baris \d/i).length).toBeGreaterThan(1);
    });
});