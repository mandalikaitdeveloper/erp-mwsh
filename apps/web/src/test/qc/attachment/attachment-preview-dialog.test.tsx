/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ResponseQCAttachmentDTO } from "@erp/shared/qc/attachment/attachment.schema";
import { setupQueryClient } from "@/test/qc/qc.render";

vi.mock("@/features/qc/attachment/attachment.service", () => ({ upload: vi.fn(), download: vi.fn(), remove: vi.fn() }));

class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal("ResizeObserver", ResizeObserverMock);

import * as attachmentService from "@/features/qc/attachment/attachment.service";
import { AttachmentPreviewDialog } from "@/features/qc/attachment/components/attachment-preview-dialog";

const attachment = (mime_type: ResponseQCAttachmentDTO["mime_type"]): ResponseQCAttachmentDTO => ({
  slug: "att-1", owner_type: "INCOMING", document_type: "SURAT_JALAN", title: "Surat Jalan SJ-001",
  original_name: "sj-001.pdf", mime_type, size_bytes: 2048, uploaded_by: "qc@example.com",
  created_at: new Date("2026-11-20T03:00:00.000Z"), deleted_at: null,
});

const inlineLink = { url: "https://files.example.com/att-1?inline", expires_at: new Date("2026-11-20T04:00:00.000Z") };

afterEach(() => {
  vi.clearAllMocks();
});

describe("AttachmentPreviewDialog", () => {
  it("loads a fresh inline PDF URL and exposes accessible preview and new-tab actions", async () => {
    vi.mocked(attachmentService.download).mockResolvedValueOnce(inlineLink);
    const { wrapper } = setupQueryClient();
    render(<AttachmentPreviewDialog open onOpenChange={vi.fn()} attachment={attachment("application/pdf")} ownerType="INCOMING" ownerSlug="inc-1" />, { wrapper });
    const dialog = within(await screen.findByRole("dialog"));

    expect(vi.mocked(attachmentService.download).mock.calls).toEqual([["INCOMING", "inc-1", "att-1", "inline"]]);
    expect(dialog.getByTitle("Pratinjau Surat Jalan SJ-001")).toBeDefined();
    expect(dialog.getByRole("button", { name: "Buka di Tab Baru" })).toBeDefined();
    expect(dialog.getByRole("button", { name: "Unduh" })).toBeDefined();
  });

  it("shows an image with the attachment title as alt text", async () => {
    vi.mocked(attachmentService.download).mockResolvedValueOnce(inlineLink);
    const { wrapper } = setupQueryClient();
    render(<AttachmentPreviewDialog open onOpenChange={vi.fn()} attachment={attachment("image/png")} ownerType="INCOMING" ownerSlug="inc-1" />, { wrapper });
    const image = await screen.findByRole("img", { name: "Surat Jalan SJ-001" });
    expect(image.getAttribute("src")).toBe(inlineLink.url);
  });

  it("shows loading and the retry state, then downloads as an attachment in the same tab", async () => {
    let rejectLink: (error: Error) => void = () => undefined;
    vi.mocked(attachmentService.download)
      .mockReturnValueOnce(new Promise((_resolve, reject) => { rejectLink = reject; }))
      .mockResolvedValueOnce(inlineLink)
      .mockResolvedValueOnce({ ...inlineLink, url: "https://files.example.com/att-1?attachment" });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    const open = vi.spyOn(window, "open").mockImplementation(() => null);
    const { wrapper } = setupQueryClient();
    render(<AttachmentPreviewDialog open onOpenChange={vi.fn()} attachment={attachment("application/pdf")} ownerType="INCOMING" ownerSlug="inc-1" />, { wrapper });

    expect(document.querySelector('[data-slot="skeleton"]')).not.toBeNull();
    await act(async () => rejectLink(new Error("Gagal")));
    expect(await screen.findByText("Lampiran gagal dimuat. Coba lagi.")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Coba Lagi" }));
    await screen.findByTitle("Pratinjau Surat Jalan SJ-001");
    fireEvent.click(screen.getByRole("button", { name: "Unduh" }));
    await waitFor(() => expect(vi.mocked(attachmentService.download).mock.calls.at(-1)).toEqual(["INCOMING", "inc-1", "att-1", "attachment"]));
    expect(click).toHaveBeenCalledTimes(1);
    expect(open).not.toHaveBeenCalled();
  });
});
