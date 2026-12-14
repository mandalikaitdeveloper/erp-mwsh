// @vitest-environment jsdom
import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { ApiClientError } from "@/lib/api";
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

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const keyOfCall = (index: number): string => (requestCorrectionMock.mock.calls[index][1] as { idempotency_key: string }).idempotency_key;

const pendingWith = (itemCount: number) => ({
    ...buildPurchaseOrder({ status: "PENDING_APPROVAL", itemLines: Array.from({ length: itemCount }, (_, i) => ({ slug: `poi-${i}`, sku: `SKU-${i}`, qty: 10, price: 1000 })) }),
    version: 2,
});

describe("RequestCorrectionDialog", () => {
    beforeEach(() => requestCorrectionMock.mockReset());

    test("requires the general reason and sends a reason-only request", async () => {
        requestCorrectionMock.mockResolvedValue({ ...pendingWith(1), status: "DRAFT" });
        render(<RequestCorrectionDialog open onOpenChange={() => {}} po={pendingWith(1)} />, { wrapper });
        fireEvent.click(screen.getByRole("button", { name: "Minta Koreksi" }));
        expect(await screen.findByText("Catatan umum wajib diisi")).toBeDefined();
        expect(requestCorrectionMock).not.toHaveBeenCalled();

        fireEvent.change(screen.getByLabelText(/Catatan umum/), { target: { value: "Cek ulang harga" } });
        fireEvent.click(screen.getByRole("button", { name: "Minta Koreksi" }));
        await waitFor(() => expect(requestCorrectionMock).toHaveBeenCalledWith("po-new", { expected_version: 2, reason: "Cek ulang harga", idempotency_key: expect.stringMatching(UUID) }));
    });

    describe("idempotency key (FS10, S11)", () => {
        const fillAndSend = (reason: string) => {
            fireEvent.change(screen.getByLabelText(/Catatan umum/), { target: { value: reason } });
            fireEvent.click(screen.getByRole("button", { name: "Minta Koreksi" }));
        };

        test("a retry of the same payload after an error reuses the key", async () => {
            requestCorrectionMock.mockRejectedValueOnce(new ApiClientError(500, "gagal")).mockResolvedValueOnce({ ...pendingWith(1), status: "DRAFT" });
            render(<RequestCorrectionDialog open onOpenChange={() => {}} po={pendingWith(1)} />, { wrapper });
            fillAndSend("Cek ulang harga");
            await waitFor(() => expect(requestCorrectionMock).toHaveBeenCalledTimes(1));
            await screen.findByRole("alert");
            fireEvent.click(screen.getByRole("button", { name: "Minta Koreksi" }));
            await waitFor(() => expect(requestCorrectionMock).toHaveBeenCalledTimes(2));
            expect(keyOfCall(0)).toMatch(UUID);
            expect(keyOfCall(1)).toBe(keyOfCall(0));
        });

        test("a changed reason gets a new key", async () => {
            requestCorrectionMock.mockRejectedValueOnce(new ApiClientError(500, "gagal")).mockRejectedValueOnce(new ApiClientError(500, "gagal"));
            render(<RequestCorrectionDialog open onOpenChange={() => {}} po={pendingWith(1)} />, { wrapper });
            fillAndSend("Alasan satu");
            await waitFor(() => expect(requestCorrectionMock).toHaveBeenCalledTimes(1));
            await screen.findByRole("alert");
            fillAndSend("Alasan dua");
            await waitFor(() => expect(requestCorrectionMock).toHaveBeenCalledTimes(2));
            expect(keyOfCall(1)).not.toBe(keyOfCall(0));
        });

        test("a success renews the key for the next send", async () => {
            requestCorrectionMock.mockResolvedValue({ ...pendingWith(1), status: "DRAFT" });
            render(<RequestCorrectionDialog open onOpenChange={() => {}} po={pendingWith(1)} />, { wrapper });
            fillAndSend("Cek ulang harga");
            await waitFor(() => expect(requestCorrectionMock).toHaveBeenCalledTimes(1));
            fireEvent.click(screen.getByRole("button", { name: "Minta Koreksi" }));
            await waitFor(() => expect(requestCorrectionMock).toHaveBeenCalledTimes(2));
            expect(keyOfCall(1)).not.toBe(keyOfCall(0));
        });

        test("a 409 IDEMPOTENCY_CONFLICT releases the key, so the same payload gets a new one", async () => {
            requestCorrectionMock
                .mockRejectedValueOnce(new ApiClientError(409, "Kunci dipakai payload lain", { code: "IDEMPOTENCY_CONFLICT" }))
                .mockResolvedValueOnce({ ...pendingWith(1), status: "DRAFT" });
            render(<RequestCorrectionDialog open onOpenChange={() => {}} po={pendingWith(1)} />, { wrapper });
            fillAndSend("Cek ulang harga");
            await waitFor(() => expect(requestCorrectionMock).toHaveBeenCalledTimes(1));
            await waitFor(() => expect(screen.getByRole("button", { name: "Minta Koreksi" }).hasAttribute("disabled")).toBe(false));
            fireEvent.click(screen.getByRole("button", { name: "Minta Koreksi" }));
            await waitFor(() => expect(requestCorrectionMock).toHaveBeenCalledTimes(2));
            expect(keyOfCall(1)).not.toBe(keyOfCall(0));
        });
    });

    test("links a suggestion's validation message to its input via aria-describedby", async () => {
        render(<RequestCorrectionDialog open onOpenChange={() => {}} po={pendingWith(1)} />, { wrapper });
        fireEvent.change(screen.getByLabelText(/Catatan umum/), { target: { value: "Cek qty" } });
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

    test("the due date suggestion of a term is a calendar picker, never a native date input (frontend-ui DS-N)", () => {
        const po = { ...buildPurchaseOrder({ status: "PENDING_APPROVAL", items: [{ rmSlug: "rm-0", qty: 10, price: 1000 }], payment_terms: [{ percent_of_total: 100, due_date: "2026-12-21T00:00:00.000Z" }] }), version: 2 };
        const { baseElement } = render(<RequestCorrectionDialog open onOpenChange={() => {}} po={po} />, { wrapper });
        const buttons = screen.getAllByRole("button", { name: "Usulkan" });
        fireEvent.click(buttons[buttons.length - 1]!);
        expect(screen.getByRole("button", { name: "Jatuh tempo usulan" }).textContent).toContain("Pilih tanggal");
        expect(baseElement.querySelector('input[type="date"]')).toBeNull();
    });

    // A form error without a row (the 100 cap) must reach the user. The cap itself is logic and is
    // proven in po-corrections.test.ts; driving 153 jsdom events here timed out under full-suite load.
    test("shows a form error without a row as an alert and sends nothing", async () => {
        const build = vi.spyOn(corrections, "buildCorrectionRequest").mockReturnValue({ errors: {}, formError: "Maksimal 100 usulan per pengajuan (saat ini 102)" });
        try {
            render(<RequestCorrectionDialog open onOpenChange={() => {}} po={pendingWith(1)} />, { wrapper });
            fireEvent.change(screen.getByLabelText(/Catatan umum/), { target: { value: "Banyak koreksi" } });
            fireEvent.click(screen.getByRole("button", { name: "Minta Koreksi" }));
            expect((await screen.findByRole("alert")).textContent).toBe("Maksimal 100 usulan per pengajuan (saat ini 102)");
            expect(build).toHaveBeenCalledTimes(1);
            expect(requestCorrectionMock).not.toHaveBeenCalled();
        } finally {
            build.mockRestore();
        }
    });
});
