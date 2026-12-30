// @vitest-environment jsdom
import { describe, test, expect, vi, beforeEach } from "vitest";
import { screen, fireEvent, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { PERMISSIONS } from "@/shared/permissions";
import { ResponsePurchaseTrackingShipmentSchema } from "@erp/shared/purchase/tracking/tracking.schema";
import { formatTrackingDate } from "@/features/purchase/tracking/tracking-format";
import { countedItem, countedLot, shipment } from "./fixtures";
import { WRITER_PERMISSIONS, render, signInWith } from "./render-with-store";

let shipmentsData: unknown;

vi.mock("@/features/purchase/tracking/use.tracking", () => ({
    useTrackingShipments: () => ({ data: shipmentsData, isPending: false, isError: false, isFetching: false, refetch: vi.fn() }),
}));
vi.mock("@tanstack/react-router", () => ({
    Link: ({ children, to, params, ...rest }: { children: ReactNode; to?: string; params?: Record<string, string> } & Record<string, unknown>) => (
        <a href="#" data-to={to} data-params={JSON.stringify(params)} aria-label={rest["aria-label"] as string | undefined}>{children}</a>
    ),
}));

import { TrackingShipmentsSection } from "@/features/purchase/tracking/components/tracking-shipments-section";

const parse = (overrides: Record<string, unknown>) => ResponsePurchaseTrackingShipmentSchema.parse(shipment(overrides));
const OPEN = parse({ slug: "ship-open", reference: "SJ-OASE-0001" });
const IN_QC = parse({
    slug: "ship-qc",
    reference: "SJ-OASE-0002",
    qc_incoming: { slug: "qci-3", code: "QCI-0003", status: "AWAITING_RECEIPT" },
});
const RECEIVED = parse({
    slug: "ship-done",
    reference: "SJ-OASE-0003",
    arrived_on: "2026-12-15T00:00:00.000Z",
    is_received: true,
    note: "Kapal ditunda supplier",
    qc_incoming: { slug: "qci-4", code: "QCI-0004", status: "QUANTITY_CHECK" },
});
const READER_PERMISSIONS = [PERMISSIONS.purchase.trackingRead, PERMISSIONS.purchase.importRead];
const WITH_QC = [...WRITER_PERMISSIONS, PERMISSIONS.qc.incomingCreate, PERMISSIONS.purchase.importReceive, PERMISSIONS.qc.incomingRead];
const onOpenShipment = vi.fn();

const view = (permissions: string[], canWrite = true) =>
    render(<TrackingShipmentsSection poSlug="po-a" canWrite={canWrite} dataAvailable onOpenShipment={onOpenShipment} />, { store: signInWith(permissions) });

const stepState = (card: HTMLElement, label: string) => {
    const steps = within(within(card).getByRole("list", { name: "Tahap pengiriman" }));
    return steps.getAllByRole("listitem").find((item) => item.getAttribute("aria-label")?.startsWith(`${label}:`))?.getAttribute("data-state");
};

beforeEach(() => {
    onOpenShipment.mockReset();
    shipmentsData = { items: [OPEN, IN_QC, RECEIVED], total: 3, page: 1, take: 10 };
});

describe("shipment cards without Tandai Tiba (BR9, AC13)", () => {
    test("AC13: no card offers Tandai Tiba, for a user who holds every key", () => {
        view(WITH_QC);
        expect(screen.queryByRole("button", { name: /Tandai tiba/i })).toBeNull();
        expect(screen.queryByText("Tandai Tiba")).toBeNull();
    });

    test("opens Ubah for a writer and Lihat for a reader", () => {
        view(WITH_QC);
        const edit = screen.getByRole("button", { name: "Ubah pengiriman SJ-OASE-0001" });
        expect(edit.textContent).toBe("Ubah Pengiriman");
        fireEvent.click(edit);
        expect(onOpenShipment).toHaveBeenCalledWith("ship-open");
    });

    test("emphasizes only the single editable shipment and keeps a compact phone label", () => {
        shipmentsData = { items: [OPEN], total: 1, page: 1, take: 10 };
        view(WITH_QC);
        const edit = screen.getByRole("button", { name: "Ubah pengiriman SJ-OASE-0001" });
        expect(edit.classList.contains("bg-primary")).toBe(true);
        expect(edit.classList.contains("max-sm:w-full")).toBe(false);
        expect(within(edit).getByText("Pengiriman").classList.contains("hidden")).toBe(true);
        fireEvent.click(edit);
        expect(onOpenShipment).toHaveBeenCalledWith("ship-open");
    });

    test("keeps repeated actions secondary even on a final page with one shipment", () => {
        shipmentsData = { items: [IN_QC], total: 11, page: 2, take: 10 };
        view(WITH_QC);
        const edit = screen.getByRole("button", { name: "Ubah pengiriman SJ-OASE-0002" });
        expect(edit.classList.contains("bg-primary/10")).toBe(true);
        expect(edit.classList.contains("bg-primary")).toBe(false);
        expect(screen.getByRole("link", { name: "Buka dokumen QC QCI-0003" })).toBeTruthy();
    });

    test("keeps the only shipment read-only without a primary edit action", () => {
        shipmentsData = { items: [OPEN], total: 1, page: 1, take: 10 };
        view(READER_PERMISSIONS, false);
        expect(screen.getByRole("button", { name: "Lihat pengiriman SJ-OASE-0001" }).classList.contains("bg-primary")).toBe(false);
        expect(screen.queryByRole("button", { name: /Ubah pengiriman/ })).toBeNull();
    });

    test("shows Lihat when the user can only read", () => {
        view(READER_PERMISSIONS, false);
        expect(screen.getByRole("button", { name: "Lihat pengiriman SJ-OASE-0003" }).textContent).toBe("Lihat Pengiriman");
    });
});

describe("shipment card arrival status (AC47, BR34)", () => {
    // The card computes the status from the detail dates: ETA 2027-04-05 against the ATA.
    const arriving = (ata: string | null) =>
        parse({ slug: "ship-x", reference: "SJ-X", shipped_on: "2027-03-01T00:00:00.000Z", eta_date: "2027-04-05T00:00:00.000Z", transit_days: 35, arrived_on: ata, is_received: ata !== null });
    const ketepatan = () => within(screen.getByRole("article", { name: "Pengiriman SJ-X" })).getByText("Ketepatan").nextElementSibling as HTMLElement;

    test.each([
        ["arrival 2027-04-08", "2027-04-08T00:00:00.000Z", "Terlambat 3 hari", "bg-warning/10"],
        ["arrival 2027-04-03", "2027-04-03T00:00:00.000Z", "Lebih cepat 2 hari", "bg-success/10"],
        ["arrival 2027-04-05", "2027-04-05T00:00:00.000Z", "Tepat waktu", "bg-success/10"],
    ])("AC47: %s shows %s", (_name, ata, text, tone) => {
        shipmentsData = { items: [arriving(ata)], total: 1, page: 1, take: 10 };
        view(WITH_QC);
        expect(within(ketepatan()).getByText(text).className).toContain(tone);
    });

    test("AC47: a shipment without an ATA shows -", () => {
        shipmentsData = { items: [arriving(null)], total: 1, page: 1, take: 10 };
        view(WITH_QC);
        expect(ketepatan().textContent).toBe("-");
    });

    test("AC48: a legacy shipment (ETA, no transit days) arrived one day earlier shows Lebih cepat 1 hari", () => {
        shipmentsData = { items: [parse({ slug: "ship-x", reference: "SJ-X", transit_days: null, shipped_on: "2027-01-01T00:00:00.000Z", eta_date: "2027-01-11T00:00:00.000Z", arrived_on: "2027-01-10T00:00:00.000Z", is_received: true })], total: 1, page: 1, take: 10 };
        view(WITH_QC);
        expect(ketepatan().textContent).toBe("Lebih cepat 1 hari");
    });

    test("a shipment without an ETA shows - even with an ATA", () => {
        shipmentsData = { items: [parse({ slug: "ship-x", reference: "SJ-X", eta_date: null, missing_eta: true, arrived_on: "2027-04-05T00:00:00.000Z", is_received: true })], total: 1, page: 1, take: 10 };
        view(WITH_QC);
        expect(ketepatan().textContent).toBe("-");
    });
});

describe("shipment card steps and ATA (AC2, AC21)", () => {
    test("a shipped shipment without an incoming shows Dibuat and Dikirim done, Di QC and Tiba pending", () => {
        shipmentsData = { items: [OPEN], total: 1, page: 1, take: 10 };
        view(WITH_QC);
        const card = screen.getByRole("article", { name: "Pengiriman SJ-OASE-0001" });
        expect(stepState(card, "Dibuat")).toBe("done");
        expect(stepState(card, "Dikirim")).toBe("done");
        expect(stepState(card, "Di QC")).toBe("pending");
        expect(stepState(card, "Tiba")).toBe("pending");
        expect(within(card).getByText("ATA").nextElementSibling?.textContent).toBe(formatTrackingDate(null));
    });

    test("a shipment with an incoming that waits for the goods shows Di QC done and Tiba pending, with the QC link", () => {
        shipmentsData = { items: [IN_QC], total: 1, page: 1, take: 10 };
        view(WITH_QC);
        const card = screen.getByRole("article", { name: "Pengiriman SJ-OASE-0002" });
        expect(stepState(card, "Di QC")).toBe("done");
        expect(stepState(card, "Tiba")).toBe("pending");
        const link = within(card).getByRole("link", { name: "Buka dokumen QC QCI-0003" });
        expect(link.getAttribute("data-to")).toBe("/qc/incoming/$slug");
        expect(link.getAttribute("data-params")).toBe(JSON.stringify({ slug: "qci-3" }));
    });

    test("AC21: a received shipment shows Tiba done with the ATA 2026-12-15", () => {
        shipmentsData = { items: [RECEIVED], total: 1, page: 1, take: 10 };
        view(WITH_QC);
        const card = screen.getByRole("article", { name: "Pengiriman SJ-OASE-0003" });
        expect(stepState(card, "Tiba")).toBe("done");
        expect(within(card).getByText("ATA").nextElementSibling?.textContent).toBe(formatTrackingDate(new Date("2026-12-15T00:00:00.000Z")));
        expect(within(card).getByText("Tiba · QCI-0004")).toBeTruthy();
    });

    test("hides the QC link without the QC incoming read key", () => {
        shipmentsData = { items: [IN_QC], total: 1, page: 1, take: 10 };
        view(WRITER_PERMISSIONS);
        expect(screen.queryByRole("link", { name: /Buka dokumen QC/ })).toBeNull();
    });

    test("shows the latest note of the shipment (AC16)", () => {
        shipmentsData = { items: [RECEIVED], total: 1, page: 1, take: 10 };
        view(WITH_QC);
        expect(screen.getByText("Catatan: Kapal ditunda supplier")).toBeTruthy();
    });

    test("shows the transit days beside the ETA, and a dash when they are empty (BR26)", () => {
        shipmentsData = { items: [OPEN, parse({ slug: "old", reference: "S-OLD", transit_days: null })], total: 2, page: 1, take: 10 };
        view(WITH_QC);
        expect(within(screen.getByRole("article", { name: "Pengiriman SJ-OASE-0001" })).getByText("13 hari")).toBeTruthy();
        const legacy = within(screen.getByRole("article", { name: "Pengiriman S-OLD" }));
        expect(legacy.getByText("Lama Kirim")).toBeTruthy();
        expect(legacy.queryByText(/hari$/)).toBeNull();
    });

    test("uses semantic tones for shipment status, overdue and a missing ETA", () => {
        shipmentsData = {
            items: [parse({ slug: "overdue", reference: "S-4", is_shipped: true, overdue_days: 4, missing_eta: true }), parse({ slug: "ns", reference: "S-5", is_shipped: false, shipped_on: null })],
            total: 2,
            page: 1,
            take: 10,
        };
        view(WITH_QC);
        expect(screen.getByText("Terlambat 4 hari").className).toContain("bg-warning/10");
        expect(screen.getByText("ETA belum diisi").className).toContain("bg-muted");
        expect(screen.getByText("Belum dikirim").className).toContain("bg-muted");
    });
});

describe("shipment item table: received and counted (lot-inspection BR32, BR33)", () => {
    const show = (...shipments: Record<string, unknown>[]) => {
        shipmentsData = { items: shipments.map(parse), total: shipments.length, page: 1, take: 10 };
        view(WITH_QC);
    };
    /** The values of the item row by column, without the labels of the narrow view. */
    const valuesOf = (reference: string, index = 1): Record<string, string> => {
        const table = within(within(screen.getByRole("article", { name: `Pengiriman ${reference}` })).getByRole("table"));
        const cells = within(table.getAllByRole("row")[index] as HTMLElement).getAllByRole("cell");
        return Object.fromEntries(table.getAllByRole("columnheader").map((header, position) => {
            const label = header.textContent ?? "";
            const text = cells[position]?.textContent ?? "";
            return [label, text.startsWith(label) && label !== "Item" ? text.slice(label.length) : text];
        }));
    };
    const arrived = { arrived_on: "2026-12-15T00:00:00.000Z", is_received: true };

    test("AC37: Udara shows Dikirim, Diterima, Hasil hitung, Selisih, the note, and the typed reason", () => {
        show({
            slug: "ship-air", reference: "Udara", ...arrived,
            items: [countedItem(1800, { received: 1800, counted: 1860, lots: [countedLot({ note: "2 box lebih (+60)", over_receipt_reason: "Supplier kirim 2 box tambahan" })] })],
        });
        expect(valuesOf("Udara")).toEqual({
            Item: "RM-AKARTU GARANSI",
            Dikirim: "1.800 Pcs",
            Diterima: "1.800 Pcs",
            "Hasil hitung": "1.860 Pcs",
            Selisih: "+60 Pcs",
            Catatan: "2 box lebih (+60)Alasan jumlah melebihi sisa PO: Supplier kirim 2 box tambahan",
        });
    });

    test("AC38: Laut on the way shows Belum dihitung, and no Diterima, Selisih, or Ada kekurangan", () => {
        show({ slug: "ship-sea", reference: "Laut", items: [countedItem(7200, null)] });
        expect(valuesOf("Laut")).toEqual({ Item: "RM-AKARTU GARANSI", Dikirim: "7.200 Pcs", Diterima: "–", "Hasil hitung": "Belum dihitung", Selisih: "–", Catatan: "–" });
        expect(screen.queryByText(/kekurangan/i)).toBeNull();
    });

    test("BR33: a received shipment that QC did not count shows Diterima and Belum dihitung", () => {
        show({ slug: "ship-sea", reference: "Laut", ...arrived, items: [countedItem(7200, { received: 7100, counted: null })] });
        expect(valuesOf("Laut")).toMatchObject({ Diterima: "7.100 Pcs", "Hasil hitung": "Belum dihitung", Selisih: "–" });
    });

    test("AC34: a closed shortage still shows −40", () => {
        show({ slug: "ship-air", reference: "Udara", ...arrived, items: [countedItem(1800, { received: 1800, counted: 1760 })] });
        expect(valuesOf("Udara").Selisih).toBe("−40 Pcs");
    });

    test("AC35: each shipment shows its own difference, +60 and −30", () => {
        show(
            { slug: "ship-air", reference: "Udara", ...arrived, items: [countedItem(1800, { received: 1800, counted: 1860 })] },
            { slug: "ship-sea", reference: "Laut", ...arrived, items: [countedItem(7200, { received: 7200, counted: 7170 })] },
        );
        expect(valuesOf("Udara").Selisih).toBe("+60 Pcs");
        expect(valuesOf("Laut").Selisih).toBe("−30 Pcs");
    });

    test("an exact count shows 0, and two lots name their lot code", () => {
        show({
            slug: "ship-air", reference: "Udara", ...arrived,
            items: [countedItem(1800, { received: 1800, counted: 1800, lots: [countedLot({ note: "1 box kurang 5" }), countedLot({ lot_code: "LOT-0013", opened_box_reason: "Gudang penuh" })] })],
        });
        expect(valuesOf("Udara")).toMatchObject({ Selisih: "0 Pcs", Catatan: "LOT-00121 box kurang 5LOT-0013Alasan box dibuka kurang dari minimal: Gudang penuh" });
    });
});

describe("PU4 T22: Packing List files and PL Belum Ada on the cards (AC18, AC33)", () => {
    const PL = { slug: "att-1", file_name: "packing-list.pdf", document_type: "PACKING_LIST", size: 2048, url: "https://files.test/packing-list.pdf" };
    const WITH_PL = parse({ slug: "ship-pl", reference: "BL-PL", documents: [PL], missing_packing_list: false });
    const LEGACY = parse({ slug: "ship-legacy", reference: "BL-OLD", missing_packing_list: true });

    test("AC33: a card lists its Packing List with Lihat and Unduh, and a legacy shipment shows PL Belum Ada", () => {
        shipmentsData = { items: [WITH_PL, LEGACY], total: 2, page: 1, take: 10 };
        view(READER_PERMISSIONS, false);
        const withPl = screen.getByRole("article", { name: "Pengiriman BL-PL" });
        expect(within(withPl).getByRole("link", { name: "Lihat packing-list.pdf" }).getAttribute("href")).toBe(PL.url);
        expect(within(withPl).getByRole("link", { name: "Unduh packing-list.pdf" })).toBeTruthy();
        expect(within(withPl).queryByText("PL Belum Ada")).toBeNull();
        const legacy = screen.getByRole("article", { name: "Pengiriman BL-OLD" });
        expect(within(legacy).getByText("PL Belum Ada")).toBeTruthy();
    });
});
