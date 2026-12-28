// @vitest-environment jsdom
import { describe, test, expect, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { PurchaseOrderStatusRadio } from "@/features/purchase/po/components/po-status-radio";

describe("PurchaseOrderStatusRadio", () => {
    test("groups four native radios with accessible labels", () => {
        const onStatusChange = vi.fn();
        render(<PurchaseOrderStatusRadio status="ORDERED" onStatusChange={onStatusChange} />);
        expect(screen.getByRole("radiogroup", { name: "Status Pesanan Pembelian" })).toBeDefined();
        const ordered = screen.getByRole("radio", { name: "Dipesan" });
        const received = screen.getByRole("radio", { name: "Diterima" });
        expect(screen.getAllByRole("radio")).toHaveLength(4);
        expect(ordered.getAttribute("aria-checked")).toBe("true");
        fireEvent.click(received);
        expect(onStatusChange).toHaveBeenCalledWith("RECEIVED");
    });

    test("allLabel adds a first option without a status (tab Ordered, AC20)", () => {
        const onStatusChange = vi.fn();
        render(<PurchaseOrderStatusRadio status={undefined} statuses={["ORDERED", "PARTIALLY_RECEIVED", "RECEIVED"]} allLabel="Semua" onStatusChange={onStatusChange} />);
        const radios = screen.getAllByRole("radio");
        expect(radios.map((radio) => radio.parentElement?.textContent)).toEqual(["Semua", "Dipesan", "Sebagian Diterima", "Diterima"]);
        expect(screen.getByRole("radio", { name: "Semua" }).getAttribute("aria-checked")).toBe("true");
        fireEvent.click(screen.getByRole("radio", { name: "Diterima" }));
        expect(onStatusChange).toHaveBeenLastCalledWith("RECEIVED");
    });

    test("the group has the accessible name and renders no native input[type=radio] (FU01, DS-N01)", () => {
        const { container } = render(<PurchaseOrderStatusRadio status="ORDERED" onStatusChange={vi.fn()} />);
        expect(screen.getByRole("radiogroup", { name: "Status Pesanan Pembelian" })).toBeDefined();
        expect(container.querySelector('input[type="radio"]')).toBeNull();
    });

    test("without allLabel there is no all option", () => {
        render(<PurchaseOrderStatusRadio status="ORDERED" onStatusChange={vi.fn()} />);
        expect(screen.queryByRole("radio", { name: "Semua" })).toBeNull();
    });
});
