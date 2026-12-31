// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { ApiClientError } from "@/lib/api";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { buildPurchaseOrder, rmLineSeed } from "../fixtures";

class ResizeObserverMock { observe() {} unobserve() {} disconnect() {} }
globalThis.ResizeObserver = ResizeObserverMock;
HTMLElement.prototype.scrollIntoView = vi.fn();
const replaceMock = vi.fn();
const setAtomMock = vi.fn();
vi.mock("@/features/purchase/po/use.po", async () => ({
    useFormPurchaseOrder: () => ({ create: { mutateAsync: vi.fn(), isPending: false }, replace: { mutateAsync: replaceMock, isPending: false } }),
    useActionPurchaseOrder: () => ({ submit: { mutateAsync: vi.fn(), isPending: false }, refreshAfterConflict: vi.fn() }),
    usePurchaseOrderItemOptions: (await import("../fixtures")).emptyEditorDataHooks.itemOptions,
}));
vi.mock("@/features/purchase/po/use.po-supplier-options", async () => ({ usePurchaseOrderSupplierOptions: (await import("../fixtures")).emptyEditorDataHooks.supplierOptions }));
vi.mock("@/features/warehouse/use.warehouse", async () => ({ useWarehouseQuery: (await import("../fixtures")).emptyEditorDataHooks.warehouseQuery }));
vi.mock("@/features/master/exchange-rate/use.exchange-rate", async () => ({ useExchangeRates: (await import("../fixtures")).emptyEditorDataHooks.exchangeRates }));
vi.mock("@/features/master/charge-category/use.charge-category-picker", async () => {
    const { chargeCategorySelectorFake } = await import("../fixtures");
    return { useChargeCategorySelector: chargeCategorySelectorFake([]) };
});
vi.mock("@tanstack/react-router", () => ({ Link: ({ children }: { children: ReactNode }) => <a>{children}</a>, useNavigate: () => vi.fn() }));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: () => true, hasAll: () => true, hasAny: () => true }) }));
vi.mock("jotai", async () => ({ ...(await vi.importActual<typeof import("jotai")>("jotai")), useSetAtom: () => setAtomMock }));
import { PurchaseOrderEditor } from "@/features/purchase/po/components/form/po-editor";

const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })}>{children}</QueryClientProvider>;
const eta = { cause: "ETA_MISSING", owners: ["PURCHASE_STAFF"], action: "FILL_ETA", item_slugs: [] } as const;
const terms = { cause: "PAYMENT_TERMS_INVALID", owners: ["PURCHASE_STAFF"], action: "SET_PAYMENT_TERMS", item_slugs: [] } as const;
const draft = { ...buildPurchaseOrder({ itemLines: [rmLineSeed("rm-b", 10, 5)] }), expected_delivery_date: null, payment_terms: [],
    blockers: [eta, terms] } as unknown as ResponsePurchaseOrderDTO;
beforeEach(() => { replaceMock.mockReset(); setAtomMock.mockReset(); });

const saveButton = () => screen.getByRole("button", { name: "Simpan Draf" });
const percent = (term: number) => screen.getByLabelText(`Persentase termin ${term}`);
const dueDate = (term: number) => screen.getByRole("button", { name: `Jatuh tempo termin ${term}` });
const addTerm = (value: string) => {
    fireEvent.click(screen.getByRole("button", { name: /Tambah Termin/ }));
    fireEvent.change(percent(screen.getAllByLabelText(/^Persentase termin/).length), { target: { value } });
};
/** "Tambah Termin" focuses its new row, so a refused save must move the focus away from the save button itself. */
const save = () => {
    saveButton().focus();
    fireEvent.click(saveButton());
};

describe("a refused save leads to the field", () => {
    test("an empty term date shows its message and takes the focus", async () => {
        render(<PurchaseOrderEditor initial={draft} />, { wrapper });
        addTerm("100");
        save();
        expect(await screen.findByText("Tanggal jatuh tempo wajib diisi")).toBeDefined();
        await waitFor(() => expect(document.activeElement).toBe(dueDate(1)));
        expect(dueDate(1).getAttribute("aria-invalid")).toBe("true");
        expect(replaceMock).not.toHaveBeenCalled();
    });

    test("an empty percent shows its message and takes the focus", async () => {
        render(<PurchaseOrderEditor initial={draft} />, { wrapper });
        addTerm("");
        save();
        expect(await screen.findByText("Persentase wajib diisi")).toBeDefined();
        await waitFor(() => expect(document.activeElement).toBe(percent(1)));
    });

    test("terms that do not total 100% focus the first percent", async () => {
        const dated = { ...draft, payment_terms: [{ slug: "t1", percent_of_total: 40, due_date: "2027-01-10", amount: 20 }] } as unknown as ResponsePurchaseOrderDTO;
        render(<PurchaseOrderEditor initial={dated} />, { wrapper });
        save();
        await waitFor(() => expect(document.activeElement).toBe(percent(1)));
        expect(screen.getAllByText("Total persentase termin pembayaran harus tepat 100%")).toHaveLength(1);
    });

    test("an empty charge shows a message at the label and the value", async () => {
        render(<PurchaseOrderEditor initial={draft} />, { wrapper });
        fireEvent.click(screen.getByRole("button", { name: /Tambah Biaya/ }));
        save();
        expect(await screen.findByText("Label biaya wajib diisi")).toBeDefined();
        expect(screen.getByLabelText("Label").getAttribute("aria-invalid")).toBe("true");
        await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("combobox", { name: /Jenis biaya 1/ })));
    });

    test("a field error of the server takes the focus", async () => {
        replaceMock.mockRejectedValueOnce(new ApiClientError(400, "Validasi gagal", { details: [{ path: ["expected_delivery_date"], message: "Tanggal kirim tidak valid" }] }));
        render(<PurchaseOrderEditor initial={draft} />, { wrapper });
        save();
        expect(await screen.findByText("Tanggal kirim tidak valid")).toBeDefined();
        await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Perkiraan Pengiriman" })));
        expect(setAtomMock).not.toHaveBeenCalled();
    });

    test("an error without a visible field shows a toast", async () => {
        const [line] = draft.items ?? [];
        const hidden = { ...draft, items: [{ ...line, allocations: [{ work_order_id: 7, month: 12, year: 2026, allocated_qty: "1.234", cancelled_qty: 0 }] }] } as unknown as ResponsePurchaseOrderDTO;
        render(<PurchaseOrderEditor initial={hidden} />, { wrapper });
        save();
        await waitFor(() => expect(setAtomMock).toHaveBeenCalledWith({ message: "Maksimal 2 angka desimal" }));
        expect(replaceMock).not.toHaveBeenCalled();
    });
});

const pickDate = async (trigger: HTMLElement) => {
    fireEvent.click(trigger);
    const day = (await screen.findAllByRole("gridcell")).map((cell) => cell.querySelector<HTMLButtonElement>("button:not([disabled])")).find((button) => button !== null && button !== undefined);
    fireEvent.click(day!);
};
const etaButton = () => screen.getByRole("button", { name: "Perkiraan Pengiriman" });
const submitButton = () => screen.getByRole("button", { name: "Ajukan Persetujuan" });

describe("the requirement alert follows the form", () => {
    test("each filled requirement leaves at once; the submit opens with the last one; an emptied field returns its row", async () => {
        render(<PurchaseOrderEditor initial={draft} />, { wrapper });
        expect(screen.getByText("2 persyaratan belum terpenuhi")).toBeDefined();
        await pickDate(etaButton());
        expect(await screen.findByText("1 persyaratan belum terpenuhi")).toBeDefined();
        expect(screen.queryByRole("button", { name: "Isi ETA" })).toBeNull();
        expect(submitButton()).toHaveProperty("disabled", true);
        addTerm("100");
        await pickDate(dueDate(1));
        await waitFor(() => expect(screen.queryByText(/persyaratan belum terpenuhi/)).toBeNull());
        expect(submitButton()).toHaveProperty("disabled", false);
        fireEvent.click(screen.getByRole("button", { name: "Hapus tanggal" }));
        expect(await screen.findByText("1 persyaratan belum terpenuhi")).toBeDefined();
        expect(submitButton()).toHaveProperty("disabled", true);
    });

    test("the terms action goes to the empty date, and the ETA action to the ETA", async () => {
        render(<PurchaseOrderEditor initial={draft} />, { wrapper });
        addTerm("100");
        fireEvent.click(screen.getByRole("button", { name: /Rincian persyaratan/ }));
        fireEvent.click(await screen.findByRole("button", { name: "Isi ETA" }));
        expect(document.activeElement).toBe(etaButton());
        fireEvent.click(screen.getByRole("button", { name: "Atur termin pembayaran" }));
        expect(document.activeElement).toBe(dueDate(1));
    });
});
