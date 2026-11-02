// @vitest-environment jsdom
import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

const requestCorrectionMock = vi.fn();
vi.mock("@/features/purchase/po/po.service", () => ({
    requestPurchaseOrderCorrection: (...args: unknown[]) => requestCorrectionMock(...args),
    detail: vi.fn(),
}));
vi.mock("jotai", async () => {
    const actual = await vi.importActual<typeof import("jotai")>("jotai");
    return { ...actual, useSetAtom: () => vi.fn() };
});

import { RequestCorrectionDialog } from "@/features/purchase/po/components/actions/request-correction-dialog";
import * as corrections from "@/features/purchase/po/po-corrections";
import { buildPurchaseOrder } from "../fixtures";

function wrapper({ children }: { children: ReactNode }) {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
    return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

const pendingWith = (itemCount: number) => ({
    ...buildPurchaseOrder({ status: "PENDING_APPROVAL", items: Array.from({ length: itemCount }, (_, i) => ({ rmSlug: `rm-${i}`, qty: 10, price: 1000 })) }),
    version: 2,
});

describe("RequestCorrectionDialog", () => {
    beforeEach(() => requestCorrectionMock.mockReset());

    test("requires the general reason and sends a reason-only request", async () => {
        requestCorrectionMock.mockResolvedValue({ ...pendingWith(1), status: "DRAFT" });
        render(<RequestCorrectionDialog open onOpenChange={() => {}} po={pendingWith(1)} />, { wrapper });
        fireEvent.click(screen.getByRole("button", { name: "Minta Koreksi" }));
        expect(await screen.findByText("Alasan umum wajib diisi")).toBeDefined();
        expect(requestCorrectionMock).not.toHaveBeenCalled();

        fireEvent.change(screen.getByLabelText(/Alasan umum/), { target: { value: "Cek ulang harga" } });
        fireEvent.click(screen.getByRole("button", { name: "Minta Koreksi" }));
        await waitFor(() => expect(requestCorrectionMock).toHaveBeenCalledWith("po-new", { expected_version: 2, reason: "Cek ulang harga" }));
    });

    test("links a suggestion's validation message to its input via aria-describedby", async () => {
        render(<RequestCorrectionDialog open onOpenChange={() => {}} po={pendingWith(1)} />, { wrapper });
        fireEvent.change(screen.getByLabelText(/Alasan umum/), { target: { value: "Cek qty" } });
        fireEvent.click(screen.getByRole("button", { name: "Usulkan" }));
        const qty = screen.getByLabelText("Qty usulan");
        expect(qty.getAttribute("aria-describedby")).toBeNull();
        fireEvent.change(qty, { target: { value: "10" } }); // equals the current qty
        fireEvent.click(screen.getByRole("button", { name: "Minta Koreksi" }));
        const message = await screen.findByText("Usulan sama dengan nilai saat ini");
        expect(message.id).not.toBe("");
        expect(qty.getAttribute("aria-invalid")).toBe("true");
        expect(qty.getAttribute("aria-describedby")).toBe(message.id);
        expect(requestCorrectionMock).not.toHaveBeenCalled();
    });

    // A form error without a row (the 100 cap) must reach the user. The cap itself is logic and is
    // proven in po-corrections.test.ts; driving 153 jsdom events here timed out under full-suite load.
    test("shows a form error without a row as an alert and sends nothing", async () => {
        const build = vi.spyOn(corrections, "buildCorrectionRequest").mockReturnValue({ errors: {}, formError: "Maksimal 100 usulan per pengajuan (saat ini 102)" });
        try {
            render(<RequestCorrectionDialog open onOpenChange={() => {}} po={pendingWith(1)} />, { wrapper });
            fireEvent.change(screen.getByLabelText(/Alasan umum/), { target: { value: "Banyak koreksi" } });
            fireEvent.click(screen.getByRole("button", { name: "Minta Koreksi" }));
            expect((await screen.findByRole("alert")).textContent).toBe("Maksimal 100 usulan per pengajuan (saat ini 102)");
            expect(build).toHaveBeenCalledTimes(1);
            expect(requestCorrectionMock).not.toHaveBeenCalled();
        } finally {
            build.mockRestore();
        }
    });
});
