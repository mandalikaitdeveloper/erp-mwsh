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
vi.mock("@/features/purchase/tracking/components/tracking-arrival-dialog", () => ({
    TrackingArrivalDialog: ({ shipment: entry }: { shipment: { slug: string } }) => <div role="dialog" aria-label="Tandai Tiba">{entry.slug}</div>,
}));

import { TrackingShipmentsSection } from "@/features/purchase/tracking/components/tracking-shipments-section";

const LIST_SEARCH = { tab: "active", page: 1, take: 25 } as const;
const OPEN = shipment({ slug: "ship-open", reference: "SJ-OASE-0001" });
const ARRIVED = shipment({
    slug: "ship-done",
    reference: "SJ-OASE-0002",
    arrived_on: "2026-11-21T00:00:00.000Z",
    qc_incoming: { slug: "qci-3", code: "QCI-0003", status: "AWAITING_RECEIPT" },
});
const ARRIVAL_PERMISSIONS = [...WRITER_PERMISSIONS, PERMISSIONS.qc.incomingCreate, PERMISSIONS.purchase.importReceive, PERMISSIONS.qc.incomingRead];

const view = (permissions: string[], category: "IMPORT" | "LOCAL" = "IMPORT", canWrite = true) =>
    render(<TrackingShipmentsSection poSlug="po-a" listSearch={LIST_SEARCH} canWrite={canWrite} category={category} dataAvailable />, { store: signInWith(permissions) });

beforeEach(() => {
    shipmentsData = { items: [OPEN, ARRIVED].map((item) => ResponsePurchaseTrackingShipmentSchema.parse(item)), total: 2, page: 1, take: 10 };
});

describe("TrackingShipmentsSection arrival (AC1, AC2, AC14)", () => {
    test("offers Tandai Tiba only on a shipment that has not arrived, and opens its dialog", () => {
        view(ARRIVAL_PERMISSIONS);
        expect(screen.getAllByRole("button", { name: /Tandai tiba pengiriman/ })).toHaveLength(1);
        fireEvent.click(screen.getByRole("button", { name: "Tandai tiba pengiriman SJ-OASE-0001" }));
        expect(within(screen.getByRole("dialog", { name: "Tandai Tiba" })).getByText("ship-open")).toBeTruthy();
    });

    test("hides the shipment edit after arrival and links the QC incoming", () => {
        view(ARRIVAL_PERMISSIONS);
        expect(screen.getByRole("link", { name: "Ubah pengiriman SJ-OASE-0001" })).toBeTruthy();
        expect(screen.queryByRole("link", { name: "Ubah pengiriman SJ-OASE-0002" })).toBeNull();
        expect(screen.getByRole("link", { name: "Lihat pengiriman SJ-OASE-0002" })).toBeTruthy();
        const incoming = screen.getByRole("link", { name: "Buka dokumen QC QCI-0003" });
        expect(incoming.getAttribute("data-to")).toBe("/qc/incoming/$slug");
        expect(incoming.getAttribute("data-params")).toBe(JSON.stringify({ slug: "qci-3" }));
        expect(screen.getByText("Tiba · QCI-0003")).toBeTruthy();
    });

    test.each([
        ["without the QC create key", [...WRITER_PERMISSIONS, PERMISSIONS.purchase.importReceive]],
        ["without the category receive key", [...WRITER_PERMISSIONS, PERMISSIONS.qc.incomingCreate]],
        ["without the tracking write key", [PERMISSIONS.purchase.trackingRead, PERMISSIONS.purchase.importRead, PERMISSIONS.qc.incomingCreate, PERMISSIONS.purchase.importReceive]],
    ])("hides Tandai Tiba %s", (_name, permissions) => {
        view(permissions, "IMPORT", permissions.includes(PERMISSIONS.purchase.trackingWrite));
        expect(screen.queryByRole("button", { name: /Tandai tiba pengiriman/ })).toBeNull();
    });

    // CF1-F1: the dialog picks its QC warehouse from the warehouse master or the recent Incoming documents.
    const ARRIVAL_WRITE_KEYS = [...WRITER_PERMISSIONS, PERMISSIONS.qc.incomingCreate, PERMISSIONS.purchase.importReceive];

    test("CF1-F1: hides Tandai Tiba for a viewer with the write keys and neither options read key", () => {
        view(ARRIVAL_WRITE_KEYS);
        expect(screen.queryByRole("button", { name: /Tandai tiba pengiriman/ })).toBeNull();
    });

    test.each([
        ["warehouse:read", PERMISSIONS.warehouse.read],
        ["qc:incoming:read", PERMISSIONS.qc.incomingRead],
    ])("CF1-F1: shows Tandai Tiba with the write keys and %s", (_name, readKey) => {
        view([...ARRIVAL_WRITE_KEYS, readKey]);
        expect(screen.getAllByRole("button", { name: /Tandai tiba pengiriman/ })).toHaveLength(1);
    });

    test("needs the receive key of the PO category", () => {
        view(ARRIVAL_PERMISSIONS, "LOCAL");
        expect(screen.queryByRole("button", { name: /Tandai tiba pengiriman/ })).toBeNull();
    });
});
