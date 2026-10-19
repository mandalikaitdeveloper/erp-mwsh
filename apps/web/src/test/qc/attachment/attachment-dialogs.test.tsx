/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("@/features/qc/attachment/attachment.service", () => ({
    upload: vi.fn(),
    download: vi.fn(),
    remove: vi.fn(),
}));

import { ApiClientError } from "@/lib/api";
import * as attachmentService from "@/features/qc/attachment/attachment.service";
import { AttachmentDeleteDialog } from "@/features/qc/attachment/components/attachment-delete-dialog";
import { AttachmentUploadDialog } from "@/features/qc/attachment/components/attachment-upload-dialog";
import { defaultQCAttachmentTitle } from "@/features/qc/attachment/qc-attachment-files";
import type { ResponseQCAttachmentDTO } from "@erp/shared/qc/attachment/attachment.schema";
import { setupQueryClient } from "../qc.render";

// A 400 issue on a path that the form does not render (expected_version) must stay visible.
const versionIssue = () =>
    new ApiClientError(400, "Validasi gagal", { details: [{ path: ["expected_version"], message: "Versi dokumen tidak valid" }] });

afterEach(() => {
    vi.clearAllMocks();
});

describe("AttachmentUploadDialog", () => {
    it("shows an API issue without a form field on the dialog", async () => {
        vi.mocked(attachmentService.upload).mockRejectedValueOnce(versionIssue());
        const { wrapper } = setupQueryClient();
        render(<AttachmentUploadDialog open onOpenChange={vi.fn()} ownerType="INCOMING" ownerSlug="inc-1" ownerVersion={4} />, { wrapper });

        const input = document.querySelector<HTMLInputElement>('input[type="file"]');
        if (!input) throw new Error("file input not rendered");
        fireEvent.change(input, { target: { files: [new File(["%PDF-1.7"], "sj.pdf", { type: "application/pdf" })] } });
        fireEvent.click(screen.getByRole("button", { name: "Unggah" }));

        await waitFor(() => expect(attachmentService.upload).toHaveBeenCalledTimes(1));
        expect((await screen.findByRole("alert")).textContent).toContain("Versi dokumen tidak valid");
    });

    it("keeps a title issue on the title field", async () => {
        vi.mocked(attachmentService.upload).mockRejectedValueOnce(
            new ApiClientError(400, "Validasi gagal", { details: [{ path: ["title"], message: "Judul terlalu panjang" }] }),
        );
        const { wrapper } = setupQueryClient();
        render(<AttachmentUploadDialog open onOpenChange={vi.fn()} ownerType="INCOMING" ownerSlug="inc-1" ownerVersion={4} />, { wrapper });

        const input = document.querySelector<HTMLInputElement>('input[type="file"]');
        if (!input) throw new Error("file input not rendered");
        fireEvent.change(input, { target: { files: [new File(["%PDF-1.7"], "sj.pdf", { type: "application/pdf" })] } });
        fireEvent.click(screen.getByRole("button", { name: "Unggah" }));

        await screen.findByText("Judul terlalu panjang");
        // The title field shows the issue; the dialog shows no second copy of it.
        expect(screen.getAllByRole("alert").map((node) => node.textContent)).toEqual(["Judul terlalu panjang"]);
    });
});

describe("AttachmentUploadDialog slow upload", () => {
    // The upload stays pending until the test resolves it.
    const slowUpload = () => {
        let finish: (value: ResponseQCAttachmentDTO) => void = () => undefined;
        vi.mocked(attachmentService.upload).mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
        return (value: ResponseQCAttachmentDTO) => finish(value);
    };
    const startUpload = () => {
        const input = document.querySelector<HTMLInputElement>('input[type="file"]');
        if (!input) throw new Error("file input not rendered");
        fireEvent.change(input, { target: { files: [new File(["%PDF-1.7"], "sj.pdf", { type: "application/pdf" })] } });
        fireEvent.click(screen.getByRole("button", { name: "Unggah" }));
    };
    const props = { ownerType: "INCOMING", ownerSlug: "inc-1", ownerVersion: 4 } as const;

    it("does not close the dialog that the officer opened after cancelling the upload dialog", async () => {
        const finish = slowUpload();
        const onOpenChange = vi.fn();
        const { wrapper } = setupQueryClient();
        const view = render(<AttachmentUploadDialog open onOpenChange={onOpenChange} {...props} />, { wrapper });

        startUpload();
        await waitFor(() => expect(attachmentService.upload).toHaveBeenCalledTimes(1));
        fireEvent.click(screen.getByRole("button", { name: "Batal" }));
        expect(onOpenChange.mock.calls).toEqual([[false]]);
        // The page closes the upload dialog and opens another dialog (for example Hitung Kuantitas).
        view.rerender(<AttachmentUploadDialog open={false} onOpenChange={onOpenChange} {...props} />);

        await act(async () => finish({ slug: "att-9", title: "sj" } as ResponseQCAttachmentDTO));
        expect(onOpenChange.mock.calls).toEqual([[false]]);
    });

    it("does not close a new upload session when the upload of an older session completes", async () => {
        const finish = slowUpload();
        const onOpenChange = vi.fn();
        const { wrapper } = setupQueryClient();
        const view = render(<AttachmentUploadDialog open onOpenChange={onOpenChange} {...props} />, { wrapper });

        startUpload();
        await waitFor(() => expect(attachmentService.upload).toHaveBeenCalledTimes(1));
        view.rerender(<AttachmentUploadDialog open={false} onOpenChange={onOpenChange} {...props} />);
        view.rerender(<AttachmentUploadDialog open onOpenChange={onOpenChange} {...props} />);

        await act(async () => finish({ slug: "att-9", title: "sj" } as ResponseQCAttachmentDTO));
        expect(onOpenChange).not.toHaveBeenCalled();
    });

    it("closes the dialog when the upload of the current session completes", async () => {
        const finish = slowUpload();
        const onOpenChange = vi.fn();
        const { wrapper } = setupQueryClient();
        render(<AttachmentUploadDialog open onOpenChange={onOpenChange} {...props} />, { wrapper });

        startUpload();
        await waitFor(() => expect(attachmentService.upload).toHaveBeenCalledTimes(1));
        await act(async () => finish({ slug: "att-9", title: "sj" } as ResponseQCAttachmentDTO));
        expect(onOpenChange.mock.calls).toEqual([[false]]);
    });
});

describe("AttachmentUploadDialog title", () => {
    const pick = (name: string, type: string) => {
        const input = document.querySelector<HTMLInputElement>('input[type="file"]');
        if (!input) throw new Error("file input not rendered");
        fireEvent.change(input, { target: { files: [new File(["x"], name, { type })] } });
    };
    const title = () => screen.getByRole("textbox") as HTMLInputElement;

    it("follows the chosen file until the officer types a title", () => {
        const { wrapper } = setupQueryClient();
        render(<AttachmentUploadDialog open onOpenChange={vi.fn()} ownerType="INCOMING" ownerSlug="inc-1" ownerVersion={4} />, { wrapper });

        pick("SJ-01.pdf", "application/pdf");
        expect(title().value).toBe(defaultQCAttachmentTitle("SJ-01.pdf"));
        pick("Foto-Lot.png", "image/png");
        expect(title().value).toBe(defaultQCAttachmentTitle("Foto-Lot.png"));

        fireEvent.change(title(), { target: { value: "Surat jalan asli" } });
        pick("Foto-2.png", "image/png");
        expect(title().value).toBe("Surat jalan asli");
    });
});

describe("AttachmentDeleteDialog", () => {
    const attachment = { slug: "att-1", title: "Foto SJ" } as ResponseQCAttachmentDTO;

    it("shows an API issue without a form field on the dialog", async () => {
        vi.mocked(attachmentService.remove).mockRejectedValueOnce(versionIssue());
        const { wrapper } = setupQueryClient();
        render(
            <AttachmentDeleteDialog open onOpenChange={vi.fn()} attachment={attachment} ownerType="ISSUE" ownerSlug="iss-1" ownerVersion={2} />,
            { wrapper },
        );

        fireEvent.change(screen.getByRole("textbox"), { target: { value: "Salah unggah" } });
        fireEvent.click(screen.getByRole("button", { name: "Hapus" }));

        await waitFor(() => expect(attachmentService.remove).toHaveBeenCalledTimes(1));
        expect((await screen.findByRole("alert")).textContent).toContain("Versi dokumen tidak valid");
    });
});
