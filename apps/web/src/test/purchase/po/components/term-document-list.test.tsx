// @vitest-environment jsdom
import { afterEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { TermDocumentList } from "@/features/purchase/po/components/term-documents/term-document-list";

const setAtomMock = vi.fn();
vi.mock("jotai", async (importOriginal) => {
  const actual = await importOriginal<typeof import("jotai")>();
  return { ...actual, useSetAtom: () => setAtomMock };
});
vi.mock("@/features/auth/use.permissions", () => ({
  usePermissions: () => ({ has: () => true, hasAny: () => true, hasAll: () => true }),
}));
const downloadMock = vi.fn();
vi.mock("@/features/purchase/po/use.po", () => ({
  useActionPurchaseOrderTermDocument: () => ({ download: { mutate: downloadMock, isPending: false }, remove: { mutate: vi.fn(), isPending: false } }),
}));

const doc = {
  slug: "potd-1", term_slug: "term-a", document_type: "SUPPLIER_INVOICE" as const, title: "INV-1",
  original_name: "inv.pdf", mime_type: "application/pdf" as const, size_bytes: 2048, uploaded_by: "u@x.id",
  created_at: new Date("2026-10-14T03:00:00.000Z"),
};

afterEach(() => { vi.restoreAllMocks(); downloadMock.mockReset(); setAtomMock.mockReset(); });

describe("TermDocumentList open", () => {
  test("does not call the API and reports a message when the browser blocks the new tab", () => {
    vi.spyOn(window, "open").mockReturnValue(null);
    render(<TermDocumentList poSlug="po-a" termSlug="term-a" documents={[doc]} canDelete={false} documentPermission="purchase:po:local:document" />);
    fireEvent.click(screen.getByRole("button", { name: "Lihat" }));
    expect(downloadMock).not.toHaveBeenCalled();
    expect(setAtomMock).toHaveBeenCalledWith({ message: "Browser memblokir jendela baru. Izinkan pop-up untuk membuka dokumen." });
  });

  test("requests the presigned URL when the tab opens", () => {
    const tab = { opener: undefined as unknown, location: { href: "" }, close: vi.fn() };
    vi.spyOn(window, "open").mockReturnValue(tab as unknown as Window);
    render(<TermDocumentList poSlug="po-a" termSlug="term-a" documents={[doc]} canDelete={false} documentPermission="purchase:po:local:document" />);
    fireEvent.click(screen.getByRole("button", { name: "Lihat" }));
    expect(downloadMock).toHaveBeenCalledWith({ slug: "po-a", termSlug: "term-a", documentSlug: "potd-1" }, expect.anything());
    expect(tab.opener).toBeNull();
  });

  test("explains that a deleted term document remains in the PO history", () => {
    render(<TermDocumentList poSlug="po-a" termSlug="term-a" documents={[doc]} canDelete documentPermission="purchase:po:local:document" />);
    fireEvent.click(screen.getByRole("button", { name: "Hapus dokumen INV-1" }));
    expect(screen.getByText('"INV-1" disembunyikan dari termin; catatannya disimpan di riwayat PO.')).toBeDefined();
  });
});
