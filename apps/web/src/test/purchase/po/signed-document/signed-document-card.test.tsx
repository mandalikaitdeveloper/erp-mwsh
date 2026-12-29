// @vitest-environment jsdom
// PU3 T49: the section "Dokumen PO TTD CSCO" (BR4, BR8). AC1: "Ada" with the name, "Awal" for Rev 0, the uploader, the time. AC12: "Belum ada", no blocker.
import { beforeEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { ResponsePurchaseOrderActiveSignedDocumentDTO } from "@erp/shared/purchase/po/signed-document/signed-document.schema";

const view = vi.fn();
const panelOpen = vi.fn();
vi.mock("@/features/purchase/po/signed-document/use.signed-document", () => ({
    useActionSignedDocumentView: () => ({ view, isPending: false }),
}));
vi.mock("@/features/purchase/po/signed-document/components/signed-document-history-panel", () => ({
    SignedDocumentHistoryPanel: ({ open }: { open: boolean }) => { panelOpen(open); return open ? <div>panel terbuka</div> : null; },
}));

import { SignedDocumentCard } from "@/features/purchase/po/signed-document/components/signed-document-card";

const document = (over: Partial<ResponsePurchaseOrderActiveSignedDocumentDTO> = {}): ResponsePurchaseOrderActiveSignedDocumentDTO => ({
    slug: "doc-0",
    revision_no: 0,
    original_name: "po-signed.pdf",
    mime_type: "application/pdf",
    size_bytes: 2_000_000,
    uploaded_by: "budi@example.test",
    uploaded_by_name: "Budi",
    uploaded_at: new Date("2026-12-29T08:02:00.000Z"),
    ...over,
});

beforeEach(() => {
    view.mockReset();
    panelOpen.mockReset();
});

describe("SignedDocumentCard", () => {
    test("AC1: shows 'Ada', the name, 'Awal' for Rev 0, the uploader, and the time", () => {
        render(<SignedDocumentCard poSlug="po-a" document={document()} />);
        expect(screen.getByRole("heading", { name: "Dokumen PO TTD CSCO" })).toBeTruthy();
        expect(screen.getByText("Ada")).toBeTruthy();
        const text = document_text();
        expect(text).toContain("po-signed.pdf");
        expect(text).toContain("Awal");
        expect(text).not.toContain("Rev 0");
        expect(text).toContain("Budi");
        expect(text).toContain("29 Des 2026");
        expect(screen.queryByText("Belum ada")).toBeNull();
    });

    test("a later revision shows 'Rev n'", () => {
        render(<SignedDocumentCard poSlug="po-a" document={document({ revision_no: 2, original_name: "po-signed-rev2.pdf" })} />);
        expect(document_text()).toContain("Rev 2");
        expect(document_text()).not.toContain("Awal");
    });

    test("without a uploader name the card shows the uploader id", () => {
        render(<SignedDocumentCard poSlug="po-a" document={document({ uploaded_by_name: null })} />);
        expect(document_text()).toContain("budi@example.test");
    });

    test("'Lihat' asks the view action for the document in the click", () => {
        render(<SignedDocumentCard poSlug="po-a" document={document()} />);
        fireEvent.click(screen.getByRole("button", { name: "Lihat" }));
        expect(view.mock.calls).toEqual([["doc-0"]]);
    });

    test("'Riwayat Dokumen' opens the panel", () => {
        render(<SignedDocumentCard poSlug="po-a" document={document()} />);
        expect(screen.queryByText("panel terbuka")).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: "Riwayat Dokumen" }));
        expect(screen.getByText("panel terbuka")).toBeTruthy();
    });

    test("AC12: no document shows a muted 'Belum ada', the plain text, and no blocker or Lihat", () => {
        render(<SignedDocumentCard poSlug="po-a" document={null} />);
        const pill = screen.getByText("Belum ada");
        expect(pill.className).toContain("text-muted-foreground");
        expect(screen.getByText("Dokumen PO TTD CSCO belum diunggah")).toBeTruthy();
        expect(screen.queryByText("Ada")).toBeNull();
        expect(screen.queryByRole("button", { name: "Lihat" })).toBeNull();
        expect(screen.queryByRole("alert")).toBeNull();
    });

    test("an old server without the key reads as 'Belum ada'", () => {
        render(<SignedDocumentCard poSlug="po-a" document={undefined} />);
        expect(screen.getByText("Belum ada")).toBeTruthy();
    });

    test("loading shows a Skeleton and no status", () => {
        const { container } = render(<SignedDocumentCard poSlug="po-a" document={null} isLoading />);
        expect(container.querySelector("[data-slot='skeleton']")).not.toBeNull();
        expect(screen.queryByText("Belum ada")).toBeNull();
    });

    test("an error shows an Alert with 'Coba Lagi'", () => {
        const retry = vi.fn();
        render(<SignedDocumentCard poSlug="po-a" document={null} errorMessage="Dokumen tidak dapat dimuat" onRetry={retry} />);
        expect(screen.getByRole("alert").textContent).toContain("Dokumen tidak dapat dimuat");
        fireEvent.click(screen.getByRole("button", { name: "Coba Lagi" }));
        expect(retry).toHaveBeenCalledTimes(1);
    });
});

function document_text(): string {
    return screen.getByRole("heading", { name: "Dokumen PO TTD CSCO" }).closest("[data-slot='card']")!.textContent ?? "";
}
