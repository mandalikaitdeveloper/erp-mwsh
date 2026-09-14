/** @vitest-environment jsdom */
import { describe, expect, it, vi, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { createElement, type ReactNode } from "react";
import { UnitFormDialog } from "@/features/master/unit/components/unit-form-dialog";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider as JotaiProvider } from "jotai";
import { ApiClientError } from "@/lib/api";

const { createMock, updateMock } = vi.hoisted(() => ({
    createMock: vi.fn(),
    updateMock: vi.fn(),
}));

vi.mock("@/features/master/unit/use.unit", () => ({
    useInventoryUnit: () => ({ unit: null }),
    useFormInventoryUnit: () => ({
        create: { mutateAsync: createMock, isPending: false },
        update: { mutateAsync: updateMock, isPending: false },
    })
}));

const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });

function Wrapper({ children }: { children: ReactNode }) {
    return createElement(
        QueryClientProvider,
        { client: qc },
        createElement(JotaiProvider, null, children),
    );
}

describe("UnitFormDialog", () => {
    afterEach(() => vi.clearAllMocks());

    it("submits name only payload", async () => {
        render(createElement(UnitFormDialog, { id: null, open: true, onOpenChange: () => {} }), { wrapper: Wrapper });
        const input = screen.getByPlaceholderText("Kilogram");
        fireEvent.change(input, { target: { value: "Gram" } });
        
        const btn = screen.getByRole("button", { name: "Tambah" });
        fireEvent.click(btn);

        await waitFor(() => {
            expect(createMock).toHaveBeenCalledWith({ name: "Gram" });
        });
    });

    it("displays ApiClientError field mapping", async () => {
        createMock.mockRejectedValueOnce(
            new ApiClientError(400, "Bad Request", { details: [{ path: "name", message: "Nama sudah digunakan" }] })
        );
        render(createElement(UnitFormDialog, { id: null, open: true, onOpenChange: () => {} }), { wrapper: Wrapper });
        const input = screen.getByPlaceholderText("Kilogram");
        fireEvent.change(input, { target: { value: "Gram" } });
        fireEvent.click(screen.getByRole("button", { name: "Tambah" }));

        await waitFor(() => {
            expect(screen.getByText("Nama sudah digunakan")).toBeDefined();
        });
    });
});
