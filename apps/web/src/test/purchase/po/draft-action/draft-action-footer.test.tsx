/** @vitest-environment jsdom */
// PU2 T18 (ui.md U7, U9): the footer of a draft action page and its preview region.
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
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

const rowOf = (cause: PoActionBlockerDTO["cause"], details: PoActionBlockerDTO["details"], item_slugs: string[] = []): PoActionBlockerDTO =>
    ({ cause, owners: ["PURCHASE_STAFF"], action: "CHANGE_SUPPLIER", item_slugs, details });

describe("DraftActionFooter blocker details (ARC keys)", () => {
    it("ONE_ACTIVE_PO_PER_MONTH shows the S4-1 message", () => {
        render(<DraftActionFooter {...base} blockers={[rowOf("ONE_ACTIVE_PO_PER_MONTH", { item_name: "Botol 30 ml", message: "Item sudah ada di PO aktif bulan ini" })]} />);
        expect(screen.getByText("Item sudah ada di PO aktif bulan ini")).toBeTruthy();
    });

    it("UNALLOCATED_QUANTITY shows the rest, the unit, and the item name", () => {
        render(<DraftActionFooter {...base} blockers={[rowOf("UNALLOCATED_QUANTITY", { item_name: "Botol 30 ml", quantity: 1000, unit: "pcs" })]} />);
        expect(screen.getByText("Unallocated Quantity: sisa 1.000 pcs (Botol 30 ml)")).toBeTruthy();
    });

    it("SAME_ITEM_OTHER_MONTH_WO shows the item and its periods", () => {
        render(<DraftActionFooter {...base} blockers={[rowOf("SAME_ITEM_OTHER_MONTH_WO", { item_name: "Botol 30 ml", periods: [{ year: 2026, month: 12 }, { year: 2027, month: 1 }] })]} />);
        expect(screen.getByText(/RM sama dari WO bulan berbeda: Botol 30 ml \(.*2026.*2027.*\)/)).toBeTruthy();
    });

    it("CURRENCY_MISMATCH shows the draft label and its currency", () => {
        render(<DraftActionFooter {...base} blockers={[rowOf("CURRENCY_MISMATCH", { draft_slug: "d5", draft_label: "DPO-005", currency: "USD" })]} />);
        expect(screen.getByText("DPO-005 menggunakan currency USD")).toBeTruthy();
    });

    // draft-move-panel AC12, BR9: the quantity per item in its unit, against the MOQ. It warns only.
    it("BELOW_MIN_ORDER_QUANTITY shows the item, the quantity, the MOQ, and the unit, and keeps the primary action", () => {
        const row: PoActionBlockerDTO = { cause: "BELOW_MIN_ORDER_QUANTITY", owners: ["PURCHASE_STAFF"], action: "CHECK_MIN_ORDER_QUANTITY", item_slugs: ["a", "b"], details: { item_name: "Botol 30 ml", quantity: 3000, min_quantity: 5000.5, unit: "Pcs" } };
        render(<DraftActionFooter {...base} warnings={[row]} />);
        expect(screen.getByText("Qty di bawah MOQ supplier: Botol 30 ml")).toBeTruthy();
        expect(screen.getByText("Qty 3.000 Pcs, MOQ 5.000,5 Pcs")).toBeTruthy();
        expect(screen.queryByText("2 baris")).toBeNull();
        expect((screen.getByRole("button", { name: "Gabungkan" }) as HTMLButtonElement).disabled).toBe(false);
    });

    it("NOTHING_LEFT_IN_ORIGIN names the draft, not a count of lines, and disables the primary action", () => {
        const row: PoActionBlockerDTO = { cause: "NOTHING_LEFT_IN_ORIGIN", owners: ["PURCHASE_STAFF"], action: "KEEP_QUANTITY_IN_ORIGIN", item_slugs: [], details: null };
        render(<DraftActionFooter {...base} blockers={[row]} />);
        expect(screen.getAllByText("Tidak ada qty yang tersisa di draft asal").length).toBeGreaterThan(0);
        expect(screen.getByText(/Kurangi qty pindah, atau gunakan Gabung Draft/)).toBeTruthy();
        expect((screen.getByRole("button", { name: "Gabungkan" }) as HTMLButtonElement).disabled).toBe(true);
    });

    it("a warning strip shows the item name too", () => {
        render(<DraftActionFooter {...base} warnings={[rowOf("SUPPLIER_PRICE_MISSING", { item_name: "Botol 30 ml" }, ["a"])]} />);
        expect(screen.getByText("Harga supplier belum tersedia: Botol 30 ml")).toBeTruthy();
    });
});

describe("DraftActionFooter Batal (ui.md Batal, DS-M03)", () => {
    const cancelOf = (overrides: Partial<NonNullable<Parameters<typeof DraftActionFooter>[0]["cancel"]>> = {}) =>
        ({ dirty: false, uncertain: false, onLeave: vi.fn(), onDiscardKey: vi.fn(() => true), ...overrides });

    it("shows no Batal without the cancel prop", () => {
        render(<DraftActionFooter {...base} />);
        expect(screen.queryByRole("button", { name: "Batal" })).toBeNull();
    });

    it("Batal is a ghost button and the primary action stays the only primary one (DS-B01)", () => {
        render(<DraftActionFooter {...base} cancel={cancelOf()} />);
        expect(screen.getByRole("button", { name: "Batal" }).className).toContain("hover:bg-accent");
        expect(screen.getByRole("button", { name: "Batal" }).className).not.toContain("bg-primary");
    });

    it("unchanged: Batal leaves at once without a dialog", () => {
        const cancel = cancelOf();
        render(<DraftActionFooter {...base} cancel={cancel} />);
        fireEvent.click(screen.getByRole("button", { name: "Batal" }));
        expect(cancel.onLeave).toHaveBeenCalledTimes(1);
        expect(screen.queryByRole("dialog")).toBeNull();
    });

    it("changed: Batal asks Buang perubahan? and only Buang leaves", async () => {
        const cancel = cancelOf({ dirty: true });
        render(<DraftActionFooter {...base} cancel={cancel} />);
        fireEvent.click(screen.getByRole("button", { name: "Batal" }));
        const dialog = await screen.findByRole("dialog");
        expect(within(dialog).getByText("Buang perubahan?")).toBeTruthy();
        expect(cancel.onLeave).not.toHaveBeenCalled();
        fireEvent.click(within(dialog).getByRole("button", { name: "Buang" }));
        expect(cancel.onLeave).toHaveBeenCalledTimes(1);
        expect(cancel.onDiscardKey).not.toHaveBeenCalled();
    });

    it("changed: the dialog Batal keeps the page", async () => {
        const cancel = cancelOf({ dirty: true });
        render(<DraftActionFooter {...base} cancel={cancel} />);
        fireEvent.click(screen.getByRole("button", { name: "Batal" }));
        fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Batal" }));
        expect(cancel.onLeave).not.toHaveBeenCalled();
    });

    it("uncertain: Batal asks Tutup tanpa memastikan status? and drops the key only on Tutup", async () => {
        const cancel = cancelOf({ uncertain: true });
        render(<DraftActionFooter {...base} cancel={cancel} />);
        fireEvent.click(screen.getByRole("button", { name: "Batal" }));
        const dialog = await screen.findByRole("dialog");
        expect(within(dialog).getByText("Tutup tanpa memastikan status?")).toBeTruthy();
        expect(cancel.onDiscardKey).not.toHaveBeenCalled();
        fireEvent.click(within(dialog).getByRole("button", { name: "Tutup" }));
        expect(cancel.onDiscardKey).toHaveBeenCalledTimes(1);
        expect(cancel.onLeave).toHaveBeenCalledTimes(1);
    });

    it("uncertain: Batal in the dialog keeps the key and the page", async () => {
        const cancel = cancelOf({ uncertain: true });
        render(<DraftActionFooter {...base} cancel={cancel} />);
        fireEvent.click(screen.getByRole("button", { name: "Batal" }));
        fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Batal" }));
        expect(cancel.onDiscardKey).not.toHaveBeenCalled();
        expect(cancel.onLeave).not.toHaveBeenCalled();
    });

    it("uncertain: a send that runs cannot drop the key, so the page stays", async () => {
        const cancel = cancelOf({ uncertain: true, onDiscardKey: vi.fn(() => false) });
        render(<DraftActionFooter {...base} cancel={cancel} />);
        fireEvent.click(screen.getByRole("button", { name: "Batal" }));
        fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Tutup" }));
        expect(cancel.onLeave).not.toHaveBeenCalled();
    });

    it("a hidden primary action leaves Batal alone", () => {
        render(<DraftActionFooter {...base} primary={{ ...base.primary, hidden: true }} cancel={cancelOf()} />);
        expect(screen.queryByRole("button", { name: "Gabungkan" })).toBeNull();
        expect(screen.getByRole("button", { name: "Batal" })).toBeTruthy();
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
