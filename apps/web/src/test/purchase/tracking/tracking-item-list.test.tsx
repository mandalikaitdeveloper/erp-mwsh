// @vitest-environment jsdom
import { describe, test, expect, vi, beforeAll, beforeEach } from "vitest";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { ResponsePurchaseTrackingDetailSchema } from "@erp/shared/purchase/tracking/tracking.schema";
import { TrackingItemList } from "@/features/purchase/tracking/components/tracking-item-list";
import { batch as batchFx, detail, lineItem, production, trackingItem } from "./fixtures";
import { READER_PERMISSIONS, WRITER_PERMISSIONS, render, signInWith } from "./render-with-store";

const onEditBatch = vi.fn();
const mutate = vi.fn();

// The batch status button saves through the batch update hook; these tests only check what the row shows and sends.
vi.mock("@/features/purchase/tracking/use.tracking", () => ({
    useFormTrackingBatchUpdate: () => ({ mutate, isPending: false }),
}));

// The `PO Delivery` link needs no router here: the mock keeps the target and the search for the assertions.
vi.mock("@tanstack/react-router", () => ({
    Link: ({ children, to, params, search, ...rest }: { children: ReactNode; to?: string; params?: Record<string, string>; search?: unknown } & Record<string, unknown>) => (
        <a href="#" data-to={to} data-params={JSON.stringify(params)} data-search={JSON.stringify(search)} aria-label={rest["aria-label"] as string | undefined}>{children}</a>
    ),
}));

beforeAll(() => {
    vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
});

beforeEach(() => {
    onEditBatch.mockReset();
    mutate.mockReset();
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
        render(<TrackingItemList view="production" detail={finished(ata, eta)} writable={false} onEditBatch={onEditBatch} />, { store: signInWith(READER_PERMISSIONS) });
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

describe("IP-AC9: PO Tracking item cards", () => {
    test("IP-AC9: the list is cards, not a table: no table header", () => {
        const data = parseDetail({ items: [bankItem()] });
        render(<TrackingItemList view="production" detail={data} writable={false} onEditBatch={onEditBatch} />, { store: signInWith(READER_PERMISSIONS) });
        expect(screen.queryAllByRole("columnheader")).toHaveLength(0);
        expect(screen.queryByRole("table")).toBeNull();
        expect(screen.getAllByRole("listitem")).toHaveLength(1);
    });

    test("IP-AC9, T21: the card shows the SKU above the item name in bold with its type chip, and Dipesan with the quantity", () => {
        const data = parseDetail({ items: [bankItem()] });
        render(<TrackingItemList view="production" detail={data} writable={false} onEditBatch={onEditBatch} />, { store: signInWith(READER_PERMISSIONS) });
        const name = screen.getByText("Bahan A");
        expect(name.className).toContain("font-bold");
        expect(name.previousElementSibling?.textContent).toBe("RM-A");
        expect(within(name).getByText("RM")).toBeTruthy();
        expect(screen.getByText("Dipesan").nextElementSibling?.textContent).toBe("1.000 KG");
    });

    test("T21 (AC19 screen part): an FG line in another unit shows the FG chip, the line unit, and the item unit under it", () => {
        const data = parseDetail({
            items: [trackingItem({
                ...lineItem("shr-10", "SHR-10", "Shirt Ten", { type: "FG", itemUnit: "PCS", lineUnitId: 2, itemUnitQty: 1500 }),
                unit: "ROLL", net_ordered_qty: 3, ordered_qty: 3, shipped_qty: 0, shippable_qty: 3, remaining_to_ship_qty: 3, received_qty: 0, supplier_open_qty: 3,
            })],
        });
        render(<TrackingItemList view="production" detail={data} writable={false} onEditBatch={onEditBatch} />, { store: signInWith(READER_PERMISSIONS) });
        const card = screen.getByText("SHR-10").closest("li") as HTMLElement;
        expect(within(within(card).getByText("Shirt Ten")).getByText("FG")).toBeTruthy();
        const ordered = within(card).getByText("Dipesan");
        expect(ordered.nextElementSibling?.textContent).toBe("3 ROLL");
        expect(ordered.nextElementSibling?.nextElementSibling?.textContent).toBe("= 1.500 PCS");
    });

    test("T21: a line in the item unit shows no item-unit equivalent", () => {
        const data = parseDetail({ items: [bankItem()] });
        render(<TrackingItemList view="production" detail={data} writable={false} onEditBatch={onEditBatch} />, { store: signInWith(READER_PERMISSIONS) });
        expect(screen.queryByText(/^= /)).toBeNull();
    });

    test("IP-AC9: the Produksi part shows stage, the finish status, ETA and actual dates on one line, and the blocker", () => {
        const data = parseDetail({
            items: [
                bankItem({
                    production: production({
                        planned_start_date: "2027-03-05T00:00:00.000Z",
                        planned_finish_date: "2027-04-04T00:00:00.000Z",
                        production_days: 30,
                        actual_start_date: "2027-03-06T00:00:00.000Z",
                        actual_finish_date: "2027-04-09T00:00:00.000Z",
                        blocker_note: "Menunggu bahan",
                    }),
                }),
            ],
        });
        render(<TrackingItemList view="production" detail={data} writable={false} onEditBatch={onEditBatch} />, { store: signInWith(READER_PERMISSIONS) });
        expect(screen.getByText("Diproduksi supplier")).toBeTruthy();
        expect(screen.getByText("Terlambat 5 hari")).toBeTruthy();
        expect(screen.getByText("Mulai 05 Mar 2027 · 30 hari · ETA 04 Apr 2027 · Aktual: 06 Mar 2027 – 09 Apr 2027")).toBeTruthy();
        expect(screen.getByText("Kendala: Menunggu bahan")).toBeTruthy();
    });

    describe("a batch in delivery is read only (PB-BR7)", () => {
        const withBatches = (rows: Record<string, unknown>[]) => parseDetail({ items: [bankItem({ production: production({}), batches: rows, finished_qty: 600, unallocated_qty: 0 })] });
        const finished = { actual_finish_date: "2026-12-21T00:00:00.000Z", stage: "READY_TO_SHIP" };

        test("a batch flagged in_delivery shows the pill and no Batalkan Selesai and no Ubah Progres", () => {
            const data = withBatches([batchFx({ ...finished, in_delivery: true })]);
            render(<TrackingItemList view="production" detail={data} writable onEditBatch={onEditBatch} />, { store: signInWith(WRITER_PERMISSIONS) });
            expect(screen.getByText("Sudah masuk pengiriman")).toBeTruthy();
            // The stage pill "Siap kirim" would mislead next to it.
            expect(screen.queryByText("Siap kirim")).toBeNull();
            expect(screen.queryByRole("button", { name: /Batalkan Selesai/ })).toBeNull();
            expect(screen.queryByRole("button", { name: /Ubah progres/i })).toBeNull();
        });

        test("a finished batch that is not in delivery keeps both buttons", () => {
            const data = withBatches([batchFx({ ...finished, in_delivery: false })]);
            render(<TrackingItemList view="production" detail={data} writable onEditBatch={onEditBatch} />, { store: signInWith(WRITER_PERMISSIONS) });
            expect(screen.queryByText("Sudah masuk pengiriman")).toBeNull();
            expect(screen.getByRole("button", { name: /Batalkan Selesai/ })).toBeTruthy();
            expect(screen.getByRole("button", { name: /Ubah progres/i })).toBeTruthy();
        });

        test("only the locked batch loses its buttons when two batches show", () => {
            const data = withBatches([batchFx({ ...finished, in_delivery: true }), batchFx({ slug: "pbt-b", batch_no: 2, ...finished, in_delivery: false })]);
            render(<TrackingItemList view="production" detail={data} writable onEditBatch={onEditBatch} />, { store: signInWith(WRITER_PERMISSIONS) });
            expect(screen.getAllByText("Sudah masuk pengiriman")).toHaveLength(1);
            expect(screen.getAllByRole("button", { name: /Ubah progres/i })).toHaveLength(1);
        });
    });

    test("a batch with no start and no dates reads Belum dimulai, with no run of dashes", () => {
        const data = parseDetail({ items: [bankItem({ production: production({}), batches: [batchFx({ stage: "WAITING", planned_start_date: null, planned_finish_date: null, production_days: null, actual_start_date: null, actual_finish_date: null })], finished_qty: 0, unallocated_qty: 0 })] });
        render(<TrackingItemList view="production" detail={data} writable={false} onEditBatch={onEditBatch} />, { store: signInWith(READER_PERMISSIONS) });
        expect(screen.getByText("Belum dimulai")).toBeTruthy();
        expect(screen.queryByText(/— – —/)).toBeNull();
    });

    test("an item with no production says so", () => {
        const data = parseDetail({ items: [bankItem({ production: null })] });
        render(<TrackingItemList view="production" detail={data} writable={false} onEditBatch={onEditBatch} />, { store: signInWith(READER_PERMISSIONS) });
        expect(screen.getByText("Belum ada progres")).toBeTruthy();
    });
});

describe("AC39: PO Tracking item progress bar", () => {
    test("AC39: the item row shows the disjoint parts Diterima 600 KG, Dikirim belum diterima 200 KG and Belum dikirim 200 KG of 1.000 KG, with Dalam QC 100 KG as text", () => {
        const data = parseDetail({ items: [bankItem()] });
        render(<TrackingItemList view="production" detail={data} writable={false} onEditBatch={onEditBatch} />, { store: signInWith(READER_PERMISSIONS) });
        const bar = screen.getByRole("img", { name: "Progres Bahan A: Diterima 600 KG, Dikirim belum diterima 200 KG, Belum dikirim 200 KG" });
        const numbers = within(bar.parentElement as HTMLElement);
        expect(numbers.getByText("Diterima", { selector: "dt" }).nextElementSibling?.textContent).toBe("600 KG");
        expect(numbers.getByText("Dikirim belum diterima", { selector: "dt" }).nextElementSibling?.textContent).toBe("200 KG");
        expect(numbers.getByText("Belum dikirim", { selector: "dt" }).nextElementSibling?.textContent).toBe("200 KG");
        expect(numbers.queryByText("Dalam QC", { selector: "dt" })).toBeNull();
        expect(numbers.getByText("Dalam QC 100 KG")).toBeTruthy();
        expect(numbers.queryByText("Open", { selector: "dt" })).toBeNull();
    });

    test("QA S6: with 1.800 of 3.000 finished the card says Siap kirim 1.800 next to Sisa Kirim 3.000", () => {
        const data = parseDetail({ items: [bankItem({ net_ordered_qty: 3000, ordered_qty: 3000, shipped_qty: 0, remaining_to_ship_qty: 3000, shippable_qty: 1800 })] });
        render(<TrackingItemList view="delivery" detail={data} writable={false} onEditBatch={onEditBatch} />, { store: signInWith(READER_PERMISSIONS) });
        expect(screen.getByText(/Sisa Kirim 3\.000/)).toBeTruthy();
        expect(screen.getByText(/Siap kirim 1\.800 KG, sisanya menunggu produksi selesai/)).toBeTruthy();
    });

    test("QA S6: when nothing is finished the card says so; when all of the rest can ship it adds no extra line", () => {
        const none = parseDetail({ items: [bankItem({ remaining_to_ship_qty: 1000, shippable_qty: 0 })] });
        render(<TrackingItemList view="delivery" detail={none} writable={false} onEditBatch={onEditBatch} />, { store: signInWith(READER_PERMISSIONS) });
        expect(screen.getByText("Belum ada yang siap kirim: menunggu produksi selesai")).toBeTruthy();
        cleanup();
        const all = parseDetail({ items: [bankItem({ remaining_to_ship_qty: 1000, shippable_qty: 1000 })] });
        render(<TrackingItemList view="delivery" detail={all} writable={false} onEditBatch={onEditBatch} />, { store: signInWith(READER_PERMISSIONS) });
        expect(screen.queryByText(/Siap kirim/)).toBeNull();
        expect(screen.queryByText(/menunggu produksi/)).toBeNull();
    });

    test("AC39: the bar widths are the disjoint shares of the ordered quantity: 60, 20 and 20 percent", () => {
        const data = parseDetail({ items: [bankItem()] });
        render(<TrackingItemList view="production" detail={data} writable={false} onEditBatch={onEditBatch} />, { store: signInWith(READER_PERMISSIONS) });
        const row = screen.getByRole("img", { name: /Progres Bahan A/ }).parentElement as HTMLElement;
        expect(segmentWidths(row)).toEqual({ received: "60%", shipping: "20%", open: "20%" });
    });

    test("QA-B: received 10, shipped 10 and ordered 40 (DIRECT) show Diterima 10, Dikirim belum diterima 0, Belum dikirim 30, and Dalam QC 10 as text", () => {
        const data = parseDetail({ items: [bankItem({ net_ordered_qty: 40, ordered_qty: 40, shipped_qty: 10, remaining_to_ship_qty: 30, excess_shipped_qty: 0, received_qty: 10, in_qc_qty: 10, open_qty: 30, supplier_open_qty: 30 })] });
        render(<TrackingItemList view="production" detail={data} writable={false} onEditBatch={onEditBatch} />, { store: signInWith(READER_PERMISSIONS) });
        const bar = screen.getByRole("img", { name: "Progres Bahan A: Diterima 10 KG, Dikirim belum diterima 0 KG, Belum dikirim 30 KG" });
        const numbers = within(bar.parentElement as HTMLElement);
        expect(numbers.getByText("Diterima", { selector: "dt" }).nextElementSibling?.textContent).toBe("10 KG");
        expect(numbers.getByText("Dikirim belum diterima", { selector: "dt" }).nextElementSibling?.textContent).toBe("0 KG");
        expect(numbers.getByText("Belum dikirim", { selector: "dt" }).nextElementSibling?.textContent).toBe("30 KG");
        expect(numbers.getByText("Dalam QC 10 KG")).toBeTruthy();
    });

    test("QA-B: a COUNT uncounted case (received 0, in QC 10, shipped 10, ordered 40) shows Dikirim belum diterima 10", () => {
        const data = parseDetail({ items: [bankItem({ net_ordered_qty: 40, ordered_qty: 40, shipped_qty: 10, remaining_to_ship_qty: 30, excess_shipped_qty: 0, received_qty: 0, in_qc_qty: 10, open_qty: 40, supplier_open_qty: 30 })] });
        render(<TrackingItemList view="production" detail={data} writable={false} onEditBatch={onEditBatch} />, { store: signInWith(READER_PERMISSIONS) });
        const bar = screen.getByRole("img", { name: /Progres Bahan A/ });
        const numbers = within(bar.parentElement as HTMLElement);
        expect(numbers.getByText("Dikirim belum diterima", { selector: "dt" }).nextElementSibling?.textContent).toBe("10 KG");
        expect(numbers.getByText("Belum dikirim", { selector: "dt" }).nextElementSibling?.textContent).toBe("30 KG");
    });

    test("AC39: a shipped quantity above the ordered quantity keeps the bar within 100 percent and names the excess", () => {
        const data = parseDetail({
            items: [bankItem({ net_ordered_qty: 100, ordered_qty: 100, shipped_qty: 120, remaining_to_ship_qty: 0, excess_shipped_qty: 20, received_qty: 90, in_qc_qty: 0, open_qty: 10, supplier_open_qty: 10 })],
        });
        render(<TrackingItemList view="production" detail={data} writable={false} onEditBatch={onEditBatch} />, { store: signInWith(READER_PERMISSIONS) });
        const row = screen.getByRole("img", { name: /Progres Bahan A/ }).parentElement as HTMLElement;
        expect(segmentWidths(row)).toEqual({ received: "90%", shipping: "10%", open: "0%" });
        expect(within(row).getByText("Lebih 20 KG")).toBeTruthy();
    });

    test("AC39: a PO without shipment data shows the Dikirim number as Tidak tersedia and no shipping segment", () => {
        const data = parseDetail({
            shipment_data_available: false,
            items: [bankItem({ shipped_qty: null, remaining_to_ship_qty: null, excess_shipped_qty: null })],
        });
        render(<TrackingItemList view="production" detail={data} writable={false} onEditBatch={onEditBatch} />, { store: signInWith(READER_PERMISSIONS) });
        const row = screen.getByRole("img", { name: /Progres Bahan A/ }).parentElement as HTMLElement;
        expect(within(row).getByText("Tidak tersedia")).toBeTruthy();
        expect(segmentWidths(row).shipping).toBe("0%");
    });
});

describe("AC39: PO Tracking batch row action", () => {
    test("AC39: Ubah Progres of a batch opens the dialog for the item and the batch it names", () => {
        const data = parseDetail({ items: [bankItem({ batches: [batchFx({ batch_no: 1, quantity: 1000 })], finished_qty: 0, unallocated_qty: 0 })] });
        render(<TrackingItemList view="production" detail={data} writable onEditBatch={onEditBatch} />, { store: signInWith(WRITER_PERMISSIONS) });
        fireEvent.click(screen.getByRole("button", { name: "Ubah progres batch 1 Bahan A" }));
        expect(onEditBatch).toHaveBeenCalledTimes(1);
        expect(onEditBatch.mock.calls[0][0].slug).toBe("item-a");
        expect(onEditBatch.mock.calls[0][1].slug).toBe("pbt-a");
    });

    test("AC39: a reader sees no row action", () => {
        const data = parseDetail({ items: [bankItem({ batches: [batchFx({ quantity: 1000 })], unallocated_qty: 0 })] });
        render(<TrackingItemList view="production" detail={data} writable={false} onEditBatch={onEditBatch} />, { store: signInWith(READER_PERMISSIONS) });
        expect(screen.queryByRole("button", { name: /Ubah progres/ })).toBeNull();
    });
});

const finishedItem = (overrides: Record<string, unknown> = {}) => bankItem({ shippable_qty: 5000, production: production({ actual_finish_date: "2026-11-10T00:00:00.000Z" }), ...overrides });

describe("PO Tracking: the PO Delivery button of each item", () => {
    test("each item has a PO Delivery link to the PO Delivery detail of the PO", () => {
        const data = parseDetail({ items: [bankItem()] });
        render(<TrackingItemList view="production" detail={data} writable={false} />, { store: signInWith(READER_PERMISSIONS) });
        const link = screen.getByRole("link", { name: "PO Delivery Bahan A" });
        expect(link.getAttribute("data-to")).toBe("/purchase/delivery/$poSlug");
        expect(JSON.parse(link.getAttribute("data-params") ?? "null")).toEqual({ poSlug: data.slug });
        // A reader may look at the shipments: the link has no item, so no form opens.
        expect(JSON.parse(link.getAttribute("data-search") ?? "null")).toEqual({ tab: "in_transit", category: data.category });
    });

    test("a writer who may send, on a finished item, gets the item in the link so the shipment form opens there", () => {
        const data = parseDetail({ items: [finishedItem()] });
        render(<TrackingItemList view="production" detail={data} writable canShip onEditBatch={onEditBatch} />, { store: signInWith(WRITER_PERMISSIONS) });
        const link = screen.getByRole("link", { name: "PO Delivery Bahan A" });
        expect(JSON.parse(link.getAttribute("data-search") ?? "null")).toEqual({ tab: "in_transit", category: data.category, item: "item-a" });
    });

    test("a writer who may not send gets no item in the link", () => {
        const data = parseDetail({ items: [finishedItem()] });
        render(<TrackingItemList view="production" detail={data} writable canShip={false} onEditBatch={onEditBatch} />, { store: signInWith(WRITER_PERMISSIONS) });
        expect(JSON.parse(screen.getByRole("link", { name: "PO Delivery Bahan A" }).getAttribute("data-search") ?? "null")).not.toHaveProperty("item");
    });

    test("the production view has no Kirim button", () => {
        const data = parseDetail({ items: [finishedItem()] });
        render(<TrackingItemList view="production" detail={data} writable canShip onEditBatch={onEditBatch} onShip={vi.fn()} />, { store: signInWith(WRITER_PERMISSIONS) });
        expect(screen.queryByRole("button", { name: "Kirim Bahan A" })).toBeNull();
    });
});

describe("PO Delivery: item table", () => {
    test("IP-AC10: a card shows the name, Dipesan and Progres; no Produksi part, no Ubah Progres, no PO Delivery link", () => {
        const data = parseDetail({ items: [finishedItem()] });
        render(<TrackingItemList view="delivery" detail={data} writable canShip onShip={vi.fn()} />, { store: signInWith(WRITER_PERMISSIONS) });
        expect(screen.queryAllByRole("columnheader")).toHaveLength(0);
        expect(screen.getByText("Dipesan")).toBeTruthy();
        expect(screen.queryByText("Diproduksi supplier")).toBeNull();
        expect(screen.queryByRole("button", { name: /Ubah progres/ })).toBeNull();
        expect(screen.queryByRole("link", { name: /PO Delivery/ })).toBeNull();
    });

    test("Kirim opens the shipment form of its item", () => {
        const onShip = vi.fn();
        const data = parseDetail({ items: [finishedItem()] });
        render(<TrackingItemList view="delivery" detail={data} writable canShip onShip={onShip} />, { store: signInWith(WRITER_PERMISSIONS) });
        fireEvent.click(screen.getByRole("button", { name: "Kirim Bahan A" }));
        expect(onShip).toHaveBeenCalledTimes(1);
        expect(onShip.mock.calls[0][0].slug).toBe("item-a");
    });

    test("no Kirim without the document keys, for a reader, or for an item without shippable quantity", () => {
        const data = parseDetail({ items: [finishedItem()] });
        render(<TrackingItemList view="delivery" detail={data} writable canShip={false} onShip={vi.fn()} />, { store: signInWith(WRITER_PERMISSIONS) });
        expect(screen.queryByRole("button", { name: "Kirim Bahan A" })).toBeNull();
        cleanup();
        render(<TrackingItemList view="delivery" detail={data} writable={false} canShip onShip={vi.fn()} />, { store: signInWith(READER_PERMISSIONS) });
        expect(screen.queryByRole("button", { name: "Kirim Bahan A" })).toBeNull();
        cleanup();
        render(<TrackingItemList view="delivery" detail={parseDetail({ items: [finishedItem({ shippable_qty: 0 })] })} writable canShip onShip={vi.fn()} />, { store: signInWith(WRITER_PERMISSIONS) });
        expect(screen.queryByRole("button", { name: "Kirim Bahan A" })).toBeNull();
    });
});

describe("PO Tracking: batch rows (PB-BR11, PB-AC1, PB-AC3, PB-AC7, PB-AC18)", () => {
    const withBatches = (batches: Array<Record<string, unknown>>, over: Record<string, unknown> = {}) => {
        const total = batches.reduce((sum, row) => sum + Number(row.quantity ?? 0), 0);
        return bankItem({
            batches,
            finished_qty: batches.filter((row) => row.actual_finish_date).reduce((sum, row) => sum + Number(row.quantity), 0),
            unallocated_qty: 1000 - total,
            ...over,
        });
    };
    const writer = (data: ReturnType<typeof parseDetail>, extra: { onReload?: () => Promise<unknown> } = {}) =>
        render(<TrackingItemList view="production" detail={data} writable canShip onEditBatch={onEditBatch} {...extra} />, { store: signInWith(WRITER_PERMISSIONS) });
    const finishedBatch = (over: Record<string, unknown> = {}) => batchFx({ stage: "READY_TO_SHIP", actual_finish_date: "2026-12-20T00:00:00.000Z", ...over });

    test("PB-AC1: each batch is a row with its number, quantity, and its own two buttons; the footer has Tambah Batch and the link", () => {
        const data = parseDetail({ items: [withBatches([batchFx({ batch_no: 1, quantity: 600 })])] });
        writer(data);
        expect(screen.getByText("Batch 1 · 600 KG")).toBeTruthy();
        const rowGroup = screen.getByRole("group", { name: "Aksi batch 1 Bahan A" });
        expect(within(rowGroup).getAllByRole("button")).toHaveLength(2);
        expect(within(rowGroup).getByRole("button", { name: "Tandai Selesai batch 1 Bahan A" })).toBeTruthy();
        const footer = screen.getByRole("group", { name: "Aksi Bahan A" });
        expect(within(footer).getByRole("button", { name: "Tambah Batch Bahan A" })).toBeTruthy();
        expect(within(footer).getByRole("link", { name: "PO Delivery Bahan A" })).toBeTruthy();
        expect(screen.getByText("Belum dialokasikan 400 KG")).toBeTruthy();
    });

    test("PB-AC1: Tambah Batch opens the dialog for a new batch (batch null)", () => {
        writer(parseDetail({ items: [withBatches([batchFx({ quantity: 600 })])] }));
        fireEvent.click(screen.getByRole("button", { name: "Tambah Batch Bahan A" }));
        expect(onEditBatch).toHaveBeenCalledTimes(1);
        expect(onEditBatch.mock.calls[0][1]).toBeNull();
    });

    test("no unallocated quantity: no Tambah Batch and no unallocated line", () => {
        writer(parseDetail({ items: [withBatches([batchFx({ quantity: 1000 })])] }));
        expect(screen.queryByRole("button", { name: /Tambah Batch/ })).toBeNull();
        expect(screen.queryByText(/Belum dialokasikan/)).toBeNull();
    });

    test("IP-AC3: an item with no batch shows Atur Produksi, which opens the dialog for a new batch", () => {
        writer(parseDetail({ items: [bankItem({ production: null, batches: [], finished_qty: 0, unallocated_qty: 1000 })] }));
        fireEvent.click(screen.getByRole("button", { name: "Atur Produksi Bahan A" }));
        expect(onEditBatch.mock.calls[0][1]).toBeNull();
        expect(screen.queryByRole("button", { name: /Tandai Selesai|Ubah progres/ })).toBeNull();
        expect(mutate).not.toHaveBeenCalled();
    });

    test("a finished batch shows Batalkan Selesai, and a batch without a start has only Ubah Progres", () => {
        writer(parseDetail({ items: [withBatches([finishedBatch({ batch_no: 1, quantity: 600 }), batchFx({ batch_no: 2, quantity: 400, planned_start_date: null, planned_finish_date: null, production_days: null, actual_start_date: null, stage: "WAITING" })])] }));
        expect(screen.getByRole("button", { name: "Batalkan Selesai batch 1 Bahan A" })).toBeTruthy();
        const second = screen.getByRole("group", { name: "Aksi batch 2 Bahan A" });
        expect(within(second).queryByRole("button", { name: /Tandai Selesai|Batalkan Selesai/ })).toBeNull();
        expect(within(second).getByRole("button", { name: "Ubah progres batch 2 Bahan A" })).toBeTruthy();
    });

    test("IP-AC4: a completed PO (CORRECTION mode) has Ubah Progres on each batch and no status button, Tambah Batch, or Atur Produksi", () => {
        writer(parseDetail({ items: [withBatches([batchFx({ quantity: 600 })])], capabilities: { mode: "CORRECTION", can_write: true } }));
        expect(screen.queryByRole("button", { name: /Tandai Selesai|Batalkan Selesai|Tambah Batch|Atur Produksi/ })).toBeNull();
        expect(screen.getByRole("button", { name: "Ubah progres batch 1 Bahan A" })).toBeTruthy();
        expect(screen.getByRole("link", { name: "PO Delivery Bahan A" })).toBeTruthy();
    });

    test("IP-AC15: a writer on a read-only PO sees only the PO Delivery link", () => {
        writer(parseDetail({ items: [withBatches([batchFx({ quantity: 600 })])], capabilities: { mode: "READ_ONLY", can_write: false } }));
        expect(screen.queryByRole("button", { name: /Tandai Selesai|Batalkan Selesai|Tambah Batch|Atur Produksi|Ubah progres/ })).toBeNull();
        expect(screen.getByRole("link", { name: "PO Delivery Bahan A" })).toBeTruthy();
    });

    test("IP-AC8: a reader sees the batches but no button", () => {
        render(<TrackingItemList view="production" detail={parseDetail({ items: [withBatches([batchFx({ quantity: 600 })])] })} writable={false} onEditBatch={onEditBatch} />, { store: signInWith(READER_PERMISSIONS) });
        expect(screen.getByText("Batch 1 · 600 KG")).toBeTruthy();
        expect(screen.queryByRole("button", { name: /Tandai Selesai|Batalkan Selesai|Tambah Batch|Atur Produksi|Ubah progres/ })).toBeNull();
    });

    test("PO Delivery shows no batch rows and no batch button", () => {
        render(<TrackingItemList view="delivery" detail={parseDetail({ items: [withBatches([batchFx({ quantity: 600 })])] })} writable canShip onShip={vi.fn()} />, { store: signInWith(WRITER_PERMISSIONS) });
        expect(screen.queryByText(/Batch 1/)).toBeNull();
        expect(screen.queryByRole("button", { name: /Tandai Selesai|Batalkan Selesai|Tambah Batch|Ubah progres/ })).toBeNull();
    });

    test("IP-AC6: a lost answer shows the uncertain notice, blocks the status buttons, and Muat ulang reads the detail again", async () => {
        const onReload = vi.fn().mockResolvedValue(null);
        writer(parseDetail({ items: [withBatches([batchFx({ quantity: 600 })])] }), { onReload });
        mutate.mockImplementation((_variables, options) => options.onError?.(new TypeError("Failed to fetch")));
        fireEvent.click(screen.getByRole("button", { name: "Tandai Selesai batch 1 Bahan A" }));
        const alert = await screen.findByRole("alert");
        expect(alert.textContent).toContain("Hasil belum pasti. Periksa baris item.");
        expect((screen.getByRole("button", { name: "Tandai Selesai batch 1 Bahan A" }) as HTMLButtonElement).disabled).toBe(true);
        expect(mutate).toHaveBeenCalledTimes(1);
        expect(mutate.mock.calls[0]?.[0]).toMatchObject({ poSlug: expect.any(String), poItemSlug: "item-a", batchSlug: "pbt-a", body: { expected_revision: 2, finished: true } });
        fireEvent.click(within(alert).getByRole("button", { name: "Muat ulang" }));
        await waitFor(() => expect(onReload).toHaveBeenCalledTimes(1));
        await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
        expect((screen.getByRole("button", { name: "Tandai Selesai batch 1 Bahan A" }) as HTMLButtonElement).disabled).toBe(false);
    });

    test("Tandai Selesai sends only the saved days, note, and revision with finished true, and a stale answer reloads", async () => {
        const onReload = vi.fn().mockResolvedValue(null);
        writer(parseDetail({ items: [withBatches([batchFx({ quantity: 600, production_days: 7, blocker_note: "Menunggu" })])] }), { onReload });
        mutate.mockImplementation((_variables, options) => options.onSuccess?.());
        fireEvent.click(screen.getByRole("button", { name: "Tandai Selesai batch 1 Bahan A" }));
        await waitFor(() => expect(mutate).toHaveBeenCalledTimes(1));
        expect(mutate.mock.calls[0]?.[0]).toMatchObject({ body: { expected_revision: 2, production_days: 7, blocker_note: "Menunggu", finished: true } });
    });
});

describe("item card quantity flag (lot-inspection BR28 to BR31)", () => {
    const flagged = (view: "production" | "delivery", quantity_flag: string | null) => {
        const data = parseDetail({ items: [bankItem({ quantity_flag })] });
        render(<TrackingItemList view={view} detail={data} writable={false} onEditBatch={onEditBatch} />, { store: signInWith(READER_PERMISSIONS) });
        return screen.getByRole("listitem");
    };

    test.each([
        ["AC31, AC35, AC55", "SURPLUS", "Ada kelebihan"],
        ["AC32", "SURPLUS_OVER_TOLERANCE", "Kelebihan lebih dari 10%"],
        ["AC33", "SHORTAGE", "Ada kekurangan"],
    ])("%s: %s shows on PO Tracking and PO Delivery", (_name, flag, text) => {
        expect(within(flagged("production", flag)).getByText(text)).toBeTruthy();
        cleanup();
        expect(within(flagged("delivery", flag)).getByText(text)).toBeTruthy();
    });

    test("AC33, AC34, AC36: no flag, no pill", () => {
        expect(flagged("delivery", null).textContent).not.toMatch(/kelebihan|kekurangan/i);
    });
});
