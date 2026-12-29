// @vitest-environment jsdom
import { afterEach, describe, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import type { ResponsePurchaseOrderBulkSubmitDTO } from "@erp/shared/purchase/po/po-draft.schema";

vi.mock("@tanstack/react-router", () => ({ Link: ({ children, to, params }: { children?: ReactNode; to?: string; params?: { slug: string } }) => <a data-to={to} data-slug={params?.slug}>{children}</a> }));

import { PurchaseOrderBulkResultDialog } from "@/features/purchase/po/components/po-bulk-result-dialog";

afterEach(cleanup);

type Result = ResponsePurchaseOrderBulkSubmitDTO["results"][number];
const row = (over: Partial<Result> & Pick<Result, "slug">): Result => ({
    po_number: null, outcome: "FAILED", status: "DRAFT", code: "PO_INCOMPLETE", missing: [], message: null, ...over,
});
const response = (results: Result[]): ResponsePurchaseOrderBulkSubmitDTO => ({
    results,
    submitted_count: results.filter((item) => item.outcome === "SUBMITTED").length,
    published_count: results.filter((item) => item.outcome === "PUBLISHED").length,
    failed_count: results.filter((item) => item.outcome === "FAILED").length,
    replayed: false,
});
const renderResult = (data: ResponsePurchaseOrderBulkSubmitDTO, onClose = vi.fn()) => {
    render(<PurchaseOrderBulkResultDialog open response={data} onClose={onClose} />);
    return onClose;
};

describe("Hasil Ajukan Persetujuan (AC14)", () => {
    test("the title and the summary of passed and failed counts", () => {
        renderResult(response([
            row({ slug: "a", outcome: "SUBMITTED", code: null }), row({ slug: "b", outcome: "SUBMITTED", code: null }), row({ slug: "c", outcome: "SUBMITTED", code: null }),
            row({ slug: "d", missing: ["expected_delivery_date"] }), row({ slug: "e", missing: ["vat"] }),
        ]));
        expect(screen.getByRole("dialog", { name: "Hasil Ajukan Persetujuan" })).toBeDefined();
        expect(screen.getByText("3 PO diajukan. 2 PO tidak diajukan.")).toBeDefined();
    });

    test("the summary names published PO when the approval setting is off", () => {
        renderResult(response([row({ slug: "a", outcome: "PUBLISHED", code: null, po_number: "PO-001" }), row({ slug: "b" })]));
        expect(screen.getByText("1 PO terbit. 1 PO tidak diajukan.")).toBeDefined();
    });

    test("lists only the failed PO, each with its number or slug and a link to the detail", () => {
        renderResult(response([
            row({ slug: "ok-1", outcome: "SUBMITTED", code: null }),
            row({ slug: "bad-1", po_number: "PO-260001", missing: ["expected_delivery_date"] }),
            row({ slug: "bad-2", missing: ["vat"] }),
        ]));
        const table = screen.getByRole("table");
        expect(within(table).queryByText("ok-1")).toBeNull();
        expect(within(table).getByText("PO-260001")).toBeDefined();
        expect(within(table).getByText("bad-2")).toBeDefined();
        // The Link mock renders an anchor without href, so it has no link role.
        const links = Array.from(table.querySelectorAll("a[data-slug]"));
        expect(links.map((link) => link.getAttribute("data-slug"))).toEqual(["bad-1", "bad-2"]);
        expect(links.every((link) => link.getAttribute("data-to") === "/purchase/po/$slug")).toBe(true);
    });

    test("PO_INCOMPLETE shows the cause text of each missing key, once", () => {
        renderResult(response([row({ slug: "bad", missing: ["expected_delivery_date", "vat", "vat"] })]));
        const cell = screen.getByText("bad").closest("tr")!;
        expect(within(cell).getByText(/PO belum lengkap/)).toBeDefined();
        expect(within(cell).getAllByRole("listitem").length).toBe(2);
    });

    test.each([
        ["NOT_FOUND", "PO tidak ditemukan"],
        ["FORBIDDEN", "Anda tidak punya akses mengajukan PO ini"],
        ["STALE_PURCHASE_ORDER_VERSION", "PO berubah setelah dipilih. Muat ulang daftar lalu ajukan lagi"],
        ["PURCHASE_ORDER_INVALID_STATUS", "Status PO bukan Draft lagi"],
        ["STALE_PURCHASE_APPROVAL_POLICY_REVISION", "Pengaturan persetujuan PO berubah. Ajukan lagi"],
        ["IDEMPOTENCY_CONFLICT", "Kunci permintaan sudah dipakai oleh isi lain. Ajukan lagi"],
    ] as const)("the code %s shows its cause text", (code, text) => {
        renderResult(response([row({ slug: "bad", code })]));
        expect(screen.getByText(text)).toBeDefined();
    });

    test("SUBMIT_REJECTED shows the message of the row as the cause text", () => {
        renderResult(response([row({ slug: "bad", code: "SUBMIT_REJECTED", message: "Supplier tidak aktif" })]));
        expect(screen.getByText("Supplier tidak aktif")).toBeDefined();
    });

    test("SUBMIT_REJECTED without a message still shows a cause", () => {
        renderResult(response([row({ slug: "bad", code: "SUBMIT_REJECTED", message: null })]));
        expect(screen.getByText("PO ditolak saat diajukan")).toBeDefined();
    });

    test("Tutup closes the dialog", () => {
        const onClose = renderResult(response([row({ slug: "bad" })]));
        fireEvent.click(screen.getAllByRole("button", { name: "Tutup" })[0]!);
        expect(onClose).toHaveBeenCalledTimes(1);
    });
});

describe("PO_INCOMPLETE uses the blocker texts of the detail (ui.md → Hasil dialog)", () => {
    test("a missing key with a blocker cause shows the cause text; a key without one keeps its own text", () => {
        renderResult(response([row({ slug: "bad", missing: ["expected_delivery_date", "payment_terms", "vat"] })]));
        const cell = screen.getByText("bad").closest("tr")!;
        expect(within(cell).getByText("ETA belum diisi")).toBeDefined();
        expect(within(cell).getByText("Termin pembayaran kosong atau tidak sama dengan total supplier")).toBeDefined();
        expect(within(cell).getByText("Pilih biaya PPN atau aktifkan Non-PPN")).toBeDefined();
        expect(within(cell).queryByText("Tanggal kirim wajib diisi")).toBeNull();
    });
});

// PU3 T51 (BR6, ui.md U17): with the approval setting off, a bulk request carries no document, so each failed draft names the single path.
describe("setting off: each result row shows the single-publish hint (BR6)", () => {
    const HINT = "Terbitkan satu per satu dengan Dokumen PO TTD CSCO";
    const rejected = (slug: string) => row({ slug, code: "SUBMIT_REJECTED", message: "Dokumen PO TTD CSCO wajib dilampirkan" });

    test("each rejected row reads the hint when the setting is off", () => {
        render(<PurchaseOrderBulkResultDialog open approvalEnabled={false} response={response([rejected("a"), rejected("b")])} onClose={vi.fn()} />);
        expect(screen.getAllByText(HINT)).toHaveLength(2);
        expect(screen.queryByText("Dokumen PO TTD CSCO wajib dilampirkan")).toBeNull();
    });

    test("a row with another cause keeps its own text when the setting is off", () => {
        render(<PurchaseOrderBulkResultDialog open approvalEnabled={false} response={response([row({ slug: "n", code: "NOT_FOUND" })])} onClose={vi.fn()} />);
        expect(screen.getByText("PO tidak ditemukan")).toBeDefined();
        expect(screen.queryByText(HINT)).toBeNull();
    });

    test("with the setting on, a rejected row keeps the message of the server", () => {
        render(<PurchaseOrderBulkResultDialog open approvalEnabled response={response([rejected("a")])} onClose={vi.fn()} />);
        expect(screen.getByText("Dokumen PO TTD CSCO wajib dilampirkan")).toBeDefined();
        expect(screen.queryByText(HINT)).toBeNull();
    });
});
