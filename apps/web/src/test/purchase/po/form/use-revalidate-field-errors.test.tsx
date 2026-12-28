// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { describe, expect, it, vi } from "vitest";
import { buildDefaultValues, defaultLine } from "@/features/purchase/po/components/form/po-editor-defaults";
import { PurchaseOrderFormSchema, type PurchaseOrderFormValues } from "@/features/purchase/po/components/form/po.form.schema";
import { useRevalidateFieldErrors } from "@/features/purchase/po/components/form/use-revalidate-field-errors";
import { ITEM_SHR10, UNIT_PCS, UNIT_ROLL } from "../fixtures";

function setup() {
    return renderHook(() => {
        const form = useForm<PurchaseOrderFormValues>({
            resolver: zodResolver(PurchaseOrderFormSchema),
            defaultValues: {
                ...buildDefaultValues(), supplier_slug: "sup-a", currency: "IDR", supplier_currency: "IDR",
                items: [{ ...defaultLine(), item_id: ITEM_SHR10, unit_id: UNIT_PCS, ordered_qty: "10", unit_price: "5" }],
            },
        });
        useRevalidateFieldErrors(form);
        return form;
    });
}
const flush = () => act(async () => { for (let tick = 0; tick < 20; tick += 1) await Promise.resolve(); });

// A re-validation runs the schema, so it would clear an error that the schema cannot reproduce.
describe("useRevalidateFieldErrors keeps manual errors on paths the user did not change", () => {
    it.each(["supplier-item-query", "server", "validation"])("keeps a %s error on another field after a change", async (type) => {
        const { result } = setup();
        act(() => result.current.setError("items.0.item_id", { type, message: "Pesan manual" }));
        act(() => result.current.setValue("notes", "Kirim pagi"));
        await flush();
        expect(result.current.getFieldState("items.0.item_id").error?.type).toBe(type);
    });

    it("clears a manual error when the user changes that field itself", async () => {
        const { result } = setup();
        act(() => result.current.setError("notes", { type: "server", message: "Pesan server" }));
        act(() => result.current.setValue("notes", "Baru"));
        await flush();
        expect(result.current.getFieldState("notes").error).toBeUndefined();
    });

    it("still clears a schema error on a path the user did not change when the value becomes valid (duplicate item and unit)", async () => {
        const { result } = renderHook(() => {
            const form = useForm<PurchaseOrderFormValues>({
                resolver: zodResolver(PurchaseOrderFormSchema),
                defaultValues: {
                    ...buildDefaultValues(), supplier_slug: "sup-a", currency: "IDR", supplier_currency: "IDR",
                    items: [
                        { ...defaultLine(), item_id: ITEM_SHR10, unit_id: UNIT_PCS, ordered_qty: "10", unit_price: "5" },
                        { ...defaultLine(), item_id: ITEM_SHR10, unit_id: UNIT_PCS, ordered_qty: "10", unit_price: "5" },
                    ],
                },
            });
            useRevalidateFieldErrors(form);
            return form;
        });
        await act(async () => { await result.current.trigger(); });
        expect(result.current.getFieldState("items.1.unit_id").error?.type).toBe("custom");
        act(() => result.current.setValue("items.0.unit_id", UNIT_ROLL));
        await flush();
        expect(result.current.getFieldState("items.1.unit_id").error).toBeUndefined();
    });

    it("shows no error before one exists", async () => {
        const { result } = setup();
        act(() => result.current.setValue("items.0.ordered_qty", ""));
        await flush();
        expect(result.current.getFieldState("items.0.ordered_qty").error).toBeUndefined();
    });

    it("reads the live errors after a trigger: a cleared error is not validated again, the remaining one still is", async () => {
        const { result } = setup();
        // BR8 (T41): an empty quantity or price is valid on a draft, so the errors come from text with too many decimals.
        act(() => result.current.setValue("items.0.ordered_qty", "1.234"));
        act(() => result.current.setValue("items.0.unit_price", "1.123456789"));
        await act(async () => { await result.current.trigger(); });
        expect(result.current.getFieldState("items.0.ordered_qty").error?.type).toBeDefined();
        expect(result.current.getFieldState("items.0.unit_price").error?.type).toBeDefined();

        const trigger = vi.spyOn(result.current, "trigger");
        // First change: the quantity becomes valid, so its error clears.
        act(() => result.current.setValue("items.0.ordered_qty", "5"));
        await flush();
        expect(result.current.getFieldState("items.0.ordered_qty").error).toBeUndefined();
        expect(result.current.getFieldState("items.0.unit_price").error?.type).toBeDefined();

        // Second change: only the error that remains is re-validated.
        trigger.mockClear();
        act(() => result.current.setValue("notes", "Kirim pagi"));
        await flush();
        expect(trigger).toHaveBeenCalledTimes(1);
        expect(trigger).toHaveBeenCalledWith(["items.0.unit_price"]);
    });
});
