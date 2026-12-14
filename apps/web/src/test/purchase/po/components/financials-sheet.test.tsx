// @vitest-environment jsdom
// AC5, AC10, AC13, AC15: the financials sheet. It mocks the SERVICE below the hooks, so the real hooks run and the test sees the
// PATCH body and the version the server would see.
import { beforeEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { buildPurchaseOrder, rmLineSeed } from "../fixtures";

class ResizeObserverMock { observe() {} unobserve() {} disconnect() {} }
globalThis.ResizeObserver = ResizeObserverMock;

const updateFinancialsMock = vi.fn();
const detailMock = vi.fn();
const setAtomMock = vi.fn();

vi.mock("@/features/purchase/po/po.service", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/features/purchase/po/po.service")>()),
    updateDraftFinancials: (...args: unknown[]) => updateFinancialsMock(...args),
    detail: (...args: unknown[]) => detailMock(...args),
}));
vi.mock("@/features/master/charge-category/use.charge-category-picker", async () => {
    const { chargeCategorySelectorFake } = await import("../fixtures");
    return { useChargeCategorySelector: chargeCategorySelectorFake([
        { slug: "ongkir", name: "Ongkos kirim", treatment: "LANDED_COST", billed_by: "SUPPLIER" },
    ]) };
});
vi.mock("jotai", async (importOriginal) => ({ ...(await importOriginal<typeof import("jotai")>()), useSetAtom: () => setAtomMock }));

import { PoFinancialsSheet } from "@/features/purchase/po/components/actions/financials-sheet";

function wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })}>{children}</QueryClientProvider>;
}

const draft = (patch: Partial<Parameters<typeof buildPurchaseOrder>[0]> = {}, over: Partial<ResponsePurchaseOrderDTO> = {}): ResponsePurchaseOrderDTO =>
    ({ ...buildPurchaseOrder({ itemLines: [rmLineSeed("rm-a", 10, 1000)], ...patch }), slug: "po-a", version: 4, ...over }) as ResponsePurchaseOrderDTO;

const renderSheet = (po: ResponsePurchaseOrderDTO, mode: "submit" | "edit" = "submit") => {
    const onSaved = vi.fn();
    const onOpenChange = vi.fn();
    render(<PoFinancialsSheet open onOpenChange={onOpenChange} po={po} mode={mode} onSaved={onSaved} />, { wrapper });
    return { onSaved, onOpenChange };
};

beforeEach(() => {
    updateFinancialsMock.mockReset();
    detailMock.mockReset();
    setAtomMock.mockReset();
});

describe("PoFinancialsSheet", () => {
    test("the title and the save label follow the mode (BR3, BR5)", () => {
        renderSheet(draft(), "submit");
        expect(screen.getByRole("dialog", { name: "Biaya dan Termin" })).toBeDefined();
        expect(screen.getByRole("button", { name: "Simpan dan Lanjut" })).toBeDefined();
    });

    test("edit mode offers a plain Simpan", () => {
        renderSheet(draft(), "edit");
        expect(screen.getByRole("button", { name: "Simpan" })).toBeDefined();
        expect(screen.queryByRole("button", { name: "Simpan dan Lanjut" })).toBeNull();
    });

    test("AC5: an empty form saves empty lists with the draft version, then hands the saved draft on", async () => {
        const saved = draft({}, { version: 5 });
        updateFinancialsMock.mockResolvedValue(saved);
        const { onSaved, onOpenChange } = renderSheet(draft());
        fireEvent.click(screen.getByRole("button", { name: "Simpan dan Lanjut" }));
        await waitFor(() => expect(updateFinancialsMock).toHaveBeenCalledTimes(1));
        expect(updateFinancialsMock).toHaveBeenCalledWith("po-a", { expected_version: 4, charges: [], payment_terms: [] });
        await waitFor(() => expect(onSaved).toHaveBeenCalledWith(saved));
        expect(onOpenChange).toHaveBeenCalledWith(false);
    });

    test("the saved values start in the form, so a repeat save sends them again", async () => {
        updateFinancialsMock.mockResolvedValue(draft({}, { version: 5 }));
        renderSheet(draft({ payment_terms: [{ percent_of_total: 100, due_date: "2026-12-21T00:00:00.000Z" }] }), "edit");
        expect((screen.getByLabelText("Persentase termin 1") as HTMLInputElement).value).toBe("100");
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
        await waitFor(() => expect(updateFinancialsMock).toHaveBeenCalledTimes(1));
        expect(updateFinancialsMock.mock.calls[0]?.[1]).toMatchObject({ expected_version: 4, payment_terms: [{ percent_of_total: 100 }] });
    });

    test("AC10: terms that total 90% show the gap and send nothing", async () => {
        renderSheet(draft({ payment_terms: [{ percent_of_total: 90, due_date: "2026-12-21T00:00:00.000Z" }] }));
        expect(screen.getByText("Total persentase termin pembayaran harus tepat 100%")).toBeDefined();
        fireEvent.click(screen.getByRole("button", { name: "Simpan dan Lanjut" }));
        await new Promise((resolve) => setTimeout(resolve, 30));
        expect(updateFinancialsMock).not.toHaveBeenCalled();
    });

    describe("a lost answer (BR8, AC13)", () => {
        const termsDraft = () => draft({ payment_terms: [{ percent_of_total: 100, due_date: "2026-12-21T00:00:00.000Z" }] });

        test("the refetch shows our values on a newer version: the save counts as done", async () => {
            updateFinancialsMock.mockRejectedValue(new ApiOutcomeUnknownError("network", new Error("offline")));
            const fresh = draft({ payment_terms: [{ percent_of_total: 100, due_date: "2026-12-21T00:00:00.000Z" }] }, { version: 5 });
            detailMock.mockResolvedValue(fresh);
            const { onSaved } = renderSheet(termsDraft());
            fireEvent.click(screen.getByRole("button", { name: "Simpan dan Lanjut" }));
            await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
            expect((onSaved.mock.calls[0]?.[0] as ResponsePurchaseOrderDTO).version).toBe(5);
            expect(updateFinancialsMock).toHaveBeenCalledTimes(1);
        });

        test("a newer version whose omitted flag changed is not our save (review F1)", async () => {
            updateFinancialsMock.mockRejectedValue(new ApiOutcomeUnknownError("network", new Error("offline")));
            detailMock.mockResolvedValue(draft({ payment_terms: [{ percent_of_total: 100, due_date: "2026-12-21T00:00:00.000Z" }] }, { version: 5, no_additional_charges: true }));
            const { onSaved } = renderSheet(termsDraft());
            fireEvent.click(screen.getByRole("button", { name: "Simpan dan Lanjut" }));
            expect(await screen.findByText(/Perubahan belum terlihat di draf/)).toBeDefined();
            expect(onSaved).not.toHaveBeenCalled();
        });

        test("the refetch shows the old version: the form unlocks, says the change is not visible, and a second save sends the same values", async () => {
            updateFinancialsMock.mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new Error("offline")));
            detailMock.mockResolvedValue(termsDraft());
            const { onSaved } = renderSheet(termsDraft());
            fireEvent.click(screen.getByRole("button", { name: "Simpan dan Lanjut" }));
            expect(await screen.findByText(/Perubahan belum terlihat di draf/)).toBeDefined();
            expect(screen.queryByText(/Simpan belum berhasil/)).toBeNull();
            expect(onSaved).not.toHaveBeenCalled();
            expect(screen.getByLabelText("Persentase termin 1").matches(":disabled")).toBe(false);
            updateFinancialsMock.mockResolvedValue(draft({}, { version: 5 }));
            fireEvent.click(screen.getByRole("button", { name: "Simpan dan Lanjut" }));
            await waitFor(() => expect(updateFinancialsMock).toHaveBeenCalledTimes(2));
            expect(updateFinancialsMock.mock.calls[1]?.[1]).toEqual(updateFinancialsMock.mock.calls[0]?.[1]);
        });

        test("the refetch fails too: the state stays unknown, the sheet is locked, and Periksa Data proves the save later (review F1)", async () => {
            updateFinancialsMock.mockRejectedValue(new ApiOutcomeUnknownError("network", new Error("offline")));
            detailMock.mockRejectedValueOnce(new ApiClientError(500, "Gagal"));
            const { onSaved } = renderSheet(termsDraft());
            fireEvent.click(screen.getByRole("button", { name: "Simpan dan Lanjut" }));
            expect(await screen.findByText("Status penyimpanan belum pasti")).toBeDefined();
            expect(onSaved).not.toHaveBeenCalled();
            // A disabled fieldset blocks the inputs inside it, but the `disabled` property of each input stays false.
            expect(screen.getByLabelText("Persentase termin 1").matches(":disabled")).toBe(true);
            expect((screen.getByRole("button", { name: "Simpan dan Lanjut" }) as HTMLButtonElement).disabled).toBe(true);
            detailMock.mockResolvedValue(draft({ payment_terms: [{ percent_of_total: 100, due_date: "2026-12-21T00:00:00.000Z" }] }, { version: 5 }));
            fireEvent.click(screen.getByRole("button", { name: "Periksa Data" }));
            await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
            expect(updateFinancialsMock).toHaveBeenCalledTimes(1);
        });

        test("closing the sheet while the state is unknown asks first", async () => {
            updateFinancialsMock.mockRejectedValue(new ApiOutcomeUnknownError("network", new Error("offline")));
            detailMock.mockRejectedValue(new ApiClientError(500, "Gagal"));
            const { onOpenChange } = renderSheet(termsDraft());
            fireEvent.click(screen.getByRole("button", { name: "Simpan dan Lanjut" }));
            await screen.findByText("Status penyimpanan belum pasti");
            fireEvent.click(screen.getByRole("button", { name: "Batal" }));
            expect(await screen.findByText("Tutup tanpa memastikan status?")).toBeDefined();
            expect(onOpenChange).not.toHaveBeenCalledWith(false);
            fireEvent.click(screen.getByRole("button", { name: "Tutup" }));
            await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
        });
    });

    test("AC15: a stale version shows the conflict notice, blocks the save, and reloads on request", async () => {
        updateFinancialsMock.mockRejectedValue(new ApiClientError(409, "Versi PO sudah berubah"));
        detailMock.mockResolvedValue(draft({}, { version: 6 }));
        const { onSaved } = renderSheet(draft());
        fireEvent.click(screen.getByRole("button", { name: "Simpan dan Lanjut" }));
        expect(await screen.findByText("Versi PO ini sudah berubah oleh pengguna lain.")).toBeDefined();
        expect((screen.getByRole("button", { name: "Simpan dan Lanjut" }) as HTMLButtonElement).disabled).toBe(true);
        fireEvent.click(screen.getByRole("button", { name: "Muat Ulang Data" }));
        await waitFor(() => expect(detailMock).toHaveBeenCalled());
        expect(updateFinancialsMock).toHaveBeenCalledTimes(1);
        expect(onSaved).not.toHaveBeenCalled();
    });

    test("a discount that is more than the subtotal shows the message on the charge section", async () => {
        updateFinancialsMock.mockRejectedValue(new ApiClientError(422, "Discount is more than the subtotal", { code: "PO_DISCOUNT_EXCEEDS_SUBTOTAL" }));
        renderSheet(draft(), "edit");
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
        expect(await screen.findByText("Diskon melebihi nilai barang")).toBeDefined();
    });
});
