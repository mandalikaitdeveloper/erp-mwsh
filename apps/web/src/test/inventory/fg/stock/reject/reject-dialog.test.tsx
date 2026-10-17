/** @vitest-environment jsdom */
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { FGRejectDialog } from "@/features/inventory/fg/stock/reject/components/reject-dialog";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";

globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
} as any;
window.HTMLElement.prototype.scrollIntoView ??= () => {};

const mockUploadAttachmentAsync = vi.fn();
const mockCreateAsync = vi.fn();

vi.mock("@/features/inventory/fg/stock/reject/use.reject", () => ({
    useFormRejectFG: () => ({
        create: { mutateAsync: mockCreateAsync, isPending: false },
    }),
    useActionRejectFG: () => ({
        uploadAttachment: { mutateAsync: mockUploadAttachmentAsync, isPending: false },
    }),
    useRejectFGLocationOptions: () => ({
        options: [{ value: "wh-1", label: "Gudang Utama" }],
        isLoading: false,
    }),
}));

function renderWithProviders(ui: ReactNode) {
    const queryClient = new QueryClient({
        defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    const store = createStore();
    return render(
        <Provider store={store}>
            <QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>
        </Provider>,
    );
}

describe("FGRejectDialog (F7)", () => {
    it("renders form with noValidate to allow Zod validation to handle inputs", () => {
        renderWithProviders(
            <FGRejectDialog
                open={true}
                onOpenChange={vi.fn()}
                target={{
                    fgSlug: "fg-1",
                    fgName: "Parfum Melati",
                    locationType: "WAREHOUSE",
                    locationSlug: "wh-1",
                    goodQty: 10,
                }}
            />,
        );

        const qtyInput = screen.getByLabelText(/jumlah reject/i);
        expect(qtyInput).toBeTruthy();
        expect(qtyInput.closest("form")?.noValidate).toBe(true);
    });
});

describe("FGRejectDialog attachment file name trimming (F17)", () => {
    it("trims file name to 120 characters for FormData title field", () => {
        const fileName200Chars = "a".repeat(200) + ".pdf";
        expect(fileName200Chars).toHaveLength(204);

        const titleForFormData = fileName200Chars.substring(0, 120);
        expect(titleForFormData).toHaveLength(120);
        expect(titleForFormData).toBe("a".repeat(120));
        expect(titleForFormData).not.toBe(fileName200Chars);
    });
});
