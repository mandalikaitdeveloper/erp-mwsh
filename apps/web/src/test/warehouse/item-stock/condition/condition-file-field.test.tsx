/** @vitest-environment jsdom */
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ConditionFileField } from "@/features/warehouse/item-stock/condition/components/condition-file-field";

describe("ConditionFileField", () => {
    it("shows the shared empty file message", () => {
        render(<ConditionFileField value={null} onChange={vi.fn()} />);
        fireEvent.change(screen.getByLabelText("Lampiran"), { target: { files: [new File([], "empty.pdf", { type: "application/pdf" })] } });
        expect(screen.getByText("File kosong.")).toBeTruthy();
    });
    it("rejects a file with an unsupported type", () => {
        const onChange = vi.fn();
        render(<ConditionFileField value={null} onChange={onChange} />);
        fireEvent.change(screen.getByLabelText("Lampiran"), { target: { files: [new File(["x"], "a.txt", { type: "text/plain" })] } });
        expect(screen.getByText("File harus PDF, JPEG, PNG, atau WebP.")).toBeTruthy();
        expect(onChange).toHaveBeenCalledWith(null);
    });
    it("rejects a file over the size limit", () => {
        const file = new File(["x"], "a.pdf", { type: "application/pdf" });
        Object.defineProperty(file, "size", { value: 50 * 1024 * 1024 + 1 });
        render(<ConditionFileField value={null} onChange={vi.fn()} />);
        fireEvent.change(screen.getByLabelText("Lampiran"), { target: { files: [file] } });
        expect(screen.getByText("File terlalu besar. Maksimal 50 MB.")).toBeTruthy();
    });
    it("accepts and removes a valid file", () => {
        const onChange = vi.fn();
        const file = new File(["x"], "a.pdf", { type: "application/pdf" });
        const view = render(<ConditionFileField value={null} onChange={onChange} />);
        fireEvent.change(screen.getByLabelText("Lampiran"), { target: { files: [file] } });
        expect(onChange).toHaveBeenCalledWith(file);
        view.rerender(<ConditionFileField value={file} onChange={onChange} />);
        fireEvent.click(screen.getByRole("button", { name: "Hapus file terpilih" }));
        expect(onChange).toHaveBeenLastCalledWith(null);
    });
});
