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
