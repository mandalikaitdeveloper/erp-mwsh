/** @vitest-environment jsdom */
// PU2 T18 (ui.md U7, U9): the footer of a draft action page and its preview region.
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { PoActionBlockerDTO } from "@erp/shared/purchase/po/po-action.schema";
import { DraftActionFooter, DraftActionPreviewRegion } from "@/features/purchase/po/draft-action/components/draft-action-footer";

const refusing: PoActionBlockerDTO = { cause: "CURRENCY_MISMATCH", owners: ["PURCHASE_STAFF"], action: "CHANGE_SUPPLIER", item_slugs: [], details: null };
const warning: PoActionBlockerDTO = { cause: "SUPPLIER_PRICE_MISSING", owners: ["PURCHASE_STAFF"], action: "FILL_PRICE", item_slugs: ["a"], details: null };

const base = { blockers: [], warnings: [], primary: { label: "Gabungkan", pendingLabel: "Menggabungkan...", onClick: vi.fn() } };

describe("DraftActionFooter", () => {
    it("enables the primary action with no blocker", () => {
        render(<DraftActionFooter {...base} />);
        expect((screen.getByRole("button", { name: "Gabungkan" }) as HTMLButtonElement).disabled).toBe(false);
    });

    it("a refusing cause disables the primary action and shows the cause as the reason", () => {
        render(<DraftActionFooter {...base} blockers={[refusing]} />);
        expect((screen.getByRole("button", { name: "Gabungkan" }) as HTMLButtonElement).disabled).toBe(true);
        expect(screen.getAllByText("Draft PO tidak dapat digabung").length).toBeGreaterThan(0);
    });

    it("shows every blocker at once", () => {
        render(<DraftActionFooter {...base} blockers={[refusing, { ...refusing, cause: "PAID_TERM" }]} />);
        expect(screen.getAllByText("Draft PO tidak dapat digabung").length).toBeGreaterThan(0);
        expect(screen.getByText("Draft memiliki termin yang sudah dibayar")).toBeTruthy();
    });

    it("a warning shows its strip and does not disable the primary action", () => {
        render(<DraftActionFooter {...base} warnings={[warning]} />);
        expect(screen.getByText("Harga supplier belum tersedia")).toBeTruthy();
        expect((screen.getByRole("button", { name: "Gabungkan" }) as HTMLButtonElement).disabled).toBe(false);
        expect(screen.getByTestId("draft-action-warning-strip").className).toContain("text-warning");
    });

    it("a disabled reason from the page disables the primary action and shows beside it", () => {
        render(<DraftActionFooter {...base} disabledReason="Sisa belum 0" />);
        expect((screen.getByRole("button", { name: "Gabungkan" }) as HTMLButtonElement).disabled).toBe(true);
        expect(screen.getByText("Sisa belum 0")).toBeTruthy();
    });

    it("renders the reason field slot", () => {
        render(<DraftActionFooter {...base} reasonSlot={<label>Alasan<input /></label>} />);
        expect(screen.getByLabelText("Alasan")).toBeTruthy();
    });

    it("a pending action disables the button and shows the pending label", () => {
        render(<DraftActionFooter {...base} primary={{ ...base.primary, pending: true }} />);
        const button = screen.getByRole("button", { name: "Menggabungkan..." }) as HTMLButtonElement;
        expect(button.disabled).toBe(true);
    });

    it("a loading preview disables the primary action", () => {
        render(<DraftActionFooter {...base} previewLoading />);
        expect((screen.getByRole("button", { name: "Gabungkan" }) as HTMLButtonElement).disabled).toBe(true);
    });

    it("clicks call the action", () => {
        const onClick = vi.fn();
        render(<DraftActionFooter {...base} primary={{ ...base.primary, onClick }} />);
        fireEvent.click(screen.getByRole("button", { name: "Gabungkan" }));
        expect(onClick).toHaveBeenCalledTimes(1);
    });
});

describe("DraftActionPreviewRegion", () => {
    it("shows its own Skeleton while the preview reloads and hides the content", () => {
        const { container } = render(<DraftActionPreviewRegion isLoading label="Dampak"><p>isi</p></DraftActionPreviewRegion>);
        expect(container.querySelector("[data-slot='skeleton']")).not.toBeNull();
        expect(screen.queryByText("isi")).toBeNull();
    });

    it("shows the content when loaded", () => {
        const { container } = render(<DraftActionPreviewRegion isLoading={false} label="Dampak"><p>isi</p></DraftActionPreviewRegion>);
        expect(container.querySelector("[data-slot='skeleton']")).toBeNull();
        expect(screen.getByText("isi")).toBeTruthy();
    });
});
