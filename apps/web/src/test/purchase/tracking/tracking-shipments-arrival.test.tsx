// @vitest-environment jsdom
import { describe, test, expect, vi, beforeEach } from "vitest";
import { screen, fireEvent, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { PERMISSIONS } from "@/shared/permissions";
import { ResponsePurchaseTrackingShipmentSchema } from "@erp/shared/purchase/tracking/tracking.schema";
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
vi.mock("@/features/purchase/tracking/components/tracking-arrival-sheet", () => ({
    TrackingArrivalSheet: ({ shipment: entry }: { shipment: { slug: string } }) => <div role="dialog" aria-label="Tandai Tiba">{entry.slug}</div>,
}));

import { TrackingShipmentsSection } from "@/features/purchase/tracking/components/tracking-shipments-section";

const OPEN = shipment({ slug: "ship-open", reference: "SJ-OASE-0001" });
const ARRIVED = shipment({
    slug: "ship-done",
    reference: "SJ-OASE-0002",
    arrived_on: "2026-11-21T00:00:00.000Z",
    qc_incoming: { slug: "qci-3", code: "QCI-0003", status: "AWAITING_RECEIPT" },
});
const ARRIVAL_PERMISSIONS = [...WRITER_PERMISSIONS, PERMISSIONS.qc.incomingCreate, PERMISSIONS.purchase.importReceive, PERMISSIONS.qc.incomingRead];
const READER_PERMISSIONS = [PERMISSIONS.purchase.trackingRead, PERMISSIONS.purchase.importRead];
const onOpenShipment = vi.fn();

const view = (permissions: string[], category: "IMPORT" | "LOCAL" = "IMPORT", canWrite = true) =>
    render(<TrackingShipmentsSection poSlug="po-a" canWrite={canWrite} category={category} dataAvailable onOpenShipment={onOpenShipment} />, { store: signInWith(permissions) });

beforeEach(() => {
    onOpenShipment.mockReset();
    shipmentsData = { items: [OPEN, ARRIVED].map((item) => ResponsePurchaseTrackingShipmentSchema.parse(item)), total: 2, page: 1, take: 10 };
});

describe("TrackingShipmentsSection arrival (AC1, AC2, AC14)", () => {
    test("shows Ubah for an arrived shipment when the user can write", () => {
        view(ARRIVAL_PERMISSIONS);

        expect(screen.getByRole("button", { name: "Ubah pengiriman SJ-OASE-0002" })).toBeTruthy();
    });

    test("shows Lihat for an arrived shipment when the user can only read", () => {
        view(READER_PERMISSIONS, "IMPORT", false);

        expect(screen.getByRole("button", { name: "Lihat pengiriman SJ-OASE-0002" })).toBeTruthy();
    });

    test("offers Tandai Tiba only on a shipment that has not arrived, and opens its dialog", () => {
        view(ARRIVAL_PERMISSIONS);
        expect(screen.getAllByRole("button", { name: /Tandai tiba pengiriman/ })).toHaveLength(1);
        fireEvent.click(screen.getByRole("button", { name: "Tandai tiba pengiriman SJ-OASE-0001" }));
        expect(within(screen.getByRole("dialog", { name: "Tandai Tiba" })).getByText("ship-open")).toBeTruthy();
    });

    test("opens edit or view in the sheet and links the QC incoming", () => {
        view(ARRIVAL_PERMISSIONS);
        fireEvent.click(screen.getByRole("button", { name: "Ubah pengiriman SJ-OASE-0001" }));
        expect(onOpenShipment).toHaveBeenCalledWith("ship-open");
        expect(screen.getByRole("button", { name: "Ubah pengiriman SJ-OASE-0002" })).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Ubah pengiriman SJ-OASE-0002" }));
        expect(onOpenShipment).toHaveBeenLastCalledWith("ship-done");
        const incoming = screen.getByRole("link", { name: "Buka dokumen QC QCI-0003" });
        expect(incoming.getAttribute("data-to")).toBe("/qc/incoming/$slug");
        expect(incoming.getAttribute("data-params")).toBe(JSON.stringify({ slug: "qci-3" }));
        expect(screen.getByText("Tiba · QCI-0003")).toBeTruthy();
    });

    test("uses semantic tones for shipment status, overdue arrival and a missing ETA", () => {
        shipmentsData = {
            items: [
                shipment({ slug: "shipped", is_shipped: true }),
                shipment({ slug: "arrived", arrived_on: "2026-11-21T00:00:00.000Z" }),
                shipment({ slug: "overdue", is_shipped: true, overdue_days: 4, missing_eta: true }),
                shipment({ slug: "not-shipped", is_shipped: false }),
            ].map((item) => ResponsePurchaseTrackingShipmentSchema.parse(item)),
            total: 4,
            page: 1,
            take: 10,
        };
        view(ARRIVAL_PERMISSIONS);
        expect(screen.getAllByText("Dikirim").some((entry) => entry.className.includes("bg-info/10"))).toBe(true);
        expect(screen.getAllByText("Tiba")[0]?.className).toContain("bg-success/10");
        expect(screen.getByText("Terlambat 4 hari").className).toContain("bg-warning/10");
        expect(screen.getByText("ETA belum diisi").className).toContain("bg-muted");
        expect(screen.getByText("Belum dikirim").className).toContain("bg-muted");
    });

    test.each([
        ["without the QC create key", [...WRITER_PERMISSIONS, PERMISSIONS.purchase.importReceive]],
        ["without the category receive key", [...WRITER_PERMISSIONS, PERMISSIONS.qc.incomingCreate]],
        ["without the tracking write key", [PERMISSIONS.purchase.trackingRead, PERMISSIONS.purchase.importRead, PERMISSIONS.qc.incomingCreate, PERMISSIONS.purchase.importReceive]],
    ])("hides Tandai Tiba %s", (_name, permissions) => {
        view(permissions, "IMPORT", permissions.includes(PERMISSIONS.purchase.trackingWrite));
        expect(screen.queryByRole("button", { name: /Tandai tiba pengiriman/ })).toBeNull();
    });

    // AC22 (BR17): the dialog reads the QC warehouse lookup, so the Tandai Tiba keys are enough.
    test("AC22: shows Tandai Tiba with the Tandai Tiba keys and no Warehouse key and no QC incoming read key", () => {
        const keys = [...WRITER_PERMISSIONS, PERMISSIONS.qc.incomingCreate, PERMISSIONS.purchase.importReceive];
        expect(keys).not.toContain(PERMISSIONS.warehouse.read);
        expect(keys).not.toContain(PERMISSIONS.qc.incomingRead);
        view(keys);
        expect(screen.getAllByRole("button", { name: /Tandai tiba pengiriman/ })).toHaveLength(1);
    });

    test("needs the receive key of the PO category", () => {
        view(ARRIVAL_PERMISSIONS, "LOCAL");
        expect(screen.queryByRole("button", { name: /Tandai tiba pengiriman/ })).toBeNull();
    });
});

// The step state of one shipment card: "done" or "pending" on each step item.
const stepState = (card: HTMLElement, label: string) => {
    const steps = within(within(card).getByRole("list", { name: "Tahap pengiriman" }));
    return steps.getAllByRole("listitem").find((item) => item.getAttribute("aria-label")?.startsWith(`${label}:`))?.getAttribute("data-state");
};

describe("TrackingShipmentsSection cards (AC39)", () => {
    test("AC39: a shipped shipment that has not arrived shows Dibuat and Dikirim done, Tiba and Diterima QC pending, and offers Tandai Tiba", () => {
        shipmentsData = { items: [ResponsePurchaseTrackingShipmentSchema.parse(OPEN)], total: 1, page: 1, take: 10 };
        view(ARRIVAL_PERMISSIONS);
        const card = screen.getByRole("article", { name: "Pengiriman SJ-OASE-0001" });
        expect(stepState(card, "Dibuat")).toBe("done");
        expect(stepState(card, "Dikirim")).toBe("done");
        expect(stepState(card, "Tiba")).toBe("pending");
        expect(stepState(card, "Diterima QC")).toBe("pending");
        expect(within(card).getByRole("button", { name: "Tandai tiba pengiriman SJ-OASE-0001" })).toBeTruthy();
    });

    test("AC39: an arrived shipment shows its QC code, marks Tiba done, and offers no Tandai Tiba", () => {
        shipmentsData = { items: [ResponsePurchaseTrackingShipmentSchema.parse(ARRIVED)], total: 1, page: 1, take: 10 };
        view(ARRIVAL_PERMISSIONS);
        const card = screen.getByRole("article", { name: "Pengiriman SJ-OASE-0002" });
        expect(stepState(card, "Tiba")).toBe("done");
        expect(within(card).getByRole("link", { name: "Buka dokumen QC QCI-0003" })).toBeTruthy();
        expect(within(card).queryByRole("button", { name: /Tandai tiba/ })).toBeNull();
    });

    test("AC39: Diterima QC is done once the QC incoming leaves AWAITING_RECEIPT", () => {
        const received = shipment({ ...ARRIVED, slug: "ship-qc", reference: "SJ-OASE-0003", qc_incoming: { slug: "qci-4", code: "QCI-0004", status: "QUANTITY_CHECK" } });
        shipmentsData = { items: [ResponsePurchaseTrackingShipmentSchema.parse(received)], total: 1, page: 1, take: 10 };
        view(ARRIVAL_PERMISSIONS);
        const card = screen.getByRole("article", { name: "Pengiriman SJ-OASE-0003" });
        expect(stepState(card, "Diterima QC")).toBe("done");
    });
});

describe("TrackingShipmentsSection BR13", () => {
    test("BR13: a not-shipped, not-arrived shipment still offers Tandai Tiba", () => {
        const notShipped = shipment({ slug: "ship-new", reference: "SJ-OASE-0003", is_shipped: false, shipped_on: null });
        shipmentsData = { items: [ResponsePurchaseTrackingShipmentSchema.parse(notShipped)], total: 1, page: 1, take: 10 };
        view(ARRIVAL_PERMISSIONS);
        const card = screen.getByRole("article", { name: "Pengiriman SJ-OASE-0003" });
        expect(stepState(card, "Dikirim")).toBe("pending");
        expect(within(card).getByRole("button", { name: "Tandai tiba pengiriman SJ-OASE-0003" })).toBeTruthy();
    });
});
