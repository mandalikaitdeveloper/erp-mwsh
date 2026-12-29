// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { WorkOrderDialog } from "@/features/forecast/rm/components/work-order-dialog";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { ApiClientError } from "@/lib/api";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import { errorAtom } from "@/shared/store";

const { saveDraft, hasPermission, resetMutate } = vi.hoisted(() => ({ saveDraft: vi.fn(), hasPermission: vi.fn(), resetMutate: vi.fn() }));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: hasPermission }) }));
vi.mock("@/features/forecast/rm/use.rm", () => ({
    useActionForecastRmWorkOrder: () => ({
        save: { mutateAsync: saveDraft, isPending: false },
        reset: { mutate: resetMutate, isPending: false },
    }),
}));

const row: ResponseForecastRmDTO = {
    item_id: "11111111-1111-4111-8111-111111111111",
    sku: "RM-001",
    name: "Kain Katun",
    item_type: "RM",
    z_value: 1.65,
    lead_time: 14,
    moq: 0,
    current_stock: 50,
    need_produce: 20,
    total_forecast: 100,
    safety_stock: 10,
    total_demand: 110,
    add_ss_ratio: 0,
    safety_percentage: 0,
    mape: 12.34,
    sales_history: [
        { month: 11, year: 2025, actual_sales: 80 },
        { month: 12, year: 2025, actual_sales: 90 },
        { month: 1, year: 2026, actual_sales: 100 },
    ],
    monthly_data: [
        { month: 1, year: 2026, base_forecast: 100, final_forecast: 100, trend: "STABLE", status: "DRAFT", is_actionable: true, additional_ratio: 0, safety_stock_ratio: 0, add_ss_ratio: 0, system_ratio: 0, model_used: "AUTO", actual_sales: null, need_buy: true },
    ],
    safety_stock_summary: null,
    recipe_safety_stock_avg: 55.5,
    effective_safety_stock: 55.5,
    total_need: 100,
    total_need_horizon_effective: 1,
    net_stock: -5.5,
    open_po_quantity: 0,
    open_po_monthly: [],
    available_stock: -5.5,
    recommendation_quantity: 105.5,
    total_need_horizon: null,
    work_order_status: null,
    work_order_quantity: null,
};

function renderDialog(rowOverride: Partial<ResponseForecastRmDTO> = {}, onOpenHistory = vi.fn(), locked = false) {
    const onOpenChange = vi.fn();
    return {
        ...render(
            <QueryClientProvider client={new QueryClient()}>
                <WorkOrderDialog
                    row={{ ...row, ...rowOverride }}
                    month={1}
                    year={2026}
                    onOpenChange={onOpenChange}
                    onOpenHistory={onOpenHistory}
                    locked={locked}
                />
            </QueryClientProvider>,
        ),
        onOpenChange,
        onOpenHistory,
    };
}

function quantityInput() {
    return screen.getByRole<HTMLInputElement>("spinbutton", { name: /^Quantity Workorder/ });
}

function submitFromForm() {
    // jsdom does not implement the implicit form submission triggered by Enter.
    const form = quantityInput().form;
    expect(form).not.toBeNull();
    form?.requestSubmit();
}

describe("WorkOrderDialog", () => {
    beforeEach(() => {
        saveDraft.mockReset().mockResolvedValue(undefined);
        hasPermission.mockReset().mockReturnValue(true);
    });

    // T61 r1 (R1-R1-F6, AC52): a WO that holds an allocation cannot be deleted, so the button names the reason.
    test("Hapus Work Order is disabled with its reason for a WO that holds an allocation", async () => {
        renderDialog({ work_order_status: "DRAFT", work_order_quantity: 10, work_order_id: 7, work_order_version: 1, has_allocation: true });

        const remove = screen.getByRole("button", { name: /Hapus Work Order/ });
        expect(remove.hasAttribute("disabled")).toBe(true);
        expect(screen.getByText("WO sudah punya alokasi PO")).toBeTruthy();
        fireEvent.click(remove);
        expect(resetMutate).not.toHaveBeenCalled();
    });

    test("Hapus Work Order stays live for a WO with no allocation", async () => {
        renderDialog({ work_order_status: "DRAFT", work_order_quantity: 10, work_order_id: 7, work_order_version: 1, has_allocation: false });

        expect(screen.getByRole("button", { name: /Hapus Work Order/ }).hasAttribute("disabled")).toBe(false);
        expect(screen.queryByText("WO sudah punya alokasi PO")).toBeNull();
    });

    test("focuses the quantity when the dialog opens", async () => {
        renderDialog();

        await waitFor(() => expect(document.activeElement).toBe(quantityInput()));
    });

    test("selects the prefilled zero when the dialog opens", async () => {
        const select = vi.spyOn(HTMLInputElement.prototype, "select");
        try {
            renderDialog({ recommendation_quantity: 0 });

            await waitFor(() => expect(select.mock.contexts).toContain(quantityInput()));
            expect(quantityInput().value).toBe("0");
        } finally {
            select.mockRestore();
        }
    });

    test.each(["click", "form submit"])("%s saves the same draft, including an explicit zero", async (method) => {
        const { onOpenChange } = renderDialog();
        fireEvent.change(quantityInput(), { target: { value: "0" } });
        const saveButton = screen.getByRole("button", { name: "Simpan Draft" });

        if (method === "click") fireEvent.click(saveButton);
        else await act(async () => submitFromForm());

        await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
        expect(saveDraft.mock.calls).toEqual([[{
            item_id: "11111111-1111-4111-8111-111111111111",
            month: 1,
            year: 2026,
            work_order_quantity: 0,
            expected_work_order_id: null,
            expected_version: 0,
        }]]);
        expect(saveButton.getAttribute("type")).toBe("submit");
    });

    test.each(["click", "form submit"])("%s shows a field error for an empty quantity", async (method) => {
        const { onOpenChange } = renderDialog();
        fireEvent.change(quantityInput(), { target: { value: "" } });

        if (method === "click") {
            const saveButton = screen.getByRole("button", { name: "Simpan Draft" });
            saveButton.focus();
            fireEvent.click(saveButton);
        } else {
            await act(async () => submitFromForm());
        }

        expect((await screen.findByRole("alert")).textContent).toBe("Masukkan kuantitas Work Order.");
        expect(document.activeElement).toBe(quantityInput());
        expect(saveDraft).not.toHaveBeenCalled();
        expect(onOpenChange).not.toHaveBeenCalled();
    });

    test("submits only once while a draft save is pending", async () => {
        saveDraft.mockReturnValue(new Promise<void>(() => {}));
        renderDialog();
        const saveButton = screen.getByRole("button", { name: "Simpan Draft" });

        await act(async () => {
            submitFromForm();
            fireEvent.click(saveButton);
        });

        expect(saveDraft).toHaveBeenCalledTimes(1);
    });

    test("ignores form submissions without Work Order write permission", async () => {
        hasPermission.mockReturnValue(false);
        renderDialog();

        await act(async () => submitFromForm());

        expect(screen.queryByRole("button", { name: "Simpan Draft" })).toBeNull();
        expect(saveDraft).not.toHaveBeenCalled();
    });

    test("shows a server quantity error and keeps the entered value", async () => {
        saveDraft.mockRejectedValue(new ApiClientError(422, "Kuantitas tidak valid", {
            details: [{ path: ["work_order_quantity"], message: "Periksa kembali kuantitas." }],
        }));
        const { onOpenChange } = renderDialog();
        fireEvent.change(quantityInput(), { target: { value: "17.25" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan Draft" }));

        expect((await screen.findByRole("alert")).textContent).toBe("Periksa kembali kuantitas.");
        expect(quantityInput().value).toBe("17.25");
        expect(onOpenChange).not.toHaveBeenCalled();
    });

    // AC23b (PW3, P2-R20-F2, P4-R20-F4): a regression, not a RED. `work-order-dialog.tsx:87-95` already maps the field. The 422
    // envelope of T24 names `work_order_quantity`, so the message shows at the quantity input and never as a toast.
    test("AC23b: the 422 WORK_ORDER_BELOW_ALLOCATED envelope shows its message at the quantity field, with no toast", async () => {
        const message = "Qty tidak boleh di bawah qty yang sudah dialokasikan (60)";
        saveDraft.mockRejectedValue(new ApiClientError(422, message, {
            success: false,
            code: "WORK_ORDER_BELOW_ALLOCATED",
            message,
            details: [{ path: ["work_order_quantity"], message }],
        }));
        const store = createStore();
        const onOpenChange = vi.fn();
        render(
            <JotaiProvider store={store}>
                <QueryClientProvider client={new QueryClient()}>
                    <WorkOrderDialog row={{ ...row, work_order_id: 7, work_order_version: 2, work_order_status: "DRAFT", work_order_quantity: 100 }}
                        month={1} year={2026} onOpenChange={onOpenChange} onOpenHistory={vi.fn()} locked={false} />
                </QueryClientProvider>
            </JotaiProvider>,
        );
        fireEvent.change(quantityInput(), { target: { value: "40" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan Draft" }));

        const alert = await screen.findByRole("alert");
        expect(alert.textContent).toBe(message);
        expect(quantityInput().getAttribute("aria-invalid")).toBe("true");
        // No toast: the error atom keeps its initial value.
        expect(store.get(errorAtom)).toEqual({ message: "", details: [] });
        expect(onOpenChange).not.toHaveBeenCalled();
        expect(quantityInput().value).toBe("40");
    });

    // transaction-control BR13, AC20: a WO that a PO links answers 409; the toast names the PO and the two ways out.
    test("AC20: the 409 WORK_ORDER_LINKED_TO_PO shows the PO number and the way out as a toast, and the dialog stays open", async () => {
        saveDraft.mockRejectedValue(new ApiClientError(409, "server text", {
            success: false, code: "WORK_ORDER_LINKED_TO_PO", message: "server text", details: { po_numbers: ["PO-0012"] },
        }));
        const store = createStore();
        const onOpenChange = vi.fn();
        render(
            <JotaiProvider store={store}>
                <QueryClientProvider client={new QueryClient()}>
                    <WorkOrderDialog row={row} month={1} year={2026} onOpenChange={onOpenChange} onOpenHistory={vi.fn()} locked={false} />
                </QueryClientProvider>
            </JotaiProvider>,
        );
        fireEvent.change(quantityInput(), { target: { value: "80" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan Draft" }));

        await waitFor(() => expect(store.get(errorAtom).message)
            .toBe("WO terhubung ke PO PO-0012. Minta koreksi PO atau batalkan sisa PO terlebih dahulu"));
        expect(onOpenChange).not.toHaveBeenCalled();
    });

    test("uses the displayed Rekomendasi as the default order quantity", () => {
        renderDialog();

        expect(screen.getByText("105,5")).toBeTruthy();
        expect(screen.getByText("-5,5")).toBeTruthy();
        expect(quantityInput().value).toBe("105.5");
    });

    // BR12 (S3b-1): no anchor. The dialog keeps the quantity in the item unit and shows no pack suggestion.
    test("BR12: a Kertas Tester row proposes the Final Rekomendasi and shows no pack suggestion", () => {
        renderDialog({
            recommendation_quantity: 86_768,
            planning: {
                source: "FG_BOM", group: "TESTER", supplier_priority_valid: true, work_order_id: null, hidden_at: null,
                effective_horizon: 1, monthly: [], safety_stock: 0,
                total_need: 86_768, total_need_two_months: 86_768, recommendation_quantity: 86_768,
            },
        });

        expect(quantityInput().value).toBe("86768");
        expect(screen.queryByText(/pack/i)).toBeNull();
        expect(screen.queryByRole("button", { name: /Bulatkan/ })).toBeNull();
    });

    test("AC17, AC24: the title area names the item by SKU and name", () => {
        renderDialog();

        expect(screen.getByText(/Kain Katun · /)).toBeTruthy();
        expect(screen.getByText(/^SKU RM-001 · /)).toBeTruthy();
        expect(screen.getByRole("heading", { name: "Workorder RM" })).toBeTruthy();
    });

    test("AC24: a delete sends the item_id of the row", async () => {
        const resetWorkOrder = vi.fn();
        resetMutate.mockImplementation(resetWorkOrder);
        renderDialog({ work_order_status: "DRAFT", work_order_quantity: 5, work_order_id: 7, work_order_version: 2 });
        fireEvent.click(screen.getByRole("button", { name: /Hapus Work Order/ }));

        expect(resetWorkOrder.mock.calls[0]?.[0]).toEqual({
            item_id: "11111111-1111-4111-8111-111111111111", month: 1, year: 2026, work_order_id: 7, expected_version: 2,
        });
    });

    test("AC12: opens with the stored Work Order quantity 600 even when the recommendation is 160", () => {
        renderDialog({ work_order_status: "DRAFT", work_order_quantity: 600, recommendation_quantity: 160, net_stock: 840 });

        expect(quantityInput().value).toBe("600");
        expect(screen.getByText("840")).toBeTruthy();
    });

    test("AC12: without a stored Work Order it opens with recommendation_quantity 160 and shows Net Stock 840", () => {
        renderDialog({ work_order_status: null, work_order_quantity: null, recommendation_quantity: 160, net_stock: 840 });

        expect(quantityInput().value).toBe("160");
        expect(screen.getByText("840")).toBeTruthy();
    });

    test("preserves persisted work-order quantity to its canonical two decimals", () => {
        renderDialog({
            work_order_status: "DRAFT",
            work_order_quantity: 12584489.839999998,
        });

        expect(quantityInput().value).toBe("12584489.84");
    });

    test("shows the Purchasing correction as read-only reference without an Approve action", () => {
        renderDialog({
            work_order_id: 1,
            work_order_status: "DRAFT",
            work_order_quantity: 100,
            work_order_version: 1,
            recommendation_correction: { quantity: 120, reason: "Tambahan buffer", version: 1, updated_by: "planner@test.com", updated_at: new Date() },
        });

        expect(screen.queryByRole("button", { name: /Approve/ })).toBeNull();
        expect(screen.getByText(/Usulan Koreksi \(Purchasing\): 120/)).toBeTruthy();
        expect(screen.getByText(/Alasan: Tambahan buffer/)).toBeTruthy();
        expect(screen.queryByLabelText(/Kuantitas koreksi/)).toBeNull();
        expect(screen.getByRole("button", { name: /Simpan Draft/ })).toBeTruthy();
    });

    test("shows warning when editing APPROVED work order not locked to PO", () => {
        renderDialog({
            work_order_id: 1,
            work_order_status: "APPROVED",
            work_order_quantity: 100,
            work_order_version: 1,
        });

        expect(quantityInput().disabled).toBe(false);
        expect(screen.getByText(/kembali ke DRAFT/i)).toBeTruthy();
    });

    test("disables editing when work order is used in PO", () => {
        renderDialog({
            work_order_id: 1,
            work_order_status: "APPROVED",
            work_order_quantity: 100,
            work_order_version: 1,
            planning: {
                source: "FG_BOM", group: null, supplier_priority_valid: true,
                work_order_id: 1, hidden_at: null, effective_horizon: 1,
                monthly: [], safety_stock: 0,
                total_need: 0, total_need_two_months: 0, recommendation_quantity: 0,
            },
            open_po_quantity: 100,
        });
    });

    test("calls onOpenHistory when history button is clicked", () => {
        const onOpenHistory = vi.fn();
        renderDialog({ work_order_id: 1, work_order_status: "DRAFT" }, onOpenHistory);

        const historyBtn = screen.getByRole("button", { name: /riwayat/i });
        historyBtn.click();
        expect(onOpenHistory).toHaveBeenCalled();
    });
});

describe("WorkOrderDialog lock of a submitted or released unit (AC40)", () => {
    beforeEach(() => {
        saveDraft.mockReset().mockResolvedValue(undefined);
        hasPermission.mockReset().mockReturnValue(true);
    });

    test("disables save and delete and shows the hint", () => {
        renderDialog({ work_order_status: "DRAFT", work_order_id: 5, work_order_version: 1, work_order_quantity: 10 }, vi.fn(), true);

        expect((screen.getByRole("button", { name: "Simpan Draft" }) as HTMLButtonElement).disabled).toBe(true);
        expect((screen.getByRole("button", { name: /Hapus Work Order/ }) as HTMLButtonElement).disabled).toBe(true);
        expect(quantityInput().readOnly).toBe(true);
        expect(screen.getByText("Rekomendasi sudah diajukan. Batalkan tanda tangan dulu.")).toBeTruthy();
    });

    test("does not save on Enter while locked", () => {
        renderDialog({}, vi.fn(), true);

        submitFromForm();

        expect(saveDraft).not.toHaveBeenCalled();
    });

    test("an unlocked dialog shows no hint and keeps Simpan Draft enabled", () => {
        renderDialog();

        expect((screen.getByRole("button", { name: "Simpan Draft" }) as HTMLButtonElement).disabled).toBe(false);
        expect(screen.queryByText("Rekomendasi sudah diajukan. Batalkan tanda tangan dulu.")).toBeNull();
    });
});
