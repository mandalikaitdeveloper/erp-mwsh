// @vitest-environment jsdom
import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { ResponsePurchaseTrackingChangeSchema } from "@erp/shared/purchase/tracking/tracking.schema";
import { ApiClientError } from "@/lib/api";
import { change } from "./fixtures";

let changesData: unknown;
let error: ApiClientError | undefined;

vi.mock("@/features/purchase/tracking/use.tracking", () => ({
    useTrackingChanges: () => ({ data: changesData, isPending: false, isError: !!error, error, isFetching: false, refetch: vi.fn() }),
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
    error = undefined;
    changesData = { items: [SHIPMENT_UPDATE, ITEM_SET].map((item) => ResponsePurchaseTrackingChangeSchema.parse(item)), total: 2, page: 1, take: 10 };
});

describe("TrackingChangesSection timeline (AC39)", () => {
    test("AC39: the timeline shows the newest change first, with its user and both values", () => {
        render(<TrackingChangesSection poSlug="po-a" labels={LABELS} />);

        expect(rows()).toHaveLength(2);
        expect(rows()[0]).toContain("Pengiriman diubah");
        expect(rows()[0]).toContain("Pengiriman: BL-001");
        fireEvent.click(screen.getByRole("button", { name: /Pengiriman diubah/ }));
        const values = within(screen.getByRole("table", { name: "Perbandingan perubahan" }));
        expect(values.getByText("Tanggal tiba")).toBeTruthy();
        expect(values.getByText("10 Nov 2026")).toBeTruthy();
        expect(values.getByText("12 Nov 2026")).toBeTruthy();
        expect(rows()[0]).toContain("buyer@test.local");
        expect(rows()[1]).toContain("Progres produksi diatur");
    });

    test("AC39: the filter Pengiriman narrows the timeline to shipment changes, and Semua shows all again", async () => {
        render(<TrackingChangesSection poSlug="po-a" labels={LABELS} />);

        fireEvent.keyDown(screen.getByRole("button", { name: /Filter jenis/ }), { key: "Enter" });
        fireEvent.click(await screen.findByRole("menuitemradio", { name: /^Pengiriman/ }));
        expect(screen.getByRole("button", { name: "Filter jenis, Pengiriman" })).toBeTruthy();
        expect(rows()).toHaveLength(1);
        expect(rows()[0]).toContain("Pengiriman diubah");

        fireEvent.keyDown(screen.getByRole("button", { name: /Filter jenis/ }), { key: "Enter" });
        fireEvent.click(await screen.findByRole("menuitemradio", { name: /^Semua/ }));
        expect(rows()).toHaveLength(2);
    });

    test("AC39: the filter Item narrows the timeline to item changes", async () => {
        render(<TrackingChangesSection poSlug="po-a" labels={LABELS} />);

        fireEvent.keyDown(screen.getByRole("button", { name: /Filter jenis/ }), { key: "Enter" });
        fireEvent.click(await screen.findByRole("menuitemradio", { name: /^Item/ }));
        expect(rows()).toHaveLength(1);
        expect(rows()[0]).toContain("Progres produksi diatur");
    });
});

describe("PO Tracking change preview", () => {
    const tracking = () => <TrackingChangesSection poSlug="po-a" labels={LABELS} />;
    const batch = change({
        id: "1f2e3d4c-0000-4000-8000-000000000003", target: "PRODUCTION_BATCH",
        after: { batch_no: 2, po_item_slug: "item-a", quantity: 20 },
    });
    const eta = change({
        id: "1f2e3d4c-0000-4000-8000-000000000004", target: "PO_ETA",
        after: { eta_date: "2027-01-12" },
    });

    test("one page has no pager and the selected entry exposes both values and its reason", () => {
        render(tracking());
        expect(screen.queryByText("Halaman 1 dari 1")).toBeNull();
        expect(screen.getByRole("heading", { name: /Riwayat Perubahan 2 aktivitas/ })).toBeTruthy();
        expect(screen.queryByText("Salah input tanggal")).toBeNull();
        const toggle = screen.getByRole("button", { name: /Pengiriman diubah/ });
        fireEvent.click(toggle);
        expect(toggle.getAttribute("aria-expanded")).toBe("true");
        expect(screen.getByText("Salah input tanggal")).toBeTruthy();
        const comparison = within(screen.getByRole("table", { name: "Perbandingan perubahan" }));
        expect(comparison.getByText("10 Nov 2026")).toBeTruthy();
        expect(comparison.getByText("12 Nov 2026")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: /Progres produksi diatur/ }));
        expect(toggle.getAttribute("aria-expanded")).toBe("false");
    });

    test("limits the preview, includes batches under Item and filters only the active page", async () => {
        changesData = { items: [SHIPMENT_UPDATE, ITEM_SET, batch, eta].map(row => ResponsePurchaseTrackingChangeSchema.parse(row)), total: 24, page: 1, take: 10 };
        render(tracking());
        expect(rows()).toHaveLength(3);
        expect(screen.getByText("Halaman 1 dari 3")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: /Tampilkan 1 lainnya/ }));
        expect(rows()).toHaveLength(4);
        expect(screen.getAllByRole("listitem")[3]?.contains(document.activeElement)).toBe(true);
        expect(rows()[3]).toContain("ETA PO diatur");
        fireEvent.keyDown(screen.getByRole("button", { name: /Filter jenis/ }), { key: "Enter" });
        fireEvent.click(await screen.findByRole("menuitemradio", { name: /^Item/ }));
        expect(rows()).toHaveLength(2);
        expect(rows()[1]).toContain("Batch 2");
        expect(screen.getByText(/di halaman ini/)).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Perubahan berikutnya" }));
        expect(screen.getByText("Halaman 2 dari 3")).toBeTruthy();
    });

    test("shows remark versions in details without counting them as a second field", () => {
        changesData = { items: [ResponsePurchaseTrackingChangeSchema.parse(change({
            target: "REMARK", before: { remark: "Lama", version: 1 }, after: { remark: "Baru", version: 2 },
        }))], total: 1, page: 1, take: 10 };
        render(tracking());
        expect(screen.getByText("Baru")).toBeTruthy();
        expect(screen.queryByText("2 perubahan")).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: /Keterangan diubah/ }));
        expect(screen.getByText("Versi data 1 → 2")).toBeTruthy();
        expect(screen.getByText("Lama")).toBeTruthy();
    });

    test("keeps the list during a retry and hides cached counts and details after access loss", () => {
        error = new ApiClientError(503, "unavailable", null);
        const view = render(tracking());
        expect(rows()).toHaveLength(2);
        expect(screen.getByRole("button", { name: "Coba lagi" })).toBeTruthy();
        error = new ApiClientError(403, "forbidden", null);
        view.rerender(tracking());
        expect(screen.getByRole("alert").textContent).toContain("akses dicabut");
        expect(screen.queryByRole("list")).toBeNull();
        expect(screen.queryByRole("button", { name: /Filter jenis/ })).toBeNull();
        expect(screen.queryByRole("heading", { name: /2 aktivitas/ })).toBeNull();
    });

    test("keeps the actor and delegated identity visible and resets the page for a different PO", () => {
        changesData = { items: [ResponsePurchaseTrackingChangeSchema.parse({ ...ITEM_SET, act_as_target_email: "second@test.local" })], total: 12, page: 1, take: 10 };
        const view = render(tracking());
        expect(rows()[0]).toContain("buyer@test.local");
        expect(rows()[0]).toContain("second@test.local");
        fireEvent.click(screen.getByRole("button", { name: "Perubahan berikutnya" }));
        view.rerender(<TrackingChangesSection poSlug="po-b" labels={LABELS} />);
        expect(screen.getByText("Halaman 1 dari 2")).toBeTruthy();
    });
});
