/** @vitest-environment jsdom */
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CorrectionBar } from "@/features/warehouse/stock-opname/components/detail/correction-bar";

describe("correction bar", () => {
    it("saves a returned-round count only with a reason", () => {
        const save = vi.fn();
        const { rerender } = render(<CorrectionBar saveLabel="Simpan hitungan" count={1} reason="" onReasonChange={() => {}} onCancel={() => {}} onSave={save} saving={false} />);
        fireEvent.click(screen.getByRole("button", { name: "Simpan hitungan" }));
        expect(save).not.toHaveBeenCalled();
        rerender(<CorrectionBar saveLabel="Simpan hitungan" count={1} reason="Salah hitung" onReasonChange={() => {}} onCancel={() => {}} onSave={save} saving={false} />);
        fireEvent.click(screen.getByRole("button", { name: "Simpan hitungan" }));
        expect(save).toHaveBeenCalledTimes(1);
    });
    it("requires a reason and disables save without changed rows", () => {
        const save = vi.fn();
        const { rerender } = render(<CorrectionBar count={0} reason="" onReasonChange={() => {}} onCancel={() => {}} onSave={save} saving={false} />);
        expect(screen.getByRole("button", { name: "Simpan koreksi" })).toHaveProperty("disabled", true);
        rerender(<CorrectionBar count={1} reason="" onReasonChange={() => {}} onCancel={() => {}} onSave={save} saving={false} />);
        fireEvent.click(screen.getByRole("button", { name: "Simpan koreksi" }));
        expect(save).not.toHaveBeenCalled();
        expect(screen.getByText("Alasan koreksi wajib diisi")).toBeTruthy();
    });
});

import { CorrectionHistory } from "@/features/warehouse/stock-opname/components/detail/correction-history";

describe("correction history", () => {
    it("hides an empty history and displays corrections", () => {
        const { rerender } = render(<CorrectionHistory rows={[]} total={0} page={1} onPageChange={() => {}} />);
        expect(screen.queryByText("Riwayat koreksi")).toBeNull();
        rerender(<CorrectionHistory rows={[{ id: "c", line_id: "l", sku: "SKU", name: "Barang", before_qty: 1, corrected_qty: 2, reason: "Salah", actor: { id: "a", name: "PJ" }, created_at: new Date("2026-01-01") }]} total={1} page={1} onPageChange={() => {}} />);
        expect(screen.getByText("Riwayat koreksi")).toBeTruthy();
        expect(screen.getByText("Salah")).toBeTruthy();
    });

    it("aligns the quantities to the right with tabular digits (DS-T02)", () => {
        render(<CorrectionHistory rows={[{ id: "c", line_id: "l", sku: "SKU", name: "Barang", before_qty: 1, corrected_qty: 2, reason: "Salah", actor: { id: "a", name: "PJ" }, created_at: new Date("2026-01-01") }]} total={1} page={1} onPageChange={() => {}} />);
        for (const header of ["Hitungan sebelum", "Hitungan baru"]) expect(screen.getByRole("columnheader", { name: header }).className).toContain("text-right");
        const cells = screen.getAllByRole("row")[1]!.querySelectorAll("td");
        expect(cells[2]!.className).toMatch(/text-right.*tabular-nums|tabular-nums.*text-right/);
        expect(cells[3]!.className).toMatch(/text-right.*tabular-nums|tabular-nums.*text-right/);
    });

    it("shows a loading state while the first page loads", () => {
        render(<CorrectionHistory rows={[]} total={0} page={1} isLoading onPageChange={() => {}} />);
        expect(screen.getByText("Riwayat koreksi")).toBeTruthy();
        expect(screen.getByRole("status", { name: "Memuat riwayat koreksi" })).toBeTruthy();
    });
});
