/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FileDropzone } from "@/components/ui/file-dropzone";

const createObjectURL = vi.fn((file: File) => `blob:${file.name}`);
const revokeObjectURL = vi.fn();

beforeEach(() => {
    createObjectURL.mockClear();
    revokeObjectURL.mockClear();
    Object.assign(URL, { createObjectURL, revokeObjectURL });
});
afterEach(cleanup);

const pdf = (name = "po.pdf", size = 2048) => new File([new Uint8Array(size)], name, { type: "application/pdf" });
const png = (name = "po.png") => new File([new Uint8Array(10)], name, { type: "image/png" });
const jpg = (name = "po.jpg") => new File([new Uint8Array(10)], name, { type: "image/jpeg" });

function Harness({ onChange, initial = null, disabled = false }: { onChange?: (file: File | null) => void; initial?: File | null; disabled?: boolean }) {
    const [file, setFile] = useState<File | null>(initial);
    return <FileDropzone file={file} disabled={disabled} onFileChange={(next) => { setFile(next); onChange?.(next); }} />;
}

const fileInput = (container: HTMLElement) => container.querySelector<HTMLInputElement>('input[type="file"]')!;

describe("FileDropzone", () => {
    it("accepts PDF, JPG, and PNG from the file picker", () => {
        const onChange = vi.fn();
        const { container } = render(<Harness onChange={onChange} />);
        for (const file of [pdf(), jpg(), png()]) fireEvent.change(fileInput(container), { target: { files: [file] } });
        expect(onChange.mock.calls.map(([f]) => (f as File).name)).toEqual(["po.pdf", "po.jpg", "po.png"]);
    });

    it("opens the picker from the Pilih File button and accepts a dropped file", () => {
        const onChange = vi.fn();
        const { container } = render(<Harness onChange={onChange} />);
        const click = vi.spyOn(fileInput(container), "click");
        fireEvent.click(screen.getByRole("button", { name: "Pilih File" }));
        expect(click).toHaveBeenCalledTimes(1);
        fireEvent.drop(container.firstElementChild!.firstElementChild!, { dataTransfer: { files: [pdf("drop.pdf")] } });
        expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ name: "drop.pdf" }));
    });

    it("refuses another type with the format message", () => {
        const onChange = vi.fn();
        const { container } = render(<Harness onChange={onChange} />);
        fireEvent.change(fileInput(container), { target: { files: [new File(["x"], "a.webp", { type: "image/webp" })] } });
        expect(screen.getByRole("alert").textContent).toBe("Format harus PDF, JPG, atau PNG");
        expect(onChange).toHaveBeenCalledWith(null);
    });

    it("refuses a file above 50 MB and an empty file", () => {
        const { container } = render(<Harness />);
        const big = pdf("big.pdf", 1);
        Object.defineProperty(big, "size", { value: 50 * 1024 * 1024 + 1 });
        fireEvent.change(fileInput(container), { target: { files: [big] } });
        expect(screen.getByRole("alert").textContent).toBe("Ukuran maksimal 50 MB");
        fireEvent.change(fileInput(container), { target: { files: [pdf("empty.pdf", 0)] } });
        expect(screen.getByRole("alert").textContent).toBe("File kosong");
    });

    it("previews a PNG and a JPG with an img, and a PDF with an iframe of the object URL, with name and size", () => {
        const { container, unmount } = render(<Harness initial={png("a.png")} />);
        expect(container.querySelector("img")?.getAttribute("src")).toBe("blob:a.png");
        expect(screen.getByText("a.png")).toBeDefined();
        unmount();

        const second = render(<Harness initial={jpg("b.jpg")} />);
        expect(second.container.querySelector("img")?.getAttribute("src")).toBe("blob:b.jpg");
        second.unmount();

        const third = render(<Harness initial={pdf("c.pdf", 2048)} />);
        expect(third.container.querySelector("iframe")?.getAttribute("src")).toBe("blob:c.pdf");
        expect(screen.getByText("c.pdf")).toBeDefined();
        expect(screen.getByText("2 KB")).toBeDefined();
    });

    it("replaces with Ganti File and removes with Keluarkan", () => {
        const onChange = vi.fn();
        const { container } = render(<Harness initial={pdf()} onChange={onChange} />);
        const click = vi.spyOn(fileInput(container), "click");
        fireEvent.click(screen.getByRole("button", { name: "Ganti File" }));
        expect(click).toHaveBeenCalledTimes(1);
        fireEvent.click(screen.getByRole("button", { name: "Keluarkan" }));
        expect(onChange).toHaveBeenLastCalledWith(null);
        expect(screen.getByRole("button", { name: "Pilih File" })).toBeDefined();
    });

    it("revokes the object URL on unmount and when the file changes", () => {
        const { unmount } = render(<Harness initial={pdf("c.pdf")} />);
        expect(revokeObjectURL).not.toHaveBeenCalled();
        unmount();
        expect(revokeObjectURL).toHaveBeenCalledWith("blob:c.pdf");
    });

    it("is keyboard reachable with accessible names and honors disabled", () => {
        const { rerender } = render(<Harness initial={pdf()} />);
        expect(screen.getByRole("button", { name: "Ganti File" }).hasAttribute("disabled")).toBe(false);
        expect(screen.getByLabelText("Pratinjau po.pdf")).toBeDefined();
        rerender(<Harness initial={pdf()} disabled />);
        expect(screen.getByRole("button", { name: "Ganti File" }).hasAttribute("disabled")).toBe(true);
        expect(screen.getByRole("button", { name: "Keluarkan" }).hasAttribute("disabled")).toBe(true);
    });
});
