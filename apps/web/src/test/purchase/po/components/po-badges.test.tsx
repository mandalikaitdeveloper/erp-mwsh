// @vitest-environment jsdom
import { describe, expect, test } from "vitest";
import { render, screen } from "@testing-library/react";
import { PurchaseOrderSource } from "@erp/shared/enums";
import { PURCHASE_ORDER_PRIORITY_SUMMARY } from "@erp/shared/purchase/po/po.schema";
import { PoSourceBadge } from "@/features/purchase/po/components/po-source-badge";
import { PoPriorityBadge } from "@/features/purchase/po/components/po-priority-badge";
import { PoBlockerStrip } from "@/features/purchase/po/components/po-blocker-strip";

describe("PoSourceBadge (BR3)", () => {
    test.each([
        ["MANUAL", "Manual"],
        ["FORECAST_WORK_ORDER", "Work Order"],
        ["MIXED", "Work Order"],
    ] as const)("source %s renders %s", (source, text) => {
        render(<PoSourceBadge source={source} />);
        expect(screen.getByText(text)).toBeTruthy();
    });

    test("covers every source value", () => {
        for (const source of PurchaseOrderSource) {
            const { unmount } = render(<PoSourceBadge source={source} />);
            expect(screen.getByText(/^(Manual|Work Order)$/)).toBeTruthy();
            unmount();
        }
    });
});

describe("PoPriorityBadge (BR4)", () => {
    test.each([
        ["PRIORITY", "Priority"],
        ["NON_PRIORITY", "Non-Priority"],
        ["MIXED", "Mixed Priority"],
    ] as const)("summary %s renders %s", (summary, text) => {
        render(<PoPriorityBadge summary={summary} />);
        expect(screen.getByText(text)).toBeTruthy();
    });

    test.each([null, undefined])("renders nothing for %s (a PO with 0 lines)", (summary) => {
        const { container } = render(<PoPriorityBadge summary={summary} />);
        expect(container.textContent).toBe("");
    });

    test("covers every summary value", () => {
        for (const summary of PURCHASE_ORDER_PRIORITY_SUMMARY) {
            const { container, unmount } = render(<PoPriorityBadge summary={summary} />);
            expect(container.textContent?.length).toBeGreaterThan(0);
            unmount();
        }
    });
});

describe("PoBlockerStrip (BR10, BR11)", () => {
    test("renders nothing when no cause blocks", () => {
        const { container } = render(<PoBlockerStrip blockers={[]} />);
        expect(container.textContent).toBe("");
    });

    test("renders nothing while the blockers are not loaded", () => {
        const { container } = render(<PoBlockerStrip blockers={undefined} />);
        expect(container.textContent).toBe("");
    });

    test("shows every cause with its owner and action", () => {
        render(
            <PoBlockerStrip
                blockers={[
                    { cause: "ETA_MISSING", owners: ["PURCHASE_STAFF"], action: "FILL_ETA", item_slugs: [] },
                    { cause: "ITEM_INACTIVE", owners: ["PURCHASE_STAFF"], action: "REPLACE_ITEM", item_slugs: ["a", "b"] },
                ]}
            />,
        );
        const text = screen.getByRole("alert").textContent ?? "";
        expect(text).toContain("ETA belum diisi");
        expect(text).toContain("Aksi: Isi ETA");
        expect(text).toContain("Item baris tidak aktif");
        expect(text).toContain("2 baris");
        expect(text).toContain("Pemilik: Staff Purchase");
    });

    test("PENDING_APPROVAL: the BR11 blocker", () => {
        render(<PoBlockerStrip blockers={[{ cause: "IN_APPROVAL", owners: ["PO_APPROVER"], action: "VIEW_APPROVAL", item_slugs: [] }]} />);
        const text = screen.getByRole("alert").textContent ?? "";
        expect(text).toContain("PO sedang dalam proses Approval");
        expect(text).toContain("Pemilik: Approver PO");
        expect(text).toContain("Aksi: Lihat persetujuan");
    });
});
