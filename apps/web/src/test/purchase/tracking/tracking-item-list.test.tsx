// @vitest-environment jsdom
import { describe, test, expect, vi, beforeAll, beforeEach } from "vitest";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { ResponsePurchaseTrackingDetailSchema } from "@erp/shared/purchase/tracking/tracking.schema";
import { TrackingItemList } from "@/features/purchase/tracking/components/tracking-item-list";
import { detail, production, trackingItem } from "./fixtures";
import { READER_PERMISSIONS, WRITER_PERMISSIONS, render, signInWith } from "./render-with-store";

const onEditProduction = vi.fn();
const mutate = vi.fn();

// The row status button saves through the production hook; these tests only check what the row shows and sends.
vi.mock("@/features/purchase/tracking/use.tracking", () => ({
    useFormTrackingProduction: () => ({ mutate, isPending: false }),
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
    onEditProduction.mockReset();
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
        render(<TrackingItemList view="production" detail={finished(ata, eta)} writable={false} onEditProduction={onEditProduction} />, { store: signInWith(READER_PERMISSIONS) });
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
        render(<TrackingItemList view="production" detail={data} writable={false} onEditProduction={onEditProduction} />, { store: signInWith(READER_PERMISSIONS) });
        expect(screen.queryAllByRole("columnheader")).toHaveLength(0);
        expect(screen.queryByRole("table")).toBeNull();
        expect(screen.getAllByRole("listitem")).toHaveLength(1);
    });

    test("IP-AC9: the card names the item in bold above its code, and shows Dipesan with the quantity", () => {
        const data = parseDetail({ items: [bankItem()] });
        render(<TrackingItemList view="production" detail={data} writable={false} onEditProduction={onEditProduction} />, { store: signInWith(READER_PERMISSIONS) });
        const name = screen.getByText("Bahan A");
        expect(name.className).toContain("font-bold");
        expect(name.nextElementSibling?.textContent).toBe("RM-A");
        expect(screen.getByText("Dipesan").nextElementSibling?.textContent).toBe("1.000 KG");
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
        render(<TrackingItemList view="production" detail={data} writable={false} onEditProduction={onEditProduction} />, { store: signInWith(READER_PERMISSIONS) });
        expect(screen.getByText("Diproduksi supplier")).toBeTruthy();
        expect(screen.getByText("Terlambat 5 hari")).toBeTruthy();
        expect(screen.getByText("Mulai 05 Mar 2027 · 30 hari · ETA 04 Apr 2027 · Aktual: 06 Mar 2027 – 09 Apr 2027")).toBeTruthy();
        expect(screen.getByText("Kendala: Menunggu bahan")).toBeTruthy();
    });

    test("an item with no production says so", () => {
        const data = parseDetail({ items: [bankItem({ production: null })] });
        render(<TrackingItemList view="production" detail={data} writable={false} onEditProduction={onEditProduction} />, { store: signInWith(READER_PERMISSIONS) });
        expect(screen.getByText("Belum ada progres")).toBeTruthy();
    });
});

describe("AC39: PO Tracking item progress bar", () => {
    test("AC39: the item row shows the disjoint parts Diterima 600 KG, Dikirim belum diterima 200 KG and Belum dikirim 200 KG of 1.000 KG, with Dalam QC 100 KG as text", () => {
        const data = parseDetail({ items: [bankItem()] });
        render(<TrackingItemList view="production" detail={data} writable={false} onEditProduction={onEditProduction} />, { store: signInWith(READER_PERMISSIONS) });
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
        render(<TrackingItemList view="production" detail={data} writable={false} onEditProduction={onEditProduction} />, { store: signInWith(READER_PERMISSIONS) });
        const row = screen.getByRole("img", { name: /Progres Bahan A/ }).parentElement as HTMLElement;
        expect(segmentWidths(row)).toEqual({ received: "60%", shipping: "20%", open: "20%" });
    });

    test("QA-B: received 10, shipped 10 and ordered 40 (DIRECT) show Diterima 10, Dikirim belum diterima 0, Belum dikirim 30, and Dalam QC 10 as text", () => {
        const data = parseDetail({ items: [bankItem({ net_ordered_qty: 40, ordered_qty: 40, shipped_qty: 10, remaining_to_ship_qty: 30, excess_shipped_qty: 0, received_qty: 10, in_qc_qty: 10, open_qty: 30, supplier_open_qty: 30 })] });
        render(<TrackingItemList view="production" detail={data} writable={false} onEditProduction={onEditProduction} />, { store: signInWith(READER_PERMISSIONS) });
        const bar = screen.getByRole("img", { name: "Progres Bahan A: Diterima 10 KG, Dikirim belum diterima 0 KG, Belum dikirim 30 KG" });
        const numbers = within(bar.parentElement as HTMLElement);
        expect(numbers.getByText("Diterima", { selector: "dt" }).nextElementSibling?.textContent).toBe("10 KG");
        expect(numbers.getByText("Dikirim belum diterima", { selector: "dt" }).nextElementSibling?.textContent).toBe("0 KG");
        expect(numbers.getByText("Belum dikirim", { selector: "dt" }).nextElementSibling?.textContent).toBe("30 KG");
        expect(numbers.getByText("Dalam QC 10 KG")).toBeTruthy();
    });

    test("QA-B: a COUNT uncounted case (received 0, in QC 10, shipped 10, ordered 40) shows Dikirim belum diterima 10", () => {
        const data = parseDetail({ items: [bankItem({ net_ordered_qty: 40, ordered_qty: 40, shipped_qty: 10, remaining_to_ship_qty: 30, excess_shipped_qty: 0, received_qty: 0, in_qc_qty: 10, open_qty: 40, supplier_open_qty: 30 })] });
        render(<TrackingItemList view="production" detail={data} writable={false} onEditProduction={onEditProduction} />, { store: signInWith(READER_PERMISSIONS) });
        const bar = screen.getByRole("img", { name: /Progres Bahan A/ });
        const numbers = within(bar.parentElement as HTMLElement);
        expect(numbers.getByText("Dikirim belum diterima", { selector: "dt" }).nextElementSibling?.textContent).toBe("10 KG");
        expect(numbers.getByText("Belum dikirim", { selector: "dt" }).nextElementSibling?.textContent).toBe("30 KG");
    });

    test("AC39: a shipped quantity above the ordered quantity keeps the bar within 100 percent and names the excess", () => {
        const data = parseDetail({
            items: [bankItem({ net_ordered_qty: 100, ordered_qty: 100, shipped_qty: 120, remaining_to_ship_qty: 0, excess_shipped_qty: 20, received_qty: 90, in_qc_qty: 0, open_qty: 10, supplier_open_qty: 10 })],
        });
        render(<TrackingItemList view="production" detail={data} writable={false} onEditProduction={onEditProduction} />, { store: signInWith(READER_PERMISSIONS) });
        const row = screen.getByRole("img", { name: /Progres Bahan A/ }).parentElement as HTMLElement;
        expect(segmentWidths(row)).toEqual({ received: "90%", shipping: "10%", open: "0%" });
        expect(within(row).getByText("Lebih 20 KG")).toBeTruthy();
    });

    test("AC39: a PO without shipment data shows the Dikirim number as Tidak tersedia and no shipping segment", () => {
        const data = parseDetail({
            shipment_data_available: false,
            items: [bankItem({ shipped_qty: null, remaining_to_ship_qty: null, excess_shipped_qty: null })],
        });
        render(<TrackingItemList view="production" detail={data} writable={false} onEditProduction={onEditProduction} />, { store: signInWith(READER_PERMISSIONS) });
        const row = screen.getByRole("img", { name: /Progres Bahan A/ }).parentElement as HTMLElement;
        expect(within(row).getByText("Tidak tersedia")).toBeTruthy();
        expect(segmentWidths(row).shipping).toBe("0%");
    });
});

describe("AC39: PO Tracking item row action", () => {
    test("AC39: the row action opens the production dialog for the item it names", () => {
        const data = parseDetail({ items: [bankItem()] });
        render(<TrackingItemList view="production" detail={data} writable onEditProduction={onEditProduction} />, { store: signInWith(WRITER_PERMISSIONS) });
        fireEvent.click(screen.getByRole("button", { name: "Ubah progres Bahan A" }));
        expect(onEditProduction).toHaveBeenCalledTimes(1);
        expect(onEditProduction.mock.calls[0][0].slug).toBe("item-a");
    });

    test("AC39: a reader sees no row action", () => {
        const data = parseDetail({ items: [bankItem()] });
        render(<TrackingItemList view="production" detail={data} writable={false} onEditProduction={onEditProduction} />, { store: signInWith(READER_PERMISSIONS) });
        expect(screen.queryByRole("button", { name: "Ubah progres Bahan A" })).toBeNull();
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
        render(<TrackingItemList view="production" detail={data} writable canShip onEditProduction={onEditProduction} />, { store: signInWith(WRITER_PERMISSIONS) });
        const link = screen.getByRole("link", { name: "PO Delivery Bahan A" });
        expect(JSON.parse(link.getAttribute("data-search") ?? "null")).toEqual({ tab: "in_transit", category: data.category, item: "item-a" });
    });

    test("a writer who may not send gets no item in the link", () => {
        const data = parseDetail({ items: [finishedItem()] });
        render(<TrackingItemList view="production" detail={data} writable canShip={false} onEditProduction={onEditProduction} />, { store: signInWith(WRITER_PERMISSIONS) });
        expect(JSON.parse(screen.getByRole("link", { name: "PO Delivery Bahan A" }).getAttribute("data-search") ?? "null")).not.toHaveProperty("item");
    });

    test("the production view has no Kirim button", () => {
        const data = parseDetail({ items: [finishedItem()] });
        render(<TrackingItemList view="production" detail={data} writable canShip onEditProduction={onEditProduction} onShip={vi.fn()} />, { store: signInWith(WRITER_PERMISSIONS) });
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

describe("PO Tracking: status button in the row (IP-BR1, IP-BR4, IP-BR5, IP-BR11)", () => {
    const startedItem = (overrides: Record<string, unknown> = {}) => bankItem({ production: production({ planned_start_date: "2027-03-05T00:00:00.000Z", production_days: 7 }), ...overrides });
    const writer = (data: ReturnType<typeof parseDetail>, extra: { onReload?: () => Promise<unknown> } = {}) =>
        render(<TrackingItemList view="production" detail={data} writable canShip onEditProduction={onEditProduction} {...extra} />, { store: signInWith(WRITER_PERMISSIONS) });

    test("IP-AC8: a started, unfinished item in an active PO shows Tandai Selesai and PO Delivery, at most two buttons in the Aksi cell", () => {
        writer(parseDetail({ items: [startedItem()] }));
        const footer = screen.getByRole("group", { name: "Aksi Bahan A" });
        expect(within(footer).getByRole("button", { name: "Tandai Selesai Bahan A" })).toBeTruthy();
        expect(within(footer).getByRole("button", { name: "Ubah progres Bahan A" }).textContent).toBe("Ubah Progres");
        expect(within(footer).getAllByRole("button")).toHaveLength(2);
        // PO Delivery is a link at the right of the footer, not a third button.
        expect(within(footer).getByRole("link", { name: "PO Delivery Bahan A" })).toBeTruthy();
    });

    test("IP-AC3: an item with no production shows Atur Produksi and no Tandai Selesai", () => {
        writer(parseDetail({ items: [bankItem({ production: null })] }));
        fireEvent.click(screen.getByRole("button", { name: "Atur Produksi Bahan A" }));
        expect(onEditProduction).toHaveBeenCalledTimes(1);
        expect(screen.queryByRole("button", { name: "Tandai Selesai Bahan A" })).toBeNull();
        expect(screen.queryByRole("button", { name: "Ubah progres Bahan A" })).toBeNull();
        expect(mutate).not.toHaveBeenCalled();
    });

    test("a finished item shows Batalkan Selesai", () => {
        writer(parseDetail({ items: [finishedItem()] }));
        expect(screen.getByRole("button", { name: "Batalkan Selesai Bahan A" })).toBeTruthy();
    });

    test("IP-AC4: a completed PO (CORRECTION mode) has no status button; the edit icon stays", () => {
        writer(parseDetail({ items: [startedItem()], capabilities: { mode: "CORRECTION", can_write: true } }));
        expect(screen.queryByRole("button", { name: /Tandai Selesai|Batalkan Selesai|Atur Produksi/ })).toBeNull();
        expect(screen.getByRole("button", { name: "Ubah progres Bahan A" })).toBeTruthy();
        expect(screen.getByRole("link", { name: "PO Delivery Bahan A" })).toBeTruthy();
    });

    test("IP-AC15: a writer on a read-only PO sees no status button and no edit icon, only PO Delivery", () => {
        writer(parseDetail({ items: [startedItem()], capabilities: { mode: "READ_ONLY", can_write: false } }));
        expect(screen.queryByRole("button", { name: /Tandai Selesai|Batalkan Selesai|Atur Produksi|Ubah progres/ })).toBeNull();
        expect(screen.getByRole("link", { name: "PO Delivery Bahan A" })).toBeTruthy();
    });

    test("IP-AC8: a reader sees no status button", () => {
        render(<TrackingItemList view="production" detail={parseDetail({ items: [startedItem()] })} writable={false} onEditProduction={onEditProduction} />, { store: signInWith(READER_PERMISSIONS) });
        expect(screen.queryByRole("button", { name: /Tandai Selesai|Batalkan Selesai|Atur Produksi/ })).toBeNull();
    });

    test("PO Delivery has no status button", () => {
        render(<TrackingItemList view="delivery" detail={parseDetail({ items: [startedItem()] })} writable canShip onEditProduction={onEditProduction} onShip={vi.fn()} />, { store: signInWith(WRITER_PERMISSIONS) });
        expect(screen.queryByRole("button", { name: /Tandai Selesai|Batalkan Selesai|Atur Produksi/ })).toBeNull();
    });

    test("IP-AC6: a lost answer shows the uncertain notice above the table, and Muat ulang reads the detail again", async () => {
        const onReload = vi.fn().mockResolvedValue(null);
        writer(parseDetail({ items: [startedItem()] }), { onReload });
        mutate.mockImplementation((_variables, options) => options.onError?.(new TypeError("Failed to fetch")));
        fireEvent.click(screen.getByRole("button", { name: "Tandai Selesai Bahan A" }));
        const alert = await screen.findByRole("alert");
        expect(alert.textContent).toContain("Hasil belum pasti. Periksa baris item.");
        // IP-BR7: no new status request before the row is read again.
        expect((screen.getByRole("button", { name: "Tandai Selesai Bahan A" }) as HTMLButtonElement).disabled).toBe(true);
        expect(mutate).toHaveBeenCalledTimes(1);
        fireEvent.click(within(alert).getByRole("button", { name: "Muat ulang" }));
        await waitFor(() => expect(onReload).toHaveBeenCalledTimes(1));
        await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
        expect((screen.getByRole("button", { name: "Tandai Selesai Bahan A" }) as HTMLButtonElement).disabled).toBe(false);
    });
});
