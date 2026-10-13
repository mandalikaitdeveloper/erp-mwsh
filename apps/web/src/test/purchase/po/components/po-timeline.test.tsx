// @vitest-environment jsdom
import { describe, expect, test } from "vitest";
import { screen, render } from "@testing-library/react";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { PurchaseOrderTimeline } from "@/features/purchase/po/components/po-timeline";

describe("PurchaseOrderTimeline", () => {
    test("renders ETA before and after for an amend event", () => {
        const timeline: ResponsePurchaseOrderDTO["timeline"] = [{
            type: "AMENDED",
            reason: "Perubahan jadwal",
            actor: "buyer@test.local",
            created_at: new Date("2026-09-28T00:00:00.000Z"),
            before: { version: 3, expected_delivery_date: new Date("2026-10-12T00:00:00.000Z") },
            after: { version: 4, expected_delivery_date: null },
        }];

        render(<PurchaseOrderTimeline timeline={timeline} />);

        expect(screen.getByText("PO Diubah")).toBeDefined();
        expect(screen.getByText(/ETA:.*12.*2026.*Belum ditentukan/i)).toBeDefined();
        expect(screen.getByText(/v3 → v4/i)).toBeDefined();
        expect(screen.getByText(/Perubahan jadwal/i)).toBeDefined();
    });
});

describe("PurchaseOrderTimeline AMENDED details", () => {
    test("renders price, currency and total changes of an AMENDED entry", () => {
        render(<PurchaseOrderTimeline timeline={[{
            type: "AMENDED", reason: "Revisi", actor: "a@x.id", created_at: new Date("2026-10-13"),
            before: { version: 2, expected_delivery_date: null, currency: "IDR", exchange_rate: 1, items: [{ item_slug: "poi-1", rm_name: "Ethanol", unit_price: 1000 }], total_amount: 22000 },
            after: { version: 3, expected_delivery_date: null, currency: "USD", exchange_rate: 16000, items: [{ item_slug: "poi-1", rm_name: "Ethanol", unit_price: 0.07 }], total_amount: 1.35 },
        }]} />);
        expect(screen.getByText(/Mata uang: IDR → USD/)).toBeDefined();
        expect(screen.getByText(/Ethanol:/)).toBeDefined();
        expect(screen.getByText(/Total:/)).toBeDefined();
        expect(screen.queryByText(/ETA:/)).toBeNull();
    });
});
