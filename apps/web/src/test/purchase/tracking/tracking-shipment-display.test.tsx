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

describe("PU4 T22: Packing List files and the reference label on the shipment card (AC18, AC19, AC33)", () => {
    const PL = { slug: "att-1", file_name: "packing-list.pdf", document_type: "PACKING_LIST", size: 2048, url: "https://files.test/packing-list.pdf" };
    const SJ = { slug: "att-2", file_name: "sj-0099.pdf", document_type: "DELIVERY_NOTE", size: 1024, url: "https://files.test/sj-0099.pdf" };
    const card = (overrides: Record<string, unknown> = {}) =>
        render(<TrackingShipmentCard shipment={parse(overrides)} canWrite canOpenIncoming={false} onOpenShipment={vi.fn()} />);

    test("AC33: a Packing List file shows with Lihat and Unduh that open the stored file", () => {
        card({ documents: [PL] });
        const list = screen.getByText("Packing List").closest("div") as HTMLElement;
        expect(within(list).getByText("packing-list.pdf")).toBeDefined();
        const view = within(list).getByRole("link", { name: "Lihat packing-list.pdf" });
        expect(view.getAttribute("href")).toBe(PL.url);
        expect(view.getAttribute("target")).toBe("_blank");
        const download = within(list).getByRole("link", { name: "Unduh packing-list.pdf" });
        expect(download.getAttribute("href")).toBe(PL.url);
        expect(download.hasAttribute("download")).toBe(true);
    });

    test("AC18: a legacy Surat Jalan file is read-only under its own label", () => {
        card({ documents: [SJ], missing_packing_list: true });
        expect(screen.getByText("Surat Jalan (data lama)")).toBeDefined();
        expect(screen.getByRole("link", { name: "Lihat sj-0099.pdf" })).toBeDefined();
        expect(screen.queryByText("Packing List")).toBeNull();
    });

    test("AC18: a shipment without an active Packing List shows the pill PL Belum Ada", () => {
        card({ missing_packing_list: true });
        expect(screen.getByText("PL Belum Ada")).toBeDefined();
    });

    test("a shipment with a Packing List shows no PL Belum Ada pill", () => {
        card({ documents: [PL], missing_packing_list: false });
        expect(screen.queryByText("PL Belum Ada")).toBeNull();
    });

    test("AC19: the reference is labeled No. Referensi / BL, and a missing one says Tanpa referensi", () => {
        card({ reference: "BL-2027-0001" });
        expect(screen.getByText("No. Referensi / BL")).toBeDefined();
        expect(screen.getByText("BL-2027-0001")).toBeDefined();
        cleanup();
        card({ reference: null });
        expect(screen.getByText("Tanpa referensi")).toBeDefined();
    });
});
