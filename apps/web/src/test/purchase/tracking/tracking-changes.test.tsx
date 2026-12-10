// @vitest-environment jsdom
import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { ResponsePurchaseTrackingChangeSchema } from "@erp/shared/purchase/tracking/tracking.schema";
import { change } from "./fixtures";

let changesData: unknown;

vi.mock("@/features/purchase/tracking/use.tracking", () => ({
    useTrackingChanges: () => ({ data: changesData, isPending: false, isError: false, isFetching: false, refetch: vi.fn() }),
}));

import { TrackingChangesSection } from "@/features/purchase/tracking/components/tracking-changes-section";

const LABELS = { items: { "item-a": { label: "Bahan A (RM-A)", unit: "KG" } }, shipments: { "ship-a": "BL-001" } };

// The server sends the journal newest first (tracking.service.ts, created_at desc).
const SHIPMENT_UPDATE = change({
    id: "1f2e3d4c-0000-4000-8000-000000000001",
    target: "SHIPMENT",
    target_id: "ship-a",
    operation: "UPDATE",
    before: { shipment_slug: "ship-a", arrived_on: "2026-11-10T00:00:00.000Z" },
    after: { shipment_slug: "ship-a", arrived_on: "2026-11-12T00:00:00.000Z" },
    reason: "Salah input tanggal",
    created_at: "2026-11-20T03:00:00.000Z",
});
const ITEM_SET = change({
    id: "1f2e3d4c-0000-4000-8000-000000000002",
    created_at: "2026-11-18T03:00:00.000Z",
});

const rows = () => screen.getAllByRole("listitem").map((item) => item.textContent ?? "");

beforeEach(() => {
    changesData = { items: [SHIPMENT_UPDATE, ITEM_SET].map((item) => ResponsePurchaseTrackingChangeSchema.parse(item)), total: 2, page: 1, take: 10 };
});

describe("TrackingChangesSection timeline (AC39)", () => {
    test("AC39: the timeline shows the newest change first, each as a sentence with its user and its values", () => {
        render(<TrackingChangesSection poSlug="po-a" labels={LABELS} />);

        expect(rows()).toHaveLength(2);
        expect(rows()[0]).toContain("Pengiriman diubah");
        expect(rows()[0]).toContain("Pengiriman: BL-001");
        expect(rows()[0]).toContain("Tanggal tiba: 10 Nov 2026 → 12 Nov 2026");
        expect(rows()[0]).toContain("buyer@test.local");
        expect(rows()[1]).toContain("Progres produksi diatur");
    });

    test("AC39: the filter Pengiriman narrows the timeline to shipment changes, and Semua shows all again", () => {
        render(<TrackingChangesSection poSlug="po-a" labels={LABELS} />);

        fireEvent.click(screen.getByRole("button", { name: "Pengiriman" }));
        expect(screen.getByRole("button", { name: "Pengiriman" }).getAttribute("aria-pressed")).toBe("true");
        expect(rows()).toHaveLength(1);
        expect(rows()[0]).toContain("Pengiriman diubah");

        fireEvent.click(screen.getByRole("button", { name: "Semua" }));
        expect(rows()).toHaveLength(2);
    });

    test("AC39: the filter Item narrows the timeline to item changes", () => {
        render(<TrackingChangesSection poSlug="po-a" labels={LABELS} />);

        fireEvent.click(screen.getByRole("button", { name: "Item" }));
        expect(rows()).toHaveLength(1);
        expect(rows()[0]).toContain("Progres produksi diatur");
    });
});
