import { fireEvent, screen } from "@testing-library/react";
import { vi } from "vitest";

/**
 * The dropzone previews a local file through an object URL; jsdom has none. `about:blank` keeps the PDF `<iframe>` from loading
 * a `blob:` document, which jsdom fails on (opaque origin). Call in `beforeEach`.
 */
export function stubObjectUrls(): void {
    Object.assign(URL, { createObjectURL: vi.fn(() => "about:blank"), revokeObjectURL: vi.fn() });
}

export const signedPdf = (name = "po-signed.pdf"): File => new File([new Uint8Array(2048)], name, { type: "application/pdf" });

/** A file that reports `size` bytes without allocating them. */
export const fileOfSize = (name: string, type: string, size: number): File => {
    const file = new File([new Uint8Array(8)], name, { type });
    Object.defineProperty(file, "size", { value: size });
    return file;
};

/** Picks `file` in the hidden input of the open dialog's `FileDropzone`. */
export function attachFile(file: File): File {
    const input = document.querySelector<HTMLInputElement>('input[type="file"]');
    if (input === null) throw new Error("The dialog shows no file input");
    fireEvent.change(input, { target: { files: [file] } });
    return file;
}

/** Attaches a valid signed PDF unless one is already shown (so a second click keeps the same file object). */
export function attachSignedPdf(): void {
    if (screen.queryByText("po-signed.pdf") !== null) return;
    attachFile(signedPdf());
}
