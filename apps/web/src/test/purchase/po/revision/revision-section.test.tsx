// @vitest-environment jsdom
// PU3 T57 (BR19, AC7, AC27, AC28, AC41): the detail section "Revisi PO" lists the revisions of the PO, newest first.
import { afterEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import type { ResponsePurchaseOrderRevisionDTO } from "@erp/shared/purchase/po/revision/revision.schema";
import { formatWib } from "@/lib/utils";
import { RevisionSection } from "@/features/purchase/po/revision/components/revision-section";

const row = (over: Partial<ResponsePurchaseOrderRevisionDTO> = {}): ResponsePurchaseOrderRevisionDTO => ({
    slug: "rev-1",
    type: "AMEND",
    status: "APPLIED",
    revision_no: 1,
    reason: "Supplier mundur",
    requested_by: "ani@example.test",
    requested_by_name: "Ani",
    requested_at: new Date("2026-12-29T01:00:00.000Z"),
    decided_by: "budi@example.test",
    decided_by_name: "Budi",
    decided_at: new Date("2026-12-29T03:00:00.000Z"),
    close_reason: null,
    child_po: null,
    ...over,
});

const renderSection = (props: Partial<React.ComponentProps<typeof RevisionSection>> = {}) =>
    render(<RevisionSection rows={[row()]} isLoading={false} isError={false} onRetry={vi.fn()} onView={vi.fn()} {...props} />);

afterEach(() => vi.clearAllMocks());

describe("RevisionSection", () => {
    test("AC27: an applied row shows Rev 1, the type, Berlaku, the reason, both actors, and the times", () => {
        renderSection();
        const line = screen.getAllByRole("row")[1]!;
        const text = line.textContent ?? "";
        expect(text).toContain("Rev 1");
        expect(text).toContain("Revisi");
        expect(text).toContain("Berlaku");
        expect(text).toContain("Supplier mundur");
        expect(text).toContain("Ani");
        expect(text).toContain("Budi");
        expect(text).toContain(formatWib(new Date("2026-12-29T01:00:00.000Z")));
        expect(text).toContain(formatWib(new Date("2026-12-29T03:00:00.000Z")));
    });

    test("AC28, AC41: a pending, returned, and withdrawn row shows – instead of a number, its status text, and close_reason", () => {
        renderSection({
            rows: [
                row({ slug: "rev-3", status: "PENDING", revision_no: null, decided_by: null, decided_by_name: null, decided_at: null }),
                row({ slug: "rev-2", status: "RETURNED", revision_no: null, type: "SPLIT", close_reason: "Harga belum disepakati" }),
                row({ slug: "rev-1", status: "WITHDRAWN", revision_no: null, type: "CANCEL_REMAINDER", close_reason: "Salah input" }),
            ],
        });
        const [pendingRow, returnedRow, withdrawnRow] = screen.getAllByRole("row").slice(1);
        expect(pendingRow!.textContent).toContain("–");
        expect(pendingRow!.textContent).toContain("Menunggu Persetujuan");
        expect(pendingRow!.textContent).not.toContain("Rev ");
        expect(returnedRow!.textContent).toContain("Dikembalikan");
        expect(returnedRow!.textContent).toContain("Split A/B");
        expect(returnedRow!.textContent).toContain("Harga belum disepakati");
        expect(withdrawnRow!.textContent).toContain("Ditarik");
        expect(withdrawnRow!.textContent).toContain("Cancel Sisa");
        expect(withdrawnRow!.textContent).toContain("Salah input");
    });

    test("AC7: Lihat opens the compare panel of that row", () => {
        const onView = vi.fn();
        renderSection({ rows: [row({ slug: "rev-9" })], onView });
        fireEvent.click(within(screen.getAllByRole("row")[1]!).getByRole("button", { name: "Lihat" }));
        expect(onView).toHaveBeenCalledWith("rev-9");
    });

    test("ui.md → States: the section hides without a revision", () => {
        const { container } = renderSection({ rows: [] });
        expect(container.firstChild).toBeNull();
    });

    test("ui.md → States: loading shows skeleton rows and no table", () => {
        renderSection({ rows: undefined, isLoading: true });
        expect(screen.getByRole("heading", { name: "Revisi PO" })).toBeTruthy();
        expect(screen.getByTestId("revision-section-loading")).toBeTruthy();
        expect(screen.queryByRole("table")).toBeNull();
    });

    test("ui.md → States: an error shows the Alert with Coba Lagi", () => {
        const onRetry = vi.fn();
        renderSection({ rows: undefined, isError: true, onRetry });
        expect(screen.getByRole("alert").textContent).toContain("Revisi PO gagal dimuat");
        fireEvent.click(screen.getByRole("button", { name: "Coba Lagi" }));
        expect(onRetry).toHaveBeenCalledTimes(1);
    });
});
