// @vitest-environment jsdom
// PU3 T57 (BR21, BR29, AC28, AC41): the banner under the PO header shows the waiting revision, the compare link, and "Tarik Revisi" only for a holder of the request key.
import { afterEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { PurchaseOrderPendingRevisionDTO } from "@erp/shared/purchase/po/revision/revision.schema";
import { formatWib } from "@/lib/utils";
import { RevisionBanner } from "@/features/purchase/po/revision/components/revision-banner";

const pending = (over: Partial<PurchaseOrderPendingRevisionDTO> = {}): PurchaseOrderPendingRevisionDTO => ({
    slug: "rev-1",
    type: "AMEND",
    reason: "Salah input harga",
    requested_by: "budi@example.test",
    requested_by_name: "Budi",
    requested_at: new Date("2026-12-30T02:10:00.000Z"),
    viewer_can_decide: false,
    viewer_can_withdraw: false,
    ...over,
});

afterEach(() => vi.clearAllMocks());

describe("RevisionBanner", () => {
    test("AC28: shows the waiting text, the type, the reason, the requester, the time, and the compare link", () => {
        const onViewCompare = vi.fn();
        render(<RevisionBanner pending={pending()} onViewCompare={onViewCompare} onWithdraw={vi.fn()} />);

        expect(screen.getByRole("alert").textContent).toContain("Revisi menunggu persetujuan");
        const text = screen.getByRole("alert").textContent ?? "";
        expect(text).toContain("Revisi");
        expect(text).toContain("Salah input harga");
        expect(text).toContain("Budi");
        expect(text).toContain(formatWib(new Date("2026-12-30T02:10:00.000Z")));
        fireEvent.click(screen.getByRole("button", { name: "Lihat Perbandingan" }));
        expect(onViewCompare).toHaveBeenCalledTimes(1);
    });

    test("U6: the type text follows the revision type", () => {
        const { rerender } = render(<RevisionBanner pending={pending({ type: "SPLIT" })} onViewCompare={vi.fn()} onWithdraw={vi.fn()} />);
        expect(screen.getByRole("alert").textContent).toContain("Split A/B");
        rerender(<RevisionBanner pending={pending({ type: "CANCEL_REMAINDER" })} onViewCompare={vi.fn()} onWithdraw={vi.fn()} />);
        expect(screen.getByRole("alert").textContent).toContain("Cancel Sisa");
    });

    test("BR29: Tarik Revisi shows only with viewer_can_withdraw", () => {
        const onWithdraw = vi.fn();
        const { rerender } = render(<RevisionBanner pending={pending()} onViewCompare={vi.fn()} onWithdraw={onWithdraw} />);
        expect(screen.queryByRole("button", { name: "Tarik Revisi" })).toBeNull();

        rerender(<RevisionBanner pending={pending({ viewer_can_withdraw: true })} onViewCompare={vi.fn()} onWithdraw={onWithdraw} />);
        fireEvent.click(screen.getByRole("button", { name: "Tarik Revisi" }));
        expect(onWithdraw).toHaveBeenCalledTimes(1);
    });

    test("a missing requester name falls back to the account", () => {
        render(<RevisionBanner pending={pending({ requested_by_name: null })} onViewCompare={vi.fn()} onWithdraw={vi.fn()} />);
        expect(screen.getByRole("alert").textContent).toContain("budi@example.test");
    });
});
