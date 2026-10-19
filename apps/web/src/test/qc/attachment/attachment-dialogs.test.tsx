/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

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
