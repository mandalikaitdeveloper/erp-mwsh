// @vitest-environment jsdom
import { describe, test, expect, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { PurchaseOrderStatusRadio } from "@/features/purchase/po/components/po-status-radio";

describe("PurchaseOrderStatusRadio", () => {
    test("groups four native radios with accessible labels", () => {
        const onStatusChange = vi.fn();
        render(<PurchaseOrderStatusRadio status="ORDERED" onStatusChange={onStatusChange} />);
        expect(screen.getByText("Status Pesanan Pembelian")).toBeDefined();
        const ordered = screen.getByRole("radio", { name: "Dipesan" });
        const received = screen.getByRole("radio", { name: "Diterima" });
        expect(screen.getAllByRole("radio")).toHaveLength(4);
        expect((ordered as HTMLInputElement).checked).toBe(true);
        expect(ordered.getAttribute("name")).toBe("purchase-order-status");
        fireEvent.click(received);
        expect(onStatusChange).toHaveBeenCalledWith("RECEIVED");
    });
});
