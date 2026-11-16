/** @vitest-environment jsdom */
import { beforeEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { ApiClientError } from "@/lib/api";

class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
}
vi.stubGlobal("ResizeObserver", ResizeObserverMock);

const hooks = vi.hoisted(() => ({
    mutateAsync: vi.fn(),
    state: { isPending: false, error: null as unknown },
}));
vi.mock("@/features/purchase/po/receipt/use.general-receipt", () => ({
    useActionPurchaseGeneralReceive: () => ({ mutateAsync: hooks.mutateAsync, isPending: hooks.state.isPending, error: hooks.state.error }),
    useActionPurchaseGeneralReverse: () => ({ mutateAsync: vi.fn(), isPending: false, error: null }),
}));

import { GeneralReceiveDialog } from "@/features/purchase/po/receipt/components/general-receive-dialog";

type Item = NonNullable<ResponsePurchaseOrderDTO["items"]>[number];
const line = (slug: string, name: string, kind: "ROLE" | "GENERAL", open: number): Item => ({
    slug,
    rm: { slug: `item-${slug}`, code: slug.toUpperCase(), name, uom: "pcs", item_kind: kind, fg_role: false },
    open_qty: open, ordered_qty: 10,
} as unknown as Item); // reason: the dialog reads slug, rm, open_qty only

const po = {
    slug: "po-a",
    items: [line("g1", "Kertas A4", "GENERAL", 10), line("g2", "Tinta", "GENERAL", 4), line("r1", "Alkohol", "ROLE", 5), line("g3", "Selesai", "GENERAL", 0)],
} as unknown as ResponsePurchaseOrderDTO; // reason: the dialog reads slug and items only

const qtyInput = (name: string) => screen.getByLabelText(`Jumlah terima ${name}`);

describe("GeneralReceiveDialog (IM25)", () => {
    beforeEach(() => {
        hooks.mutateAsync.mockReset();
        hooks.state.isPending = false;
        hooks.state.error = null;
    });

    test("lists only general lines with open quantity and says there is no QC and no stock", () => {
        render(<GeneralReceiveDialog open onOpenChange={vi.fn()} po={po} />);

        expect(screen.getByRole("dialog", { name: "Terima Barang Umum" })).toBeTruthy();
        expect(screen.getByText(/tanpa QC/i)).toBeTruthy();
        expect(qtyInput("Kertas A4")).toBeTruthy();
        expect(qtyInput("Tinta")).toBeTruthy();
        expect(screen.queryByLabelText("Jumlah terima Alkohol")).toBeNull();
        expect(screen.queryByLabelText("Jumlah terima Selesai")).toBeNull();
    });

    test("submits the filled lines with the PO slug and closes on success", async () => {
        hooks.mutateAsync.mockResolvedValue(undefined);
        const onOpenChange = vi.fn();
        render(<GeneralReceiveDialog open onOpenChange={onOpenChange} po={po} />);

        fireEvent.change(qtyInput("Kertas A4"), { target: { value: "3" } });
        fireEvent.click(screen.getByRole("button", { name: "Terima" }));

        await waitFor(() => expect(hooks.mutateAsync).toHaveBeenCalledTimes(1));
        expect(hooks.mutateAsync).toHaveBeenCalledWith({
            poSlug: "po-a",
            body: { notes: null, items: [{ po_item_slug: "g1", qty: 3 }] },
        });
        await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    });

    test("a quantity over the open quantity shows a field error and sends nothing", async () => {
        render(<GeneralReceiveDialog open onOpenChange={vi.fn()} po={po} />);

        fireEvent.change(qtyInput("Tinta"), { target: { value: "9" } });
        fireEvent.click(screen.getByRole("button", { name: "Terima" }));

        expect(await screen.findByText("Melebihi sisa pesanan (4 pcs)")).toBeTruthy();
        expect(hooks.mutateAsync).not.toHaveBeenCalled();
    });

    test("an empty form shows one message", async () => {
        render(<GeneralReceiveDialog open onOpenChange={vi.fn()} po={po} />);

        fireEvent.click(screen.getByRole("button", { name: "Terima" }));

        expect(await screen.findByText("Isi jumlah terima minimal satu baris")).toBeTruthy();
        expect(hooks.mutateAsync).not.toHaveBeenCalled();
    });

    test("a failed call keeps the dialog open and shows the server message", async () => {
        hooks.mutateAsync.mockRejectedValue(new ApiClientError(422, "Jumlah melebihi sisa"));
        hooks.state.error = new ApiClientError(422, "Jumlah melebihi sisa");
        const onOpenChange = vi.fn();
        render(<GeneralReceiveDialog open onOpenChange={onOpenChange} po={po} />);

        fireEvent.change(qtyInput("Kertas A4"), { target: { value: "3" } });
        fireEvent.click(screen.getByRole("button", { name: "Terima" }));

        await waitFor(() => expect(hooks.mutateAsync).toHaveBeenCalled());
        expect((await screen.findByRole("alert")).textContent).toContain("Jumlah melebihi sisa");
        expect(onOpenChange).not.toHaveBeenCalledWith(false);
    });

    test("a 409 tells the user to reload and the submit button shows the busy label", () => {
        hooks.state.error = new ApiClientError(409, "Versi berubah");
        hooks.state.isPending = true;
        render(<GeneralReceiveDialog open onOpenChange={vi.fn()} po={po} />);

        expect((screen.getByRole("alert")).textContent).toContain("PO ini sudah berubah");
        expect(screen.getByRole("button", { name: "Memproses..." }).hasAttribute("disabled")).toBe(true);
    });

    test("the preset line shows its quantity prefilled with the open quantity", () => {
        render(<GeneralReceiveDialog open onOpenChange={vi.fn()} po={po} presetItemSlug="g2" />);

        expect((qtyInput("Tinta") as HTMLInputElement).value).toBe("4");
        expect((qtyInput("Kertas A4") as HTMLInputElement).value).toBe("");
    });
});
