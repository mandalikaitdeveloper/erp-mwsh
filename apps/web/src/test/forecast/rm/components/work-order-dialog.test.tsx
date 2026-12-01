// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { WorkOrderDialog } from "@/features/forecast/rm/components/work-order-dialog";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { ApiClientError } from "@/lib/api";

const { saveDraft, hasPermission } = vi.hoisted(() => ({ saveDraft: vi.fn(), hasPermission: vi.fn() }));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: hasPermission }) }));
vi.mock("@/features/forecast/rm/use.rm", () => ({
    useActionForecastRmWorkOrder: () => ({
        save: { mutateAsync: saveDraft, isPending: false },
        reset: { mutate: vi.fn(), isPending: false },
    }),
}));

const row: ResponseForecastRmDTO = {
    rm_slug: "kain-katun",
    rm_code: "RM-001",
    rm_name: "Kain Katun",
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
            rm_slug: "kain-katun",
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

    test("uses the displayed Rekomendasi as the default order quantity", () => {
        renderDialog();

        expect(screen.getByText("105,5")).toBeTruthy();
        expect(screen.getByText("-5,5")).toBeTruthy();
        expect(quantityInput().value).toBe("105.5");
    });

    test("audit #5: an anchor row shows its packs and rounds the quantity up to whole packs", async () => {
        renderDialog({
            uom: "KG",
            recommendation_quantity: 784.74,
            planning: {
                source: "FG_BOM", group: "TESTER", supplier_priority_valid: true, work_order_id: null, hidden_at: null,
                effective_horizon: 1, monthly: [], safety_stock: 0,
                total_need: 784.74, total_need_two_months: 784.74, recommendation_quantity: 784.74,
                anchor: {
                    role: "ANCHOR", group_id: 1, group_name: "Kertas Absorb 0.6MM", sheets: 2197.27, packs: 21.97,
                    paired_fg_stock: 0, coverage_months: null, anchor_overridden: false,
                    minimum_order_packs: 20, minimum_order_stock_quantity: 714.29, stock_per_pack: 35.714285714,
                },
            },
        });

        expect(screen.getByText(/22 pack = 785,71 KG/)).toBeTruthy();
        await act(async () => fireEvent.click(screen.getByRole("button", { name: "Bulatkan ke 22 pack" })));
        expect(quantityInput().value).toBe("785.71");
        expect(screen.queryByRole("button", { name: "Bulatkan ke 22 pack" })).toBeNull();
    });

    test("a member row shows no pack suggestion and labels its stock as FG stock", () => {
        renderDialog({
            planning: {
                source: "FG_BOM", group: "TESTER", supplier_priority_valid: true, work_order_id: null, hidden_at: null,
                effective_horizon: 1, monthly: [], safety_stock: 0,
                total_need: 0, total_need_two_months: 0, recommendation_quantity: 0,
                anchor: {
                    role: "MEMBER", group_id: 1, group_name: "Kertas Absorb 0.6MM", sheets: 0, packs: 0,
                    paired_fg_stock: 50, coverage_months: null, anchor_overridden: false,
                    minimum_order_packs: null, minimum_order_stock_quantity: null, stock_per_pack: null,
                },
            },
        });

        expect(screen.queryByText(/pack utuh/)).toBeNull();
        expect(screen.getByText(/Stok FG: 50/)).toBeTruthy();
    });

    test("anchor-group BR19: a member row proposes the Final Rekomendasi in member RM units", () => {
        renderDialog({
            recommendation_quantity: 86_768,
            planning: {
                source: "FG_BOM", group: "TESTER", supplier_priority_valid: true, work_order_id: null, hidden_at: null,
                effective_horizon: 1, monthly: [], safety_stock: 0,
                total_need: 86_768, total_need_two_months: 86_768, recommendation_quantity: 86_768,
                anchor: {
                    role: "MEMBER", group_id: 1, group_name: "Kertas Absorb 0.6MM", sheets: 0, packs: 0,
                    paired_fg_stock: 14_373, coverage_months: 0.61, anchor_overridden: false,
                    minimum_order_packs: null, minimum_order_stock_quantity: null,
                    yield_per_anchor_unit: 232, base_recommendation_quantity: 86_565, recommendation_sheets: 374,
                },
            },
        });

        expect(quantityInput().value).toBe("86768");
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
