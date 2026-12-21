// @vitest-environment jsdom
import { describe, test, expect, vi, afterEach } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { ResponsePurchaseTrackingItemSchema, ResponsePurchaseTrackingShipmentSchema } from "@erp/shared/purchase/tracking/tracking.schema";

vi.mock("@tanstack/react-router", () => ({
    Link: ({ children, ...rest }: { children: ReactNode }) => <a {...(rest as Record<string, unknown>)}>{children}</a>,
}));

import { TrackingShipmentCard } from "@/features/purchase/tracking/components/tracking-shipment-card";
import { TrackingShipmentSummary } from "@/features/purchase/tracking/components/tracking-shipment-summary";
import { lineItem, shipment, trackingItem } from "./fixtures";

afterEach(cleanup);

// A line in a bigger unit (BOX) than the item unit (PCS): the server sends the equivalent quantity (BR26).
const parse = (overrides: Record<string, unknown> = {}) => ResponsePurchaseTrackingShipmentSchema.parse(shipment(overrides));
const boxShipment = parse({
    items: [{ po_item_slug: "item-a", ...lineItem("rm-a", "RM-A", "Bahan A", { itemUnit: "PCS", lineUnitId: 2, itemUnitQty: 1500 }), unit: "BOX", quantity: 3 }],
});

describe("TrackingShipmentCard items", () => {
    test("shows the item name, the line unit, and the equivalent in the item unit from the server value", () => {
        render(<TrackingShipmentCard shipment={boxShipment} canWrite canOpenIncoming={false} onOpenShipment={vi.fn()} />);
        // The items of a shipment are one table row each (Hasil hitung table): SKU and name in the Item cell, the equivalent under them.
        const row = screen.getByRole("row", { name: /Bahan A/ });
        const item = within(row).getAllByRole("cell")[0]!;
        expect(item.textContent).toBe("RM-ABahan A= 1.500 PCS");
        expect(within(item).getByText("RM-A")).toBeDefined();
        expect(within(row).getByText("3 BOX")).toBeDefined();
    });

    test("shows no equivalent while the line unit is the item unit", () => {
        const same = parse();
        render(<TrackingShipmentCard shipment={same} canWrite canOpenIncoming={false} onOpenShipment={vi.fn()} />);
        const row = screen.getByRole("row", { name: /Bahan A/ });
        expect(within(row).getAllByRole("cell")[0]!.textContent).toBe("RM-ABahan A");
        expect(within(row).getByText("40 KG")).toBeDefined();
        expect(row.textContent).not.toContain("=");
    });
});

describe("TrackingShipmentSummary items", () => {
    test("shows the item name, the line unit, and the remaining quantity of the PO item", () => {
        const items = [ResponsePurchaseTrackingItemSchema.parse(trackingItem())];
        render(<TrackingShipmentSummary shipment={boxShipment} items={items} />);
        const table = screen.getByRole("region", { name: "Item pengiriman" });
        const cells = within(table).getAllByRole("cell").map((cell) => cell.textContent);
        expect(cells).toEqual(["Bahan A RM-A", "3 = 1.500 PCS", "BOX", "60"]);
    });
});
