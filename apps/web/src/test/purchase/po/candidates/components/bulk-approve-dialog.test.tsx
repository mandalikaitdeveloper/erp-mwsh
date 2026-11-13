/** @vitest-environment jsdom */
import { afterEach, describe, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { BulkApproveDialog } from "@/features/purchase/po/candidates/components/bulk-approve-dialog";
import type { BulkApproveReviewRow } from "@/features/purchase/po/candidates/candidates.bulk";

// wo-single-approval AC24, AC25, AB8: the shared confirmation dialog of both screens.
const row = (id: number, category: BulkApproveReviewRow["category"] = "LOCAL", version = 1): BulkApproveReviewRow => ({
    key: `rm-${id}`, workOrderId: id, version, category, name: `RM ${id}`, code: `C-${id}`, quantity: 1200,
});
const rows = (count: number, category: BulkApproveReviewRow["category"] = "LOCAL", start = 1) =>
    Array.from({ length: count }, (_, i) => row(start + i, category));

afterEach(cleanup);

function setup(props: Partial<Parameters<typeof BulkApproveDialog>[0]> = {}) {
    const onApprove = vi.fn(async () => true);
    const view = render(<BulkApproveDialog eligible={rows(2)} skipped={[]} isPending={false} onApprove={onApprove} {...props} />);
    return { onApprove, ...view };
}

describe("BulkApproveDialog", () => {
    test("draws no trigger when nothing is eligible", () => {
        setup({ eligible: [] });
        expect(screen.queryByRole("button", { name: /WO/ })).toBeNull();
    });

    test("one category: lists each WO and approves exactly those rows", async () => {
        const { onApprove } = setup();
        fireEvent.click(screen.getByRole("button", { name: "Setujui 2 WO" }));
        const dialog = await screen.findByRole("dialog", { name: "Konfirmasi persetujuan Work Order" });
        expect(within(dialog).getByText("Konfirmasi persetujuan 2 WO kategori Lokal.")).toBeDefined();
        const list = within(dialog).getByRole("list", { name: "WO yang akan disetujui" });
        expect(within(list).getAllByRole("listitem")).toHaveLength(2);
        expect(within(list).getByText(/WO #1 · C-1 · Qty 1\.200/)).toBeDefined();
        fireEvent.click(within(dialog).getByRole("button", { name: "Setujui 2 WO" }));
        expect(onApprove).toHaveBeenCalledWith("LOCAL", rows(2));
    });

    test("several categories: asks for one category before it lists WO", async () => {
        const { onApprove } = setup({ eligible: [...rows(2), ...rows(1, "IMPORT", 9)] });
        fireEvent.click(screen.getByRole("button", { name: "Tinjau persetujuan WO" }));
        const dialog = await screen.findByRole("dialog");
        expect(within(dialog).getByRole("button", { name: "Setujui WO" })).toHaveProperty("disabled", true);
        fireEvent.click(within(dialog).getByRole("button", { name: "Impor" }));
        expect(within(dialog).getByText("2 WO dari kategori pembelian lain.")).toBeDefined();
        fireEvent.click(within(dialog).getByRole("button", { name: "Setujui 1 WO" }));
        expect(onApprove).toHaveBeenCalledWith("IMPORT", [row(9, "IMPORT")]);
    });

    test("101 eligible WO: sends the first 100 and lists 1 above the limit", async () => {
        const { onApprove } = setup({ eligible: rows(101) });
        fireEvent.click(screen.getByRole("button", { name: "Tinjau persetujuan WO" }));
        const dialog = await screen.findByRole("dialog");
        expect(within(dialog).getByText("1 WO melebihi batas 100 WO per pengajuan.")).toBeDefined();
        fireEvent.click(within(dialog).getByRole("button", { name: "Setujui 100 WO" }));
        expect(onApprove).toHaveBeenCalledWith("LOCAL", rows(100));
    });

    test("lists skipped rows with their reason and off-page selections", async () => {
        setup({ skipped: [{ key: "x", name: "RM X", reason: "Work Order sudah disetujui" }], offPageCount: 3 });
        fireEvent.click(screen.getByRole("button", { name: "Setujui 2 WO" }));
        const dialog = await screen.findByRole("dialog");
        expect(within(dialog).getByText("Pilihan yang tidak diproses")).toBeDefined();
        expect(within(dialog).getByText("RM X · Work Order sudah disetujui")).toBeDefined();
        expect(within(dialog).getByText("3 RM dipilih dari halaman lain. Buka halaman tersebut untuk approve.")).toBeDefined();
    });

    test("a WO that changes while the dialog is open blocks submit (AB8)", async () => {
        const { rerender, onApprove } = setup();
        fireEvent.click(screen.getByRole("button", { name: "Setujui 2 WO" }));
        const dialog = await screen.findByRole("dialog");
        rerender(<BulkApproveDialog eligible={[row(1), row(2, "LOCAL", 2)]} skipped={[]} isPending={false} onApprove={onApprove} />);
        expect(within(dialog).getByRole("alert").textContent).toBe("Pilihan atau data WO berubah. Tutup dialog dan tinjau kembali.");
        expect(within(dialog).getByRole("button", { name: "Setujui 2 WO" })).toHaveProperty("disabled", true);
    });

    test("pending: every button is disabled and the submit says Menyetujui...", async () => {
        const { rerender, onApprove } = setup();
        fireEvent.click(screen.getByRole("button", { name: "Setujui 2 WO" }));
        const dialog = await screen.findByRole("dialog");
        rerender(<BulkApproveDialog eligible={rows(2)} skipped={[]} isPending onApprove={onApprove} />);
        expect(within(dialog).getByRole("button", { name: "Menyetujui..." })).toHaveProperty("disabled", true);
        expect(within(dialog).getByRole("button", { name: "Batal" })).toHaveProperty("disabled", true);
    });
});
