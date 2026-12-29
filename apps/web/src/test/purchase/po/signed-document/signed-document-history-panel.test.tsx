// @vitest-environment jsdom
// PU3 T49: the side panel "Riwayat Dokumen" (BR4, AC7). D1 is active at Rev 1 and D0 stays readable at Rev 0, with the source texts.
import { beforeEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import type { ResponsePurchaseOrderSignedDocumentDTO } from "@erp/shared/purchase/po/signed-document/signed-document.schema";

const view = vi.fn();
const refetch = vi.fn();
type Query = { isPending: boolean; isError: boolean; data?: { items: ResponsePurchaseOrderSignedDocumentDTO[] }; error?: Error; refetch: () => void };
let query: Query;
const useSignedDocuments = vi.fn((..._args: unknown[]) => query);
vi.mock("@/features/purchase/po/signed-document/use.signed-document", () => ({
    useSignedDocuments: (...args: unknown[]) => useSignedDocuments(...args),
    useActionSignedDocumentView: () => ({ view, isPending: false }),
}));

import { SignedDocumentHistoryPanel } from "@/features/purchase/po/signed-document/components/signed-document-history-panel";

const row = (over: Partial<ResponsePurchaseOrderSignedDocumentDTO>): ResponsePurchaseOrderSignedDocumentDTO => ({
    slug: "doc-1",
    revision_no: 1,
    original_name: "po-signed-rev1.pdf",
    mime_type: "application/pdf",
    size_bytes: 2_097_152,
    uploaded_by: "andi@example.test",
    uploaded_by_name: "Andi",
    uploaded_at: new Date("2026-12-30T08:02:00.000Z"),
    source: "REVISION",
    is_active: true,
    ...over,
});
const D1 = row({});
const D0 = row({ slug: "doc-0", revision_no: 0, original_name: "po-signed.pdf", uploaded_by_name: "Budi", source: "APPROVE", is_active: false, uploaded_at: new Date("2026-12-29T08:02:00.000Z") });

const renderPanel = (open = true) => render(<SignedDocumentHistoryPanel poSlug="po-a" open={open} onOpenChange={vi.fn()} />);

beforeEach(() => {
    view.mockReset();
    refetch.mockReset();
    useSignedDocuments.mockClear();
    query = { isPending: false, isError: false, data: { items: [D1, D0] }, refetch };
});

describe("SignedDocumentHistoryPanel", () => {
    test("AC7: lists D1 'Aktif' at Rev 1 and D0 at Rev 0 with the source texts, newest first", () => {
        renderPanel();
        const rows = screen.getAllByRole("listitem");
        expect(rows).toHaveLength(2);
        expect(rows[0]!.textContent).toContain("po-signed-rev1.pdf");
        expect(rows[0]!.textContent).toContain("Aktif");
        expect(rows[0]!.textContent).toContain("Rev 1");
        expect(rows[0]!.textContent).toContain("Revisi");
        expect(rows[0]!.textContent).toContain("Andi");
        expect(rows[0]!.textContent).toContain("2 MB");
        expect(rows[1]!.textContent).toContain("po-signed.pdf");
        expect(rows[1]!.textContent).not.toContain("Aktif");
        expect(rows[1]!.textContent).toContain("Rev 0");
        expect(rows[1]!.textContent).toContain("Persetujuan PO");
        expect(rows[1]!.textContent).toContain("Budi");
    });

    test.each([
        ["APPROVE", "Persetujuan PO"],
        ["PUBLISH", "Penerbitan langsung"],
        ["REVISION", "Revisi"],
        ["SPLIT_ORIGIN", "Split A/B"],
        ["SPLIT_CHILD", "Split A/B"],
    ] as const)("source %s reads '%s'", (source, text) => {
        query = { ...query, data: { items: [row({ source })] } };
        renderPanel();
        expect(within(screen.getByRole("listitem")).getByText(text)).toBeTruthy();
    });

    test("'Lihat' of a row asks the view action for that document", () => {
        renderPanel();
        const rows = screen.getAllByRole("listitem");
        fireEvent.click(within(rows[1]!).getByRole("button", { name: "Lihat" }));
        expect(view.mock.calls).toEqual([["doc-0"]]);
    });

    test("reads only while the panel is open", () => {
        renderPanel(false);
        expect(useSignedDocuments.mock.calls.at(-1)).toEqual(["po-a", false]);
        renderPanel(true);
        expect(useSignedDocuments.mock.calls.at(-1)).toEqual(["po-a", true]);
    });

    test("loading shows Skeleton rows and no list", () => {
        query = { isPending: true, isError: false, refetch };
        renderPanel();
        expect(document.querySelector("[data-slot='skeleton']")).not.toBeNull();
        expect(screen.queryAllByRole("listitem")).toHaveLength(0);
    });

    test("an error shows an Alert with 'Coba Lagi'", () => {
        query = { isPending: false, isError: true, error: new Error("boom"), refetch };
        renderPanel();
        expect(screen.getByRole("alert").textContent).toContain("Riwayat dokumen tidak dapat dimuat");
        fireEvent.click(screen.getByRole("button", { name: "Coba Lagi" }));
        expect(refetch).toHaveBeenCalledTimes(1);
    });

    test("an empty list shows the plain text", () => {
        query = { ...query, data: { items: [] } };
        renderPanel();
        expect(screen.getByText("Belum ada dokumen")).toBeTruthy();
    });
});
