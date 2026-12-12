// @vitest-environment jsdom
import { describe, test, expect, vi, beforeEach } from "vitest";
import { screen, fireEvent, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { PERMISSIONS } from "@/shared/permissions";
import { ResponsePurchaseTrackingShipmentSchema } from "@erp/shared/purchase/tracking/tracking.schema";
import { formatTrackingDate } from "@/features/purchase/tracking/tracking-format";
import { shipment } from "./fixtures";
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
        fireEvent.click(screen.getByRole("button", { name: "Ubah pengiriman SJ-OASE-0001" }));
        expect(onOpenShipment).toHaveBeenCalledWith("ship-open");
    });

    test("shows Lihat when the user can only read", () => {
        view(READER_PERMISSIONS, false);
        expect(screen.getByRole("button", { name: "Lihat pengiriman SJ-OASE-0003" })).toBeTruthy();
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
