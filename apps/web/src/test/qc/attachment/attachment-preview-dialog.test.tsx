/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Provider, createStore } from "jotai";
import { QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { ResponseQCAttachmentDTO } from "@erp/shared/qc/attachment/attachment.schema";
import { setupQueryClient } from "@/test/qc/qc.render";
import { ApiClientError } from "@/lib/api";
import { errorAtom } from "@/shared/store";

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
  slug: "att-1", owner_type: "INCOMING", document_type: "DELIVERY_NOTE", title: "Surat Jalan SJ-001",
  original_name: "sj-001.pdf", mime_type, size_bytes: 2048, uploaded_by: "qc@example.com",
  created_at: new Date("2026-11-20T03:00:00.000Z"), deleted_at: null,
});

const inlineLink = { url: "https://files.example.com/att-1?inline", expires_at: new Date("2026-11-20T04:00:00.000Z") };

afterEach(() => {
  vi.restoreAllMocks();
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
    expect(dialog.getByText((_, node) => node?.textContent?.replace(/\s+/g, " ").trim() === "Surat Jalan SJ-001 · Surat Jalan · sj-001.pdf")).toBeDefined();
  });

  it("omits the document type label outside INCOMING", async () => {
    vi.mocked(attachmentService.download).mockResolvedValueOnce(inlineLink);
    const { wrapper } = setupQueryClient();
    render(<AttachmentPreviewDialog open onOpenChange={vi.fn()} attachment={attachment("application/pdf")} ownerType="ISSUE" ownerSlug="iss-1" />, { wrapper });
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByText((_, node) => node?.textContent?.replace(/\s+/g, " ").trim() === "Surat Jalan SJ-001 · sj-001.pdf")).toBeDefined();
    expect(dialog.queryByText(/Surat Jalan ·/)).toBeNull();
  });

  it("shows an image with the attachment title as alt text", async () => {
    vi.mocked(attachmentService.download).mockResolvedValueOnce(inlineLink);
    const { wrapper } = setupQueryClient();
    render(<AttachmentPreviewDialog open onOpenChange={vi.fn()} attachment={attachment("image/png")} ownerType="INCOMING" ownerSlug="inc-1" />, { wrapper });
    const image = await screen.findByRole("img", { name: "Surat Jalan SJ-001" });
    expect(image.getAttribute("src")).toBe(inlineLink.url);
  });

  it("opens a tab on click and points it at a newly requested inline URL", async () => {
    const freshLink = { url: "https://files.example.com/att-1?fresh-inline", expires_at: new Date("2026-11-20T04:00:00.000Z") };
    vi.mocked(attachmentService.download).mockResolvedValueOnce(inlineLink).mockResolvedValueOnce(freshLink);
    const tab = { opener: window, location: { href: "" }, close: vi.fn() };
    // reason: jsdom's WindowProxy needs only opener, location, and close for this popup flow.
    const open = vi.spyOn(window, "open").mockReturnValue(tab as unknown as Window);
    const { wrapper } = setupQueryClient();
    render(<AttachmentPreviewDialog open onOpenChange={vi.fn()} attachment={attachment("application/pdf")} ownerType="INCOMING" ownerSlug="inc-1" />, { wrapper });
    await screen.findByTitle("Pratinjau Surat Jalan SJ-001");

    fireEvent.click(screen.getByRole("button", { name: "Buka di Tab Baru" }));

    expect(open).toHaveBeenCalledWith("", "_blank");
    await waitFor(() => expect(tab.location.href).toBe(freshLink.url));
    expect(tab.opener).toBeNull();
    expect(vi.mocked(attachmentService.download).mock.calls).toEqual([
      ["INCOMING", "inc-1", "att-1", "inline"],
      ["INCOMING", "inc-1", "att-1", "inline"],
    ]);
  });

  it("closes the new tab and shows the error when requesting a fresh inline URL fails", async () => {
    vi.mocked(attachmentService.download)
      .mockResolvedValueOnce(inlineLink)
      .mockRejectedValueOnce(new ApiClientError(403, "Akses ditolak"));
    const tab = { opener: window, location: { href: "" }, close: vi.fn() };
    // reason: jsdom's WindowProxy needs only opener, location, and close for this popup flow.
    vi.spyOn(window, "open").mockReturnValue(tab as unknown as Window);
    const store = createStore();
    const { client } = setupQueryClient();
    const wrapper = ({ children }: { children: ReactNode }) => (
      <Provider store={store}><QueryClientProvider client={client}>{children}</QueryClientProvider></Provider>
    );
    render(<AttachmentPreviewDialog open onOpenChange={vi.fn()} attachment={attachment("application/pdf")} ownerType="INCOMING" ownerSlug="inc-1" />, { wrapper });
    await screen.findByTitle("Pratinjau Surat Jalan SJ-001");

    fireEvent.click(screen.getByRole("button", { name: "Buka di Tab Baru" }));

    await waitFor(() => expect(tab.close).toHaveBeenCalledOnce());
    expect(store.get(errorAtom).message).toBe("Akses ditolak");
  });

  it("points the tab at the fresh URL when the dialog unmounts while the request is pending", async () => {
    let resolveFreshLink: (link: typeof inlineLink) => void = () => undefined;
    vi.mocked(attachmentService.download)
      .mockResolvedValueOnce(inlineLink)
      .mockReturnValueOnce(new Promise((resolve) => { resolveFreshLink = resolve; }));
    const tab = { opener: window, location: { href: "" }, close: vi.fn() };
    // reason: jsdom's WindowProxy needs only opener, location, and close for this popup flow.
    const open = vi.spyOn(window, "open").mockReturnValue(tab as unknown as Window);
    const { wrapper } = setupQueryClient();
    const view = render(<AttachmentPreviewDialog open onOpenChange={vi.fn()} attachment={attachment("application/pdf")} ownerType="INCOMING" ownerSlug="inc-1" />, { wrapper });
    await screen.findByTitle("Pratinjau Surat Jalan SJ-001");
    fireEvent.click(screen.getByRole("button", { name: "Buka di Tab Baru" }));
    expect(open).toHaveBeenCalledWith("", "_blank");

    view.unmount();
    await act(async () => resolveFreshLink({
      url: "https://files.example.com/att-1?fresh-after-unmount",
      expires_at: new Date("2026-11-20T04:00:00.000Z"),
    }));

    expect(tab.location.href).toBe("https://files.example.com/att-1?fresh-after-unmount");
  });

  it("closes the tab and reports an error when the dialog unmounts before the request fails", async () => {
    let rejectFreshLink: (error: Error) => void = () => undefined;
    vi.mocked(attachmentService.download)
      .mockResolvedValueOnce(inlineLink)
      .mockReturnValueOnce(new Promise((_resolve, reject) => { rejectFreshLink = reject; }));
    const tab = { opener: window, location: { href: "" }, close: vi.fn() };
    // reason: jsdom's WindowProxy needs only opener, location, and close for this popup flow.
    vi.spyOn(window, "open").mockReturnValue(tab as unknown as Window);
    const store = createStore();
    const { client } = setupQueryClient();
    const wrapper = ({ children }: { children: ReactNode }) => (
      <Provider store={store}><QueryClientProvider client={client}>{children}</QueryClientProvider></Provider>
    );
    const view = render(<AttachmentPreviewDialog open onOpenChange={vi.fn()} attachment={attachment("application/pdf")} ownerType="INCOMING" ownerSlug="inc-1" />, { wrapper });
    await screen.findByTitle("Pratinjau Surat Jalan SJ-001");
    fireEvent.click(screen.getByRole("button", { name: "Buka di Tab Baru" }));

    view.unmount();
    await act(async () => rejectFreshLink(new ApiClientError(403, "Akses ditolak")));

    expect(tab.close).toHaveBeenCalledOnce();
    expect(store.get(errorAtom).message).toBe("Akses ditolak");
  });

  it("shows loading and the retry state, then downloads through a hidden iframe", async () => {
    let rejectLink: (error: Error) => void = () => undefined;
    vi.mocked(attachmentService.download)
      .mockReturnValueOnce(new Promise((_resolve, reject) => { rejectLink = reject; }))
      .mockResolvedValueOnce(inlineLink)
      .mockResolvedValueOnce({ ...inlineLink, url: "https://files.example.com/att-1?attachment" });
    const open = vi.spyOn(window, "open").mockImplementation(() => null);
    const { wrapper } = setupQueryClient();
    render(<AttachmentPreviewDialog open onOpenChange={vi.fn()} attachment={attachment("application/pdf")} ownerType="INCOMING" ownerSlug="inc-1" />, { wrapper });

    expect(document.querySelector('[data-slot="skeleton"]')).not.toBeNull();
    await act(async () => rejectLink(new ApiClientError(403, "Akses ditolak")));
    expect(await screen.findByText("Lampiran gagal dimuat. Coba lagi.")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Coba Lagi" }));
    await screen.findByTitle("Pratinjau Surat Jalan SJ-001");
    fireEvent.click(screen.getByRole("button", { name: "Unduh" }));
    await waitFor(() => expect(vi.mocked(attachmentService.download).mock.calls.at(-1)).toEqual(["INCOMING", "inc-1", "att-1", "attachment"]));
    const frame = document.querySelector<HTMLIFrameElement>('iframe[src*="attachment"]');
    expect(frame?.hidden).toBe(true);
    expect(frame?.src).toBe("https://files.example.com/att-1?attachment");
    expect(open).not.toHaveBeenCalled();
  });

  it("reports an Unduh 403 through the shared error toast state", async () => {
    vi.mocked(attachmentService.download)
      .mockResolvedValueOnce(inlineLink)
      .mockRejectedValueOnce(new ApiClientError(403, "Akses ditolak"));
    const store = createStore();
    const { client } = setupQueryClient();
    const wrapper = ({ children }: { children: ReactNode }) => (
      <Provider store={store}><QueryClientProvider client={client}>{children}</QueryClientProvider></Provider>
    );
    render(<AttachmentPreviewDialog open onOpenChange={vi.fn()} attachment={attachment("application/pdf")} ownerType="INCOMING" ownerSlug="inc-1" />, { wrapper });

    await screen.findByTitle("Pratinjau Surat Jalan SJ-001");
    fireEvent.click(screen.getByRole("button", { name: "Unduh" }));
    await waitFor(() => expect(store.get(errorAtom).message).toBe("Akses ditolak"));
  });

  it("disables Coba Lagi while the download mutation is pending", async () => {
    vi.mocked(attachmentService.download)
      .mockRejectedValueOnce(new ApiClientError(403, "Akses ditolak"))
      .mockReturnValueOnce(new Promise(() => undefined));
    const { wrapper } = setupQueryClient();
    render(<AttachmentPreviewDialog open onOpenChange={vi.fn()} attachment={attachment("application/pdf")} ownerType="INCOMING" ownerSlug="inc-1" />, { wrapper });
    expect(await screen.findByText("Lampiran gagal dimuat. Coba lagi.")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Unduh" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Coba Lagi" }).hasAttribute("disabled")).toBe(true));
  });
});
