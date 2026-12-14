// @vitest-environment jsdom
import { describe, test, expect, vi, beforeAll, beforeEach } from "vitest";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { ResponsePurchaseTrackingDetailSchema } from "@erp/shared/purchase/tracking/tracking.schema";
import { TrackingItemsTable } from "@/features/purchase/tracking/components/tracking-items-table";
import { detail, lineItem, production, trackingItem } from "./fixtures";
import { READER_PERMISSIONS, WRITER_PERMISSIONS, render, signInWith } from "./render-with-store";

const onEditProduction = vi.fn();

beforeAll(() => {
    vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
});

beforeEach(() => {
    onEditProduction.mockReset();
});

const parseDetail = (overrides: Record<string, unknown> = {}) => ResponsePurchaseTrackingDetailSchema.parse(detail(overrides));

/** One item whose four quantities and shipment total the test checks: ordered 1.000 KG, shipped 800, in QC 100, received 600, open 300. */
const bankItem = (overrides: Record<string, unknown> = {}) =>
    trackingItem({
        net_ordered_qty: 1000,
        ordered_qty: 1000,
        shipped_qty: 800,
        remaining_to_ship_qty: 200,
        excess_shipped_qty: 0,
        received_qty: 600,
        in_qc_qty: 100,
        open_qty: 300,
        supplier_open_qty: 300,
        ...overrides,
    });

/** The progress segment of the item row with this width (as a percentage) and name. */
const segmentWidths = (row: HTMLElement): Record<string, string> =>
    Object.fromEntries(
        Array.from(row.querySelectorAll<HTMLElement>("[data-progress-segment]")).map((segment) => [segment.dataset.progressSegment ?? "", segment.style.width]),
    );

describe("AC46: finish status in the Produksi cell (BR33)", () => {
    // The cell computes the status from the detail dates: ETA 2027-04-04 against the ATA.
    const finished = (ata: string | null, eta: string | null = "2027-04-04T00:00:00.000Z") =>
        parseDetail({
            items: [bankItem({ production: production({ planned_start_date: "2027-03-01T00:00:00.000Z", planned_finish_date: eta, actual_finish_date: ata }) })],
        });
    const view = (ata: string | null, eta?: string | null) => {
        render(<TrackingItemsTable detail={finished(ata, eta)} writable={false} onEditProduction={onEditProduction} />, { store: signInWith(READER_PERMISSIONS) });
    };

    test.each([
        ["ATA 2027-04-07", "2027-04-07T00:00:00.000Z", "Terlambat 3 hari", "bg-warning/10"],
        ["ATA 2027-04-01", "2027-04-01T00:00:00.000Z", "Lebih cepat 3 hari", "bg-success/10"],
        ["ATA 2027-04-04", "2027-04-04T00:00:00.000Z", "Tepat waktu", "bg-success/10"],
    ])("AC46: %s shows %s", (_name, ata, text, tone) => {
        view(ata);
        expect(screen.getByText(text).className).toContain(tone);
    });

    test("AC46: no finish status without an ETA or without an ATA", () => {
        view("2027-04-07T00:00:00.000Z", null);
        expect(screen.queryByText(/Terlambat|Lebih cepat|Tepat waktu/)).toBeNull();
        cleanup();
        view(null);
        expect(screen.queryByText(/Terlambat|Lebih cepat|Tepat waktu/)).toBeNull();
    });
});

describe("T21 (AC19 screen part): PO Tracking item identity", () => {
    test("an item row shows the SKU, the name with the FG chip, and the quantity in the line unit with the item unit under it", () => {
        const data = parseDetail({
            items: [trackingItem({
                ...lineItem("shr-10", "SHR-10", "Shirt Ten", { type: "FG", itemUnit: "PCS", lineUnitId: 2, itemUnitQty: 1500 }),
                unit: "ROLL", net_ordered_qty: 3, ordered_qty: 3, shipped_qty: 0, shippable_qty: 3, remaining_to_ship_qty: 3, received_qty: 0, supplier_open_qty: 3,
            })],
        });
        render(<TrackingItemsTable detail={data} writable={false} onEditProduction={onEditProduction} />, { store: signInWith(READER_PERMISSIONS) });
        const row = screen.getByText("SHR-10").closest("tr") as HTMLElement;
        expect(within(row).getByText("Shirt Ten")).toBeTruthy();
        expect(within(row).getByText("FG")).toBeTruthy();
        const ordered = within(row).getByText("= 1.500 PCS").closest("td") as HTMLElement;
        expect(ordered.textContent).toBe("3 ROLL= 1.500 PCS");
    });
});

describe("AC39: PO Tracking item table columns", () => {
    test("AC39: the item table shows the columns SKU, Nama, Dipesan, Progres and Produksi Supplier", () => {
        const data = parseDetail({ items: [bankItem()] });
        render(<TrackingItemsTable detail={data} writable={false} onEditProduction={onEditProduction} />, { store: signInWith(READER_PERMISSIONS) });
        const headers = screen.getAllByRole("columnheader").map((header) => header.textContent);
        expect(headers).toEqual(["SKU", "Nama", "Dipesan", "Progres", "Produksi Supplier"]);
    });
});

describe("AC39: PO Tracking item progress bar", () => {
    test("AC39: the item row shows the disjoint parts Diterima 600 KG, Dikirim belum diterima 200 KG and Belum dikirim 200 KG of 1.000 KG, with Dalam QC 100 KG as text", () => {
        const data = parseDetail({ items: [bankItem()] });
        render(<TrackingItemsTable detail={data} writable={false} onEditProduction={onEditProduction} />, { store: signInWith(READER_PERMISSIONS) });
        const bar = screen.getByRole("img", { name: "Progres Bahan A: Diterima 600 KG, Dikirim belum diterima 200 KG, Belum dikirim 200 KG" });
        const numbers = within(bar.parentElement as HTMLElement);
        expect(numbers.getByText("Diterima", { selector: "dt" }).nextElementSibling?.textContent).toBe("600 KG");
        expect(numbers.getByText("Dikirim belum diterima", { selector: "dt" }).nextElementSibling?.textContent).toBe("200 KG");
        expect(numbers.getByText("Belum dikirim", { selector: "dt" }).nextElementSibling?.textContent).toBe("200 KG");
        expect(numbers.queryByText("Dalam QC", { selector: "dt" })).toBeNull();
        expect(numbers.getByText("Dalam QC 100 KG")).toBeTruthy();
        expect(numbers.queryByText("Open", { selector: "dt" })).toBeNull();
    });

    test("AC39: the bar widths are the disjoint shares of the ordered quantity: 60, 20 and 20 percent", () => {
        const data = parseDetail({ items: [bankItem()] });
        render(<TrackingItemsTable detail={data} writable={false} onEditProduction={onEditProduction} />, { store: signInWith(READER_PERMISSIONS) });
        const row = screen.getByRole("img", { name: /Progres Bahan A/ }).parentElement as HTMLElement;
        expect(segmentWidths(row)).toEqual({ received: "60%", shipping: "20%", open: "20%" });
    });

    test("QA-B: received 10, shipped 10 and ordered 40 (DIRECT) show Diterima 10, Dikirim belum diterima 0, Belum dikirim 30, and Dalam QC 10 as text", () => {
        const data = parseDetail({ items: [bankItem({ net_ordered_qty: 40, ordered_qty: 40, shipped_qty: 10, remaining_to_ship_qty: 30, excess_shipped_qty: 0, received_qty: 10, in_qc_qty: 10, open_qty: 30, supplier_open_qty: 30 })] });
        render(<TrackingItemsTable detail={data} writable={false} onEditProduction={onEditProduction} />, { store: signInWith(READER_PERMISSIONS) });
        const bar = screen.getByRole("img", { name: "Progres Bahan A: Diterima 10 KG, Dikirim belum diterima 0 KG, Belum dikirim 30 KG" });
        const numbers = within(bar.parentElement as HTMLElement);
        expect(numbers.getByText("Diterima", { selector: "dt" }).nextElementSibling?.textContent).toBe("10 KG");
        expect(numbers.getByText("Dikirim belum diterima", { selector: "dt" }).nextElementSibling?.textContent).toBe("0 KG");
        expect(numbers.getByText("Belum dikirim", { selector: "dt" }).nextElementSibling?.textContent).toBe("30 KG");
        expect(numbers.getByText("Dalam QC 10 KG")).toBeTruthy();
    });

    test("QA-B: a COUNT uncounted case (received 0, in QC 10, shipped 10, ordered 40) shows Dikirim belum diterima 10", () => {
        const data = parseDetail({ items: [bankItem({ net_ordered_qty: 40, ordered_qty: 40, shipped_qty: 10, remaining_to_ship_qty: 30, excess_shipped_qty: 0, received_qty: 0, in_qc_qty: 10, open_qty: 40, supplier_open_qty: 30 })] });
        render(<TrackingItemsTable detail={data} writable={false} onEditProduction={onEditProduction} />, { store: signInWith(READER_PERMISSIONS) });
        const bar = screen.getByRole("img", { name: /Progres Bahan A/ });
        const numbers = within(bar.parentElement as HTMLElement);
        expect(numbers.getByText("Dikirim belum diterima", { selector: "dt" }).nextElementSibling?.textContent).toBe("10 KG");
        expect(numbers.getByText("Belum dikirim", { selector: "dt" }).nextElementSibling?.textContent).toBe("30 KG");
    });

    test("AC39: a shipped quantity above the ordered quantity keeps the bar within 100 percent and names the excess", () => {
        const data = parseDetail({
            items: [bankItem({ net_ordered_qty: 100, ordered_qty: 100, shipped_qty: 120, remaining_to_ship_qty: 0, excess_shipped_qty: 20, received_qty: 90, in_qc_qty: 0, open_qty: 10, supplier_open_qty: 10 })],
        });
        render(<TrackingItemsTable detail={data} writable={false} onEditProduction={onEditProduction} />, { store: signInWith(READER_PERMISSIONS) });
        const row = screen.getByRole("img", { name: /Progres Bahan A/ }).parentElement as HTMLElement;
        expect(segmentWidths(row)).toEqual({ received: "90%", shipping: "10%", open: "0%" });
        expect(within(row).getByText("Lebih 20 KG")).toBeTruthy();
    });

    test("AC39: a PO without shipment data shows the Dikirim number as Tidak tersedia and no shipping segment", () => {
        const data = parseDetail({
            shipment_data_available: false,
            items: [bankItem({ shipped_qty: null, remaining_to_ship_qty: null, excess_shipped_qty: null })],
        });
        render(<TrackingItemsTable detail={data} writable={false} onEditProduction={onEditProduction} />, { store: signInWith(READER_PERMISSIONS) });
        const row = screen.getByRole("img", { name: /Progres Bahan A/ }).parentElement as HTMLElement;
        expect(within(row).getByText("Tidak tersedia")).toBeTruthy();
        expect(segmentWidths(row).shipping).toBe("0%");
    });
});

describe("AC39: PO Tracking item row action", () => {
    test("AC39: the row action opens the production dialog for the item it names", () => {
        const data = parseDetail({ items: [bankItem()] });
        render(<TrackingItemsTable detail={data} writable onEditProduction={onEditProduction} />, { store: signInWith(WRITER_PERMISSIONS) });
        fireEvent.click(screen.getByRole("button", { name: "Ubah progres Bahan A" }));
        expect(onEditProduction).toHaveBeenCalledTimes(1);
        expect(onEditProduction.mock.calls[0][0].slug).toBe("item-a");
    });

    test("AC39: a reader sees no row action", () => {
        const data = parseDetail({ items: [bankItem()] });
        render(<TrackingItemsTable detail={data} writable={false} onEditProduction={onEditProduction} />, { store: signInWith(READER_PERMISSIONS) });
        expect(screen.queryByRole("button", { name: "Ubah progres Bahan A" })).toBeNull();
    });
});
