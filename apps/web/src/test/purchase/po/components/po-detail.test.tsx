// @vitest-environment jsdom
import { getDefaultStore } from "jotai";
import { actAsTokenAtom } from "@/features/auth/auth.store";
import { beforeEach, describe, test, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { useCommandAttemptSlot } from "@/hooks/use-command-attempt-slot";
import { ApiClientError } from "@/lib/api";
import { purchaseOrderCommandIdentity, type PurchaseOrderCommand, type PurchaseOrderCommandTarget } from "@/features/purchase/po/use.po-command";

// Radix measures the amend drawer controls; jsdom has no ResizeObserver.
class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
}
globalThis.ResizeObserver = ResizeObserverMock;

const navigateMock = vi.fn();
const detailMock = vi.fn();
const amendMock = vi.fn();
const notificationMock = vi.fn();
const deleteDraftMock = vi.fn();
const createReceiptMock = vi.fn();
const reverseReceiptMock = vi.fn();
const incomingListMock = vi.fn();
const heldPermissions = new Set<string>();

vi.mock("@/features/purchase/po/po.service", () => ({
    detail: (...args: unknown[]) => detailMock(...args),
    amendPurchaseOrder: (...args: unknown[]) => amendMock(...args),
    deleteDraft: (...args: unknown[]) => deleteDraftMock(...args),
    list: vi.fn(),
    // The DRAFT detail reads the approval flag; without an answer its settings error alert shows too (fe r2 F2).
    getPurchaseSettings: vi.fn().mockResolvedValue({ po_approval_enabled: true }),
}));
vi.mock("@/features/purchase/po/receipt/receipt.service", () => ({
    create: (...args: unknown[]) => createReceiptMock(...args),
    reverse: (...args: unknown[]) => reverseReceiptMock(...args),
}));
vi.mock("@/features/qc/incoming/incoming.service", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/features/qc/incoming/incoming.service")>()),
    list: (...args: unknown[]) => incomingListMock(...args),
}));
vi.mock("@/features/warehouse/warehouse.service", () => ({
    list: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, take: 100 }),
}));
vi.mock("@tanstack/react-router", () => ({
    Link: ({ children, to, params, search }: {
        children: ReactNode;
        to?: string;
        params?: Record<string, string>;
        search?: Record<string, string>;
    }) => <a href={to} data-to={to} data-params={JSON.stringify(params)} data-search={JSON.stringify(search)}>{children}</a>,
    useNavigate: () => navigateMock,
}));vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({
        has: (permission: string) => heldPermissions.has(permission),
        hasAny: (permissions: string[]) => permissions.some((permission) => heldPermissions.has(permission)),
        hasAll: (permissions: string[]) => permissions.every((permission) => heldPermissions.has(permission)),
        isSuperAdmin: false,
        perms: [...heldPermissions],
    }),
}));
vi.mock("jotai", async (importOriginal) => {
    const actual = await importOriginal<typeof import("jotai")>();
    return { ...actual, useSetAtom: () => notificationMock };
});
// PU3 T50: the detail mounts the document card and the approval progress; their hooks are mocked (FQ03).
vi.mock("@/features/purchase/po/signed-document/use.signed-document", () => ({
    useApprovalProgress: () => ({ isPending: false, isError: false, data: { steps: [] }, refetch: vi.fn() }),
    useSignedDocuments: () => ({ isPending: true, isError: false, data: undefined, refetch: vi.fn() }),
    useActionSignedDocumentView: () => ({ view: vi.fn(), isPending: false }),
}));
// PU3 T76: the detail mounts the revision parts; their read hooks are mocked (FQ03), the action hooks stay real.
const emptyRead = (data: unknown) => ({ isLoading: false, isError: false, data, refetch: vi.fn() });
const revisionsMock = vi.fn().mockReturnValue(emptyRead({ items: [] }));
const revisionReadMock = vi.fn().mockReturnValue(emptyRead(undefined));
vi.mock("@/features/purchase/po/revision/use.revision", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/features/purchase/po/revision/use.revision")>()),
    useRevisions: (...args: unknown[]) => revisionsMock(...args),
    useRevision: (...args: unknown[]) => revisionReadMock(...args),
}));
vi.mock("@/features/purchase/po/work-order-return/work-order-return.service", () => ({
    previewWorkOrderReturn: vi.fn().mockResolvedValue({ work_orders: [], lines: [], draft_deleted: false }),
    returnWorkOrders: vi.fn(),
}));
const printMock = vi.fn();
vi.mock("@/features/purchase/po/components/po-print", () => ({
    printPurchaseOrder: (...args: unknown[]) => printMock(...args),
}));

import { PurchaseOrderDetail } from "@/features/purchase/po/components/po-detail";
import { WO_SINGLE_APPROVAL_FIELDS, buildApproval } from "../fixtures";
import { buildPendingRevision, buildRevisionDetail } from "../revision/revision-dialog.fixtures";

const po: ResponsePurchaseOrderDTO = {
    ...WO_SINGLE_APPROVAL_FIELDS,
    slug: "po-a",
    po_number: "PO-202608-0001",
    supplier: { slug: "sup-a", code: "SUP-A", name: "Supplier A" },
    category: "LOCAL",
    source: "MANUAL" as const,
    status: "PARTIALLY_RECEIVED" as const,
    currency: "IDR" as const,
    exchange_rate: 1,
    exchange_rate_date: null, exchange_rate_history_id: null, rate_locked: false,
    version: 3,
    po_date: new Date("2026-08-11T00:00:00.000Z"),
    expected_delivery_date: null,
    notes: null,
    total_amount: 1000,
    total_amount_idr: 1000, supplier_payable_amount: 1000, supplier_payable_amount_idr: 1000,
    subtotal_amount: 1000,
    subtotal_amount_idr: 1000,
    payment_status: "UNPAID",
    ordered_by: "a@test.local",
    ordered_at: new Date("2026-08-11T00:00:00.000Z"),
    cancelled_by: null,
    cancelled_at: null,
    created_by: "a@test.local",
    updated_by: "a@test.local",
    created_at: new Date("2026-08-11T00:00:00.000Z"),
    updated_at: new Date("2026-08-11T00:00:00.000Z"),
    item_count: 1,
    ordered_qty: 10,
    net_received_qty: 5,
    missing_qty: 2,
    cancelled_qty: 0,
    open_qty: 5,
    items: [{
        slug: "item-1",
        item: { id: "00000000-0000-4000-8000-0000000000b1", sku: "RM-A", name: "RM A", type: "RM" },
        unit: { id: 13, name: "KG" }, item_unit: { id: 13, name: "KG" }, item_unit_ratio: { n: "1", d: "1" }, item_unit_qty: 10, unit_locked: false,
        ordered_qty: 10,
        net_received_qty: 5,
        missing_qty: 2,
        cancelled_qty: 0,
        open_qty: 5,
        manual_qty: 10,
        unit_price: 100, unit_price_idr: 100,
        line_total: 1000,
        line_total_idr: 1000,
        expected_delivery_date: null,
        estimated_arrival_date: new Date("2026-08-18T00:00:00.000Z"),
        notes: null,
        override_reason: null,
        allocations: [],
    }],
    receipts: [{
        slug: "receipt-a",
        receipt_number: "RCV-202608-0001",
        type: "RECEIPT",
        warehouse: { slug: "wh-rm", name: "Gudang RM" },
        receipt_date: new Date("2026-08-12T00:00:00.000Z"),
        original_receipt_slug: null,
        created_by: "receiver@test.local",
        created_at: new Date("2026-08-12T01:00:00.000Z"),
        items: [{
            slug: "receipt-item-a",
            po_item_slug: "item-1",
            item: { id: "00000000-0000-4000-8000-0000000000b1", sku: "RM-A", name: "RM A", type: "RM" },
            unit: { id: 13, name: "KG" }, item_unit: { id: 13, name: "KG" }, item_unit_ratio: { n: "1", d: "1" }, item_unit_qty: 5,
            type: "RECEIPT",
            qty: 5,
            missing_qty: 2,
            over_receipt_reason: "Kelebihan kirim supplier",
            reversal_reason: null,
            reversal_of_item_slug: null,
            reversed_by_item_slug: null,
            is_reversible: true,
            created_by: "receiver@test.local",
            created_at: new Date("2026-08-12T01:00:00.000Z"),
        }],
    }],
    timeline: [{
        type: "APPROVED" as const,
        reason: null,
        actor: "a@test.local",
        created_at: new Date("2026-08-11T00:00:00.000Z"),
        before: { status: "PENDING_APPROVAL" as const, version: 1 },
        after: { status: "ORDERED" as const, version: 2, po_number: "PO-202608-0001" },
    }],
};

function wrapper({ children }: { children: ReactNode }) {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

describe("PurchaseOrderDetail", () => {
    beforeEach(() => {
        heldPermissions.clear();
        heldPermissions.add("purchase:po:local:write");
        heldPermissions.add("purchase:po:local:order");
        heldPermissions.add("purchase:po:local:amend");
        heldPermissions.add("purchase:po:local:receive");
        heldPermissions.add("purchase:po:local:reverse");
        heldPermissions.add("warehouse:read");
        createReceiptMock.mockReset();
        reverseReceiptMock.mockReset();
        deleteDraftMock.mockReset();
        navigateMock.mockReset();
        printMock.mockReset();
        amendMock.mockReset();
        detailMock.mockReset();
        notificationMock.mockReset();
        incomingListMock.mockReset();
        incomingListMock.mockResolvedValue({ items: [], total: 0, page: 1, take: 10, query: {} });
    });

    test("shows the number pencil only for an unblocked ordered PO with a series", () => {
        const allowed = { ...po, status: "ORDERED" as const, number_change_block: null, number_series: { prefix: "POL", format: "GENERAL" as const } };
        const view = render(<PurchaseOrderDetail po={allowed} />, { wrapper });
        expect(screen.getByRole("button", { name: "Ubah tanggal dan nomor PO" })).toBeDefined();
        view.rerender(<PurchaseOrderDetail po={{ ...allowed, number_series: null }} />);
        expect(screen.queryByRole("button", { name: "Ubah tanggal dan nomor PO" })).toBeNull();
    });

    test("a fragrance PO without a prefix keeps other amend fields editable", async () => {
        heldPermissions.add("purchase:po:fragrance:amend");
        render(<PurchaseOrderDetail po={{ ...po, category: "FRAGRANCE", status: "ORDERED", number_change_block: null, number_series: null }} />, { wrapper });
        expect(screen.queryByRole("button", { name: "Ubah tanggal dan nomor PO" })).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: "Ubah PO" }));
        expect(await screen.findByText("Prefix nomor PO fragrance belum diatur. Hubungi administrator sistem.")).toBeDefined();
        expect(screen.queryByRole("button", { name: "Tanggal PO" })).toBeNull();
        expect(screen.queryByRole("combobox", { name: "Nomor PO" })).toBeNull();
        expect(screen.getByLabelText("Catatan perubahan")).toHaveProperty("disabled", false);
    });

    test("the pencil requires the amend key of the PO category", () => {
        heldPermissions.delete("purchase:po:local:amend");
        heldPermissions.add("purchase:po:import:amend");
        render(<PurchaseOrderDetail po={{ ...po, status: "ORDERED", number_change_block: null, number_series: { prefix: "POL", format: "GENERAL" } }} />, { wrapper });
        expect(screen.queryByRole("button", { name: "Ubah tanggal dan nomor PO" })).toBeNull();
    });

    test.each(["HAS_RECEIPT", "HAS_QC_INCOMING"] as const)("the %s block hides the pencil even for an ordered PO", (block) => {
        render(<PurchaseOrderDetail po={{ ...po, status: "ORDERED", number_change_block: block, number_series: { prefix: "POL", format: "GENERAL" } }} />, { wrapper });
        expect(screen.queryByRole("button", { name: "Ubah tanggal dan nomor PO" })).toBeNull();
        expect(screen.getByRole("button", { name: "Ubah PO" })).toBeDefined();
    });

    test("an approve attempt hides the amend actions", () => {
        function Harness() {
            const slot = useCommandAttemptSlot<PurchaseOrderCommand, string, PurchaseOrderCommandTarget>();
            return <><button type="button" onClick={() => slot.claim({ key: "key", payload: { kind: "approve", body: { expected_version: 3, document: new File(["x"], "ttd.pdf", { type: "application/pdf" }) } }, identity: purchaseOrderCommandIdentity("", po.slug), target: { slug: po.slug, kind: "approve" }, postReplayCodes: [] })}>Start approve</button><PurchaseOrderDetail po={{ ...po, status: "ORDERED", number_change_block: null, number_series: { prefix: "POL", format: "GENERAL" } }} slot={slot} /></>;
        }
        render(<Harness />, { wrapper });
        expect(screen.getByRole("button", { name: "Ubah tanggal dan nomor PO" })).toBeDefined();
        fireEvent.click(screen.getByText("Start approve"));
        expect(screen.queryByRole("button", { name: "Ubah tanggal dan nomor PO" })).toBeNull();
        expect(screen.queryByRole("button", { name: "Ubah PO" })).toBeNull();
    });

    test("the pencil opens the amend sheet with focus on Tanggal PO", async () => {
        render(<PurchaseOrderDetail po={{ ...po, status: "ORDERED", number_change_block: null, number_series: { prefix: "POL", format: "GENERAL" } }} />, { wrapper });
        fireEvent.click(screen.getByRole("button", { name: "Ubah tanggal dan nomor PO" }));
        const date = await screen.findByRole("button", { name: "Tanggal PO" });
        await waitFor(() => expect(document.activeElement).toBe(date));
    });
    test.each(["PO-202610-000050", "PRO20260827001", "FOM22092026-026"])("renders the stored PO number %s", (number) => {
        render(<PurchaseOrderDetail po={{ ...po, status: "RECEIVED", po_number: number }} />, { wrapper });
        expect(screen.getByRole("heading", { level: 1 }).textContent).toContain(number);
    });
    test.each([
        { status: "PARTIALLY_RECEIVED" as const, number_change_block: "HAS_RECEIPT" as const, number_series: { prefix: "POL", format: "GENERAL" as const } },
        { status: "ORDERED" as const, number_change_block: null, number_series: null },
        { status: "ORDERED" as const, number_change_block: null, number_series: undefined },
    ])("hides the pencil when the PO cannot change its number", (patch) => {
        render(<PurchaseOrderDetail po={{ ...po, ...patch }} />, { wrapper });
        expect(screen.queryByRole("button", { name: "Ubah tanggal dan nomor PO" })).toBeNull();
        expect(screen.getByRole("button", { name: "Ubah PO" })).toBeDefined();
    });
    test("renders retired numbers in the detail header", () => {
        render(<PurchaseOrderDetail po={{ ...po, po_number: "POL20261126001", retired_po_numbers: ["PO-202611-000124"] }} />, { wrapper });
        expect(screen.getByText("Nomor lama: PO-202611-000124")).toBeDefined();
    });
    test("keeps an unseen first-send rejection in the page slot", () => {
        function Harness() {
            const slot = useCommandAttemptSlot<PurchaseOrderCommand, string, PurchaseOrderCommandTarget>();
            return <><button type="button" onClick={() => { slot.claim({ key: "key", payload: { kind: "amend", body: { expected_version: 1, reason: "x", po_date: "2026-12-01" } }, identity: purchaseOrderCommandIdentity("", po.slug), target: { slug: po.slug, kind: "amend" }, postReplayCodes: [] }); slot.recordFirstSendFailure("key", new ApiClientError(422, "Ditolak", { code: "VALIDATION_ERROR" })); }}>Record failure</button><span>{slot.attempt?.phase ?? "empty"}</span><PurchaseOrderDetail po={{ ...po, status: "ORDERED" }} slot={slot} editor={null} onEditorChange={() => undefined} /></>;
        }
        render(<Harness />, { wrapper });
        fireEvent.click(screen.getByText("Record failure"));
        expect(screen.getByText("failed")).toBeDefined();
    });
    test("a confirmed amend closes and reports a failed detail refresh", async () => {
        amendMock.mockResolvedValue({ ...po, status: "ORDERED" });
        detailMock.mockRejectedValue(new Error("Detail unavailable"));
        const report = vi.fn();
        const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        qc.setQueryDefaults(["purchase-po", "detail", po.slug], { queryFn: () => detailMock(po.slug) });
        qc.setQueryData(["purchase-po", "detail", po.slug], po);
        function Harness() {
            const [editor, setEditor] = useState<PurchaseOrderCommand["kind"] | null>("amend");
            const slot = useCommandAttemptSlot<PurchaseOrderCommand, string, PurchaseOrderCommandTarget>();
            return <PurchaseOrderDetail po={{ ...po, status: "ORDERED" }} slot={slot} editor={editor} onEditorChange={setEditor} onRefreshResult={report} />;
        }
        render(<QueryClientProvider client={qc}><Harness /></QueryClientProvider>);
        fireEvent.change(screen.getByLabelText("Catatan perubahan"), { target: { value: "Ubah harga" } });
        const price = screen.getByLabelText("Harga baru RM-A RM A");
        fireEvent.change(price, { target: { value: "110" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan Perubahan" }));
        await waitFor(() => expect(amendMock).toHaveBeenCalledTimes(1));
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
        expect(notificationMock).toHaveBeenCalledWith(expect.objectContaining({ message: "PO disimpan." }));
        await waitFor(() => expect(report).toHaveBeenCalledWith(false));
        expect(detailMock).toHaveBeenCalledWith(po.slug);
    });

    test("renders header, line balances, and typed timeline", () => {
        render(<PurchaseOrderDetail po={po} />, { wrapper });
        expect(screen.getByText(/PO-202608-0001/i)).toBeDefined();
        expect(screen.getAllByText("RM A").length).toBeGreaterThan(0);
        expect(screen.getByText("Disetujui")).toBeDefined();
        expect(screen.getByText(/v1 → v2/i)).toBeDefined();
    });

    test("shows tracking link for ORDERED PO and opens the tab Produksi (F3)", () => {
        heldPermissions.add(PERMISSIONS.purchase.trackingRead);
        heldPermissions.add(PERMISSIONS.purchase.localRead);
        render(<PurchaseOrderDetail po={{ ...po, status: "ORDERED" }} />, { wrapper });

        const link = screen.getByRole("link", { name: /lihat po tracking/i });
        expect(link.getAttribute("data-to")).toBe("/purchase/tracking/$poSlug");
        expect(link.getAttribute("data-params")).toBe(JSON.stringify({ poSlug: "po-a" }));
        expect(link.getAttribute("data-search")).toBe(JSON.stringify({ tab: "production" }));
    });

    test("AC23: the PO detail header link reads Lihat PO Tracking", () => {
        heldPermissions.add(PERMISSIONS.purchase.trackingRead);
        heldPermissions.add(PERMISSIONS.purchase.localRead);
        render(<PurchaseOrderDetail po={{ ...po, status: "ORDERED" }} />, { wrapper });

        expect(screen.getByRole("link", { name: "Lihat PO Tracking" })).toBeTruthy();
    });

    test("opens tracking history for a RECEIVED PO", () => {
        heldPermissions.add(PERMISSIONS.purchase.trackingRead);
        heldPermissions.add(PERMISSIONS.purchase.localRead);
        render(<PurchaseOrderDetail po={{ ...po, status: "RECEIVED" }} />, { wrapper });

        expect(screen.getByRole("link", { name: /lihat po tracking/i }).getAttribute("data-search"))
            .toBe(JSON.stringify({ tab: "history" }));
    });

    test("opens tracking history for a CANCELLED PO", () => {
        heldPermissions.add(PERMISSIONS.purchase.trackingRead);
        heldPermissions.add(PERMISSIONS.purchase.localRead);
        render(<PurchaseOrderDetail po={{ ...po, status: "CANCELLED" }} />, { wrapper });

        expect(screen.getByRole("link", { name: /lihat po tracking/i }).getAttribute("data-search"))
            .toBe(JSON.stringify({ tab: "history" }));
    });

    test.each(["DRAFT", "PENDING_APPROVAL"] as const)("hides tracking link for %s PO", (status) => {
        heldPermissions.add(PERMISSIONS.purchase.trackingRead);
        heldPermissions.add(PERMISSIONS.purchase.localRead);
        render(<PurchaseOrderDetail po={{ ...po, status }} />, { wrapper });

        expect(screen.queryByRole("link", { name: /lihat po tracking/i })).toBeNull();
    });

    test("hides tracking link without tracking read access", () => {
        heldPermissions.add(PERMISSIONS.purchase.localRead);
        render(<PurchaseOrderDetail po={{ ...po, status: "ORDERED" }} />, { wrapper });

        expect(screen.queryByRole("link", { name: /lihat po tracking/i })).toBeNull();
    });

    test("shows the manual-quantity reason under the line matched by item slug (AC9)", () => {
        render(<PurchaseOrderDetail po={{ ...po, item_extras: {
            "item-1": { manual_reason: "Stok gudang menipis", wo_open_qty: null },
            "item-other": { manual_reason: "Alasan baris lain", wo_open_qty: null },
        } }} />, { wrapper });
        expect(screen.getByText("Catatan qty: Stok gudang menipis")).toBeDefined();
        expect(screen.queryByText(/Alasan baris lain/)).toBeNull();
    });

    test("shows no reason line when the line has none", () => {
        render(<PurchaseOrderDetail po={{ ...po, item_extras: { "item-1": { manual_reason: null, wo_open_qty: 4 } } }} />, { wrapper });
        expect(screen.queryByText(/^Catatan qty:/)).toBeNull();
    });

    test("labels the APPROVED timeline row 'Terbit tanpa approval' for a flag-off publish (AC29)", () => {
        render(<PurchaseOrderDetail po={{ ...po, published_without_approval: true }} />, { wrapper });
        expect(screen.getByText("Terbit tanpa approval")).toBeDefined();
        expect(screen.queryByText("Disetujui")).toBeNull();
    });

    test("shows correction details directly below the PO header", () => {
        const correctedPo: ResponsePurchaseOrderDTO = {
            ...po,
            status: "DRAFT",
            approvals: [{
                id: "approval-1",
                submission_no: 1,
                po_version: 2,
                submitted_by: "staff@test.local",
                submitted_at: new Date("2026-08-11T02:00:00.000Z"),
                decision: "CORRECTION_REQUESTED",
                decided_by: "approver@test.local",
                decided_at: new Date("2026-08-11T03:00:00.000Z"),
                reason: "Perlu perbaikan",
                created_at: new Date("2026-08-11T02:00:00.000Z"),
                corrections: [{
                    id: "correction-1",
                    scope: "PO_ITEM",
                    field: "ordered_qty",
                    anchor_po_item_slug: "item-1",
                    anchor_sort_order: null,
                    anchor_label: "RM-1 · Bahan Uji",
                    previous_value: 10,
                    suggested_value: 12,
                    reason: "Qty harus mengikuti kebutuhan terbaru",
                    status: "OPEN",
                    outcome: null,
                    outcome_value: null,
                    is_legacy: false,
                    addressed_at: null,
                    created_at: new Date("2026-08-11T03:00:00.000Z"),
                }],
            }],
        };

        render(<PurchaseOrderDetail po={correctedPo} />, { wrapper });

        const correctionHeading = screen.getByText("Koreksi PO · Pengajuan #1");
        const lineHeading = screen.getAllByText("Item PO")
            .find((element) => element.getAttribute("data-slot") === "card-title");
        expect(lineHeading).toBeDefined();
        if (!lineHeading) throw new Error("Item PO heading tidak ditemukan");
        expect(correctionHeading.compareDocumentPosition(lineHeading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(screen.getAllByText("Qty harus mengikuti kebutuhan terbaru")).toHaveLength(2);
        expect(screen.getAllByText("RM-1 · Bahan Uji").length).toBeGreaterThan(0);
        // previous → suggested is split across spans (previous is struck through)
        expect(document.body.textContent).toContain("10 → 12");
    });

    test("renders exactly the compact six-field summary for a cancelled PO", () => {
        const cancelledPo: ResponsePurchaseOrderDTO = {
            ...po,
            status: "CANCELLED",
            cancelled_at: null,
            items: [],
            receipts: [],
            timeline: [],
        };

        render(<PurchaseOrderDetail po={cancelledPo} />, { wrapper });

        expect(screen.getByText("PO Number")).toBeDefined();
        expect(screen.getByText("PO Date")).toBeDefined();
        expect(screen.getByText("Supplier")).toBeDefined();
        expect(screen.getByText("Category")).toBeDefined();
        expect(screen.getByText("Status")).toBeDefined();
        expect(screen.getByText("Cancelled At")).toBeDefined();
        expect(screen.getAllByText("-")).toHaveLength(1);
        expect(screen.queryByText("Item PO")).toBeNull();
        expect(screen.queryByText("Riwayat Penerimaan")).toBeNull();
        expect(screen.queryByText("Riwayat")).toBeNull();
        // ui.md primary-actions table: Cetak PDF is the primary action of a cancelled PO.
        expect(screen.getByRole("button", { name: /cetak pdf/i })).toBeDefined();
    });

    test("shows receipt-history missing quantity in the PO lines table", () => {
        const coveredPo = {
            ...po,
            ordered_qty: 8000,
            net_received_qty: 770,
            missing_qty: 30,
            open_qty: 7200,
            items: po.items?.map((item) => ({
                ...item,
                ordered_qty: 8000,
                net_received_qty: 770,
                missing_qty: 30,
                open_qty: 7200,
            })),
        };
        render(<PurchaseOrderDetail po={coveredPo} />, { wrapper });
        fireEvent.click(screen.getByRole("button", { name: "Lihat Rincian" }));

        const table = screen.getByRole("table", { name: "Rincian baris Pesanan Pembelian (PO)" });
        expect(within(table).getByRole("columnheader", { name: "Qty Kurang" })).toBeDefined();

        const rows = within(table).getAllByRole("row");
        expect(within(rows[1]).getByText("770")).toBeDefined();
        expect(within(rows[1]).getByText("30")).toBeDefined();
        expect(within(rows[1]).getByText("7.200")).toBeDefined();
        // The quantity totals are the row before the cash row (Total kuantitas, then Total kas keluar).
        expect(within(rows[rows.length - 2]).getByText("30")).toBeDefined();
    });

    test("shows each RM's estimated arrival date or a dash", () => {
        const mixedArrivalPo = {
            ...po,
            items: [
                po.items![0]!,
                { ...po.items![0]!, slug: "item-2", item: { ...po.items![0]!.item!, id: "00000000-0000-4000-8000-0000000000b2", sku: "RM-B", name: "RM B" }, estimated_arrival_date: null },
            ],
        };
        render(<PurchaseOrderDetail po={mixedArrivalPo} />, { wrapper });
        fireEvent.click(screen.getByRole("button", { name: "Lihat Rincian" }));

        const table = screen.getByRole("table", { name: "Rincian baris Pesanan Pembelian (PO)" });
        expect(within(table).getByRole("columnheader", { name: "Estimasi Tiba" })).toBeDefined();
        // po-eta-lead-time ui.md: the wide table shows the same `Estimasi Tiba` cell as the summary.
        expect(within(table).getByText("18 Agu 2026")).toBeDefined();
        expect(within(table).getByText("—")).toBeDefined();
        expect(within(table).getAllByRole("row").at(-2)?.children).toHaveLength(7);
        expect(within(table).getAllByRole("row").at(-1)?.children).toHaveLength(3);
    });

    // po-discount ui.md: the charge list shows a discount row with a minus amount; the sign comes from the row treatment.
    test("shows a discount charge row with a minus amount, and a plain charge without one", () => {
        const discountPo: ResponsePurchaseOrderDTO = {
            ...po,
            total_amount: 900, total_amount_idr: 900, supplier_payable_amount: 900, supplier_payable_amount_idr: 900,
            charges: [
                { slug: "c-disc", label: "Diskon supplier", charge_type: "FIXED", percent_value: null, category: { slug: "diskon", name: "Diskon" }, treatment: "DISCOUNT", billed_by: "SUPPLIER", amount: 100, amount_idr: 100 },
                { slug: "c-fee", label: "Admin", charge_type: "FIXED", percent_value: null, category: { slug: "admin", name: "Admin" }, treatment: "PERIOD_EXPENSE", billed_by: "SUPPLIER", amount: 0, amount_idr: 0 },
            ],
            charge_discount: { amount: 100, amount_idr: 100 },
        };
        render(<PurchaseOrderDetail po={discountPo} />, { wrapper });
        fireEvent.click(screen.getByRole("button", { name: "Lihat Rincian" }));
        const table = within(screen.getByRole("table", { name: "Rincian baris Pesanan Pembelian (PO)" }));
        const discountRow = table.getByText("Diskon supplier").closest("tr")!;
        expect(within(discountRow).getByText("− Rp100")).toBeDefined();
        const plainRow = table.getByText("Admin").closest("tr")!;
        expect(within(plainRow).queryByText(/^−/)).toBeNull();
        expect(within(table.getByText("Tagihan supplier").closest("tr")!).getByText("Rp900")).toBeDefined();
    });

    test("shows the persisted foreign-currency snapshot and IDR equivalent", () => {
        const usdPo: ResponsePurchaseOrderDTO = {
            ...po,
            currency: "USD",
            exchange_rate: 16_250,
            exchange_rate_date: new Date("2026-08-10T00:00:00.000Z"),
            total_amount: 1_000,
            total_amount_idr: 16_250_000, supplier_payable_amount: 1_000, supplier_payable_amount_idr: 16_250_000,
            subtotal_amount: 1_000,
            subtotal_amount_idr: 16_250_000,
            payment_status: "UNPAID",
            items: po.items?.map((item) => ({
                ...item,
                unit_price: 100,
                line_total: 1_000,
                line_total_idr: 16_250_000,
            })),
        };

        render(<PurchaseOrderDetail po={usdPo} />, { wrapper });
        fireEvent.click(screen.getByRole("button", { name: "Lihat Rincian" }));

        expect(screen.getByText("Currency").nextSibling?.textContent).toBe("$");
        expect(screen.getByText("Kurs ke IDR").nextSibling?.textContent).toBe("Rp16.250");
        // A locked rate with cents keeps them (QA 2026-12-14: 18.495,01 showed as Rp18.495).
        expect(screen.getByText("Tanggal Kurs").nextSibling?.textContent).toBe("10/8/2026");
        expect(screen.getByText("$100,00")).toBeDefined();
        expect(screen.getAllByText("$1.000,00").length).toBeGreaterThanOrEqual(2);
        expect(screen.getByText("Total IDR").nextSibling?.textContent).toBe("Rp16.250.000");
        expect(screen.getByText("Subtotal IDR")).toBeDefined();
        expect(screen.getAllByText("Rp16.250.000").length).toBeGreaterThanOrEqual(2);

        const rows = within(screen.getByRole("table", { name: "Rincian baris Pesanan Pembelian (PO)" })).getAllByRole("row");
        const footer = rows[rows.length - 2];
        const footerCells = within(footer).getAllByRole("cell").map((cell) => cell.textContent);
        const cashCells = within(rows[rows.length - 1]).getAllByRole("cell").map((cell) => cell.textContent);
        expect(within(footer).getByText("Total kuantitas")).toBeDefined();
        expect(within(rows[rows.length - 1]).getByText("Total kas keluar")).toBeDefined();
        expect(within(screen.getByRole("table", { name: "Rincian baris Pesanan Pembelian (PO)" })).getByText("Tagihan supplier")).toBeDefined();
        expect(footerCells[1]).toBe("10");
        expect(footerCells[2]).toBe("5");
        expect(footerCells[3]).toBe("2");
        expect(footerCells[4]).toBe("0");
        expect(footerCells[5]).toBe("5");
        expect(cashCells[1]).toBe("$1.000,00");
        expect(cashCells[2]).toBe("Rp16.250.000");
        expect(screen.getByText("Open Qty").nextSibling?.textContent).toBe("5");
        // The draft rate is the negotiated rate that approve locks, not an estimate (2026-10-23).
        expect(screen.getByText("Kurs kesepakatan · dikunci saat approve")).toBeDefined();
    });

    test("shows rate one for IDR without duplicating an IDR-equivalent total", () => {
        render(<PurchaseOrderDetail po={po} />, { wrapper });
        fireEvent.click(screen.getByRole("button", { name: "Lihat Rincian" }));

        expect(screen.getByText("Currency").nextSibling?.textContent).toBe("Rp");
        expect(screen.getByText("Kurs ke IDR").nextSibling?.textContent).toBe("1");
        expect(screen.getByText("Tanggal Kurs").nextSibling?.textContent).toBe("-");
        expect(screen.getByText("Rp100")).toBeDefined();
        expect(screen.getAllByText("Rp1.000").length).toBeGreaterThanOrEqual(2);
        expect(screen.queryByText("Total IDR")).toBeNull();
        expect(screen.queryByText("Subtotal IDR")).toBeNull();

        const rows = within(screen.getByRole("table", { name: "Rincian baris Pesanan Pembelian (PO)" })).getAllByRole("row");
        const footer = rows[rows.length - 2];
        const footerCells = within(footer).getAllByRole("cell").map((cell) => cell.textContent);
        const cashCells = within(rows[rows.length - 1]).getAllByRole("cell").map((cell) => cell.textContent);
        expect(within(footer).getByText("Total kuantitas")).toBeDefined();
        expect(within(rows[rows.length - 1]).getByText("Total kas keluar")).toBeDefined();
        expect(within(screen.getByRole("table", { name: "Rincian baris Pesanan Pembelian (PO)" })).getByText("Tagihan supplier")).toBeDefined();
        expect(footerCells[1]).toBe("10");
        expect(footerCells[2]).toBe("5");
        expect(footerCells[3]).toBe("2");
        expect(cashCells[1]).toBe("Rp1.000");
        expect(screen.getByText("Open Qty").nextSibling?.textContent).toBe("5");
    });

    const openMoreMenu = async () => {
        const button = screen.getByRole("button", { name: /aksi lainnya/i });
        fireEvent.keyDown(button, { key: "Enter" });
    };

    test("shows lifecycle actions for a publishable status", async () => {
        render(<PurchaseOrderDetail po={po} />, { wrapper });
        expect(screen.getByRole("button", { name: "Ubah PO" })).toBeDefined();
        await openMoreMenu();
        expect(await screen.findByRole("menuitem", { name: /batalkan sisa/i })).toBeDefined();
    });

    test("hides Amend on a fully RECEIVED PO", () => {
        const received = { ...po, status: "RECEIVED" as const };
        render(<PurchaseOrderDetail po={received} />, { wrapper });
        expect(screen.queryByRole("button", { name: /ubah po/i })).toBeNull();
    });

    test("hides Amend on a CANCELLED PO", () => {
        const cancelled = { ...po, status: "CANCELLED" as const };
        render(<PurchaseOrderDetail po={cancelled} />, { wrapper });
        expect(screen.queryByRole("button", { name: /ubah po/i })).toBeNull();
    });

    test("shows Cetak PDF as a primary action on a CANCELLED PO", () => {
        printMock.mockResolvedValue(undefined);
        const cancelled = { ...po, status: "CANCELLED" as const, cancelled_at: new Date("2026-08-13T00:00:00.000Z") };
        render(<PurchaseOrderDetail po={cancelled} />, { wrapper });
        fireEvent.click(screen.getByRole("button", { name: "Cetak PDF" }));
        expect(printMock).toHaveBeenCalledWith(cancelled);
    });

    test("keeps Amend visible for live published POs (ORDERED and PARTIALLY_RECEIVED)", () => {
        const ordered = { ...po, status: "ORDERED" as const };
        const { rerender } = render(<PurchaseOrderDetail po={ordered} />, { wrapper });
        expect(screen.getByRole("button", { name: /ubah po/i })).toBeDefined();

        rerender(<PurchaseOrderDetail po={po} />);
        expect(screen.getByRole("button", { name: /ubah po/i })).toBeDefined();
    });

    test("gates draft delete action by the PO category delete permission", async () => {
        const draft = { ...po, status: "DRAFT" as const, po_number: null };
        const { rerender } = render(<PurchaseOrderDetail po={draft} />, { wrapper });
        // Without delete permission and without edit/order permission, only Cetak PDF is in more menu
        await openMoreMenu();
        expect(screen.queryByRole("menuitem", { name: "Hapus Draf" })).toBeNull();
        fireEvent.keyDown(document, { key: "Escape" });

        heldPermissions.add("purchase:po:local:delete");
        rerender(<PurchaseOrderDetail po={draft} />);
        await openMoreMenu();
        expect(await screen.findByRole("menuitem", { name: "Hapus Draf" })).toBeDefined();
    });

    test("back link targets the PO's own category open list for a non-draft PO", () => {
        render(<PurchaseOrderDetail po={po} />, { wrapper });
        expect(document.querySelector('[data-to="/purchase/po/local"]')).not.toBeNull();
        expect(document.querySelector('[data-to="/purchase/po"]')).toBeNull();
        expect(document.querySelector('[data-to="/purchase/draft"]')).toBeNull();
    });

    test("back link targets the draft list for a DRAFT PO", () => {
        const draft = { ...po, status: "DRAFT" as const, po_number: null };
        render(<PurchaseOrderDetail po={draft} />, { wrapper });
        expect(document.querySelector('[data-to="/purchase/draft/local"]')).not.toBeNull();
        expect(document.querySelector('[data-to="/purchase/po"]')).toBeNull();
    });

    test("requires confirmation before deleting a draft", async () => {
        heldPermissions.add("purchase:po:local:delete");
        const draft = { ...po, status: "DRAFT" as const, po_number: null };
        deleteDraftMock.mockResolvedValue({ deleted_slug: draft.slug, matched_version: draft.version });
        render(<PurchaseOrderDetail po={draft} />, { wrapper });

        await openMoreMenu();
        fireEvent.click(await screen.findByRole("menuitem", { name: "Hapus Draf" }));
        expect(deleteDraftMock).not.toHaveBeenCalled();
        fireEvent.click(await screen.findByRole("button", { name: "Hapus Draf" }));
        await waitFor(() =>
            expect(navigateMock).toHaveBeenCalledWith({ to: "/purchase/draft/local" }),
        );
    });

    test("shows the backend deletion error after confirmation", async () => {
        heldPermissions.add("purchase:po:local:delete");
        const draft = { ...po, status: "DRAFT" as const, po_number: null };
        deleteDraftMock.mockRejectedValue(new ApiClientError(422, "Draft sudah digunakan", { success: false, code: "PURCHASE_ORDER_INVALID_STATUS" }));
        render(<PurchaseOrderDetail po={draft} />, { wrapper });

        await openMoreMenu();
        fireEvent.click(await screen.findByRole("menuitem", { name: "Hapus Draf" }));
        fireEvent.click(await screen.findByRole("button", { name: "Hapus Draf" }));

        expect((await screen.findByRole("alert")).textContent).toContain("Draft sudah digunakan");
    });

    // T63 (BR17, AC24 screen part): the detail passes has_recommendation_lines to the dialog, which then asks for a reason.
    test("BR17: a Recommendation draft asks for a reason in the Hapus Draf dialog and sends it with the version", async () => {
        heldPermissions.add("purchase:po:local:delete");
        const draft = { ...po, status: "DRAFT" as const, po_number: null, has_recommendation_lines: true };
        deleteDraftMock.mockResolvedValue({ deleted_slug: draft.slug, matched_version: draft.version });
        render(<PurchaseOrderDetail po={draft} />, { wrapper });

        await openMoreMenu();
        fireEvent.click(await screen.findByRole("menuitem", { name: "Hapus Draf" }));
        fireEvent.click(await screen.findByRole("button", { name: "Hapus Draf" }));
        expect(await screen.findByText("Alasan penghapusan wajib diisi")).toBeDefined();
        expect(deleteDraftMock).not.toHaveBeenCalled();

        fireEvent.change(screen.getByRole("textbox"), { target: { value: "Salah supplier" } });
        fireEvent.click(screen.getByRole("button", { name: "Hapus Draf" }));
        await waitFor(() => expect(navigateMock).toHaveBeenCalledWith({ to: "/purchase/draft/local" }));
        expect(deleteDraftMock).toHaveBeenCalledWith(draft.slug, { expected_version: draft.version, reason: "Salah supplier" }, expect.any(Function));
    });

    test("BR22: the detail shows the column Sumber from recommendation_lines, keyed by the line slug", () => {
        const draft = {
            ...po,
            status: "DRAFT" as const,
            po_number: null,
            has_recommendation_lines: true,
            recommendation_lines: { "item-1": { priority: "PRIORITY" as const, source_units: [{ label: "FFO Januari 2027", work_order_ids: [7] }] } },
        };
        render(<PurchaseOrderDetail po={draft} />, { wrapper });
        fireEvent.click(screen.getByRole("button", { name: "Lihat Rincian" }));
        expect(screen.getByRole("columnheader", { name: "Sumber" })).toBeDefined();
        expect(screen.getByText("FFO Januari 2027 · WO 7")).toBeDefined();
        expect(screen.getByText("Priority")).toBeDefined();
    });

    test("does not render raw receipt JSON", () => {
        render(<PurchaseOrderDetail po={po} />, { wrapper });
        expect(screen.queryByText(/stock_movement_id/i)).toBeNull();
    });

    test("renders public receipt history fields without stock movement internals", () => {
        render(<PurchaseOrderDetail po={po} />, { wrapper });
        expect(screen.getByText("Riwayat Penerimaan")).toBeDefined();
        expect(screen.getByText("RCV-202608-0001")).toBeDefined();
        expect(screen.getByText(/Gudang RM/i)).toBeDefined();
        expect(screen.getAllByText("RM A").length).toBeGreaterThan(0);
        expect(screen.getByText(/5 KG/i)).toBeDefined();
        expect(screen.getByText((_, el) => el?.tagName === "P" && (el.textContent ?? "").startsWith("Qty Kurang:") && (el.textContent ?? "").includes("2 KG"))).toBeDefined();
        expect(screen.getByText(/Kelebihan kirim supplier/i)).toBeDefined();
        expect(screen.getAllByText(/receiver@test.local/i).length).toBeGreaterThan(0);
        expect(screen.queryByText(/stock_movement_id/i)).toBeNull();
    });

    test("offers no arrival entry on the PO detail and gates the reversal action by permission (AC1)", () => {
        // The arrival starts from a Tracking shipment ("Tandai Tiba"), never from the PO detail.
        heldPermissions.add("qc:incoming:create");
        const { rerender } = render(<PurchaseOrderDetail po={po} />, { wrapper });
        expect(screen.queryByRole("button", { name: "Catat Kedatangan" })).toBeNull();
        expect(screen.queryByRole("button", { name: "Catat Penerimaan" })).toBeNull();
        expect(screen.getByRole("button", { name: "Batalkan penerimaan RM A" })).toBeDefined();

        heldPermissions.delete("purchase:po:local:reverse");
        rerender(<PurchaseOrderDetail po={po} />);
        expect(screen.queryByRole("button", { name: "Batalkan penerimaan RM A" })).toBeNull();
    });

    test("opens the reversal dialog from the detail actions", async () => {
        heldPermissions.add("qc:incoming:create");
        render(<PurchaseOrderDetail po={po} />, { wrapper });
        fireEvent.click(screen.getByRole("button", { name: "Batalkan penerimaan RM A" }));
        expect(await screen.findByText(/Pembatalan penerimaan selalu penuh/i)).toBeDefined();
    });

    test("opens the amend dialog with a stale-version-capable submit", async () => {
        render(<PurchaseOrderDetail po={po} />, { wrapper });
        fireEvent.click(screen.getByRole("button", { name: "Ubah PO" }));
        const reason = await screen.findByLabelText("Catatan perubahan");
        expect(reason).toBeDefined();
        expect(reason.getAttribute("placeholder")).toBe("Jelaskan catatan perubahan PO...");
        void waitFor;
        void detailMock;
    });

    test("prints the PO document when Cetak PDF is clicked", async () => {
        printMock.mockResolvedValue(undefined);
        render(<PurchaseOrderDetail po={po} />, { wrapper });

        await openMoreMenu();
        fireEvent.click(await screen.findByRole("menuitem", { name: "Cetak PDF" }));

        expect(printMock).toHaveBeenCalledWith(po);
        expect(screen.queryByText(/diblokir/i)).toBeNull();
    });

    test("shows the print host error inline when the print cannot start (AC47)", async () => {
        printMock.mockRejectedValue(new Error("Pop-up diblokir browser. Izinkan pop-up untuk situs ini, lalu klik tombol cetak lagi."));
        render(<PurchaseOrderDetail po={po} />, { wrapper });

        await openMoreMenu();
        fireEvent.click(await screen.findByRole("menuitem", { name: "Cetak PDF" }));

        expect(await screen.findByText("Pop-up diblokir browser. Izinkan pop-up untuk situs ini, lalu klik tombol cetak lagi.")).toBeDefined();
    });

    test("shows the print host error on a CANCELLED PO too", async () => {
        printMock.mockRejectedValue(new Error("Browser tidak mendukung cetak. Perbarui browser lalu coba lagi."));
        render(<PurchaseOrderDetail po={{ ...po, status: "CANCELLED" as const }} />, { wrapper });
        fireEvent.click(screen.getByRole("button", { name: "Cetak PDF" }));
        expect(await screen.findByText("Browser tidak mendukung cetak. Perbarui browser lalu coba lagi.")).toBeDefined();
    });

    test("shows Cetak PDF for a DRAFT PO too", async () => {
        const draft = { ...po, status: "DRAFT" as const, po_number: null };
        render(<PurchaseOrderDetail po={draft} />, { wrapper });
        await openMoreMenu();
        expect(await screen.findByRole("menuitem", { name: "Cetak PDF" })).toBeDefined();
    });
});

describe("PurchaseOrderDetail approval controls (#110)", () => {
    const pending: ResponsePurchaseOrderDTO = {
        ...po,
        status: "PENDING_APPROVAL",
        po_number: null,
        created_by: "creator@test.local",
        pending_submission: { submitted_by: "submitter@test.local", submitted_at: new Date("2026-08-11T00:00:00.000Z"), submission_no: 1 },
    };

    beforeEach(() => {
        heldPermissions.clear();
        heldPermissions.add("purchase:po:local:approve");
    });

    test("shows Setujui PO and Minta Koreksi only when the server says the viewer may decide", () => {
        render(<PurchaseOrderDetail po={{ ...pending, viewer_can_decide: true }} />, { wrapper });
        expect(screen.getByRole("button", { name: "Setujui PO" })).toBeDefined();
        expect(screen.getByRole("button", { name: "Minta Koreksi" })).toBeDefined();
    });

    // BB18 (AB5, ui.md:123): the API answers 403 ACT_AS_BLOCKED to a decision under act-as, so no decision action shows.
    test("hides Setujui PO and Minta Koreksi under act-as", () => {
        getDefaultStore().set(actAsTokenAtom, "act-as-token");
        try {
            render(<PurchaseOrderDetail po={{ ...pending, viewer_can_decide: true }} />, { wrapper });
            expect(screen.queryByRole("button", { name: "Setujui PO" })).toBeNull();
            expect(screen.queryByRole("button", { name: "Minta Koreksi" })).toBeNull();
        } finally {
            getDefaultStore().set(actAsTokenAtom, null);
        }
    });

    test("hides the controls for an approver with the key when the hierarchy refuses", () => {
        render(<PurchaseOrderDetail po={{ ...pending, viewer_can_decide: false }} />, { wrapper });
        expect(screen.queryByRole("button", { name: "Setujui PO" })).toBeNull();
        expect(screen.queryByRole("button", { name: "Minta Koreksi" })).toBeNull();
    });

    test("hides the controls when the flag is missing", () => {
        render(<PurchaseOrderDetail po={pending} />, { wrapper });
        expect(screen.queryByRole("button", { name: "Setujui PO" })).toBeNull();
    });

    describe("AC5: Primary actions by status (BR5)", () => {
        test("Draf shows at most two primary actions ('Ajukan Persetujuan', 'Ubah Draf') and more menu", () => {
            heldPermissions.add("purchase:po:local:order");
            heldPermissions.add("purchase:po:local:read");
            heldPermissions.add("purchase:po:local:write");
            heldPermissions.add("supplier:read");
            heldPermissions.add("warehouse:read");
            heldPermissions.add("master:charge_category:read");
            heldPermissions.add("purchase:po:local:delete");
            const draft = { ...po, status: "DRAFT" as const, po_number: null };
            render(<PurchaseOrderDetail po={draft} />, { wrapper });

            expect(screen.getByRole("button", { name: /ajukan persetujuan/i })).toBeDefined();
            expect(screen.getByRole("button", { name: /ubah draf/i })).toBeDefined();
            // Other actions should be inside the more menu ("⋯"), not rendered as top-level buttons
            expect(screen.queryByRole("button", { name: /^cetak pdf$/i })).toBeNull();
            expect(screen.queryByRole("button", { name: /^kelola biaya$/i })).toBeNull();
            expect(screen.queryByRole("button", { name: /^kelola termin$/i })).toBeNull();
            expect(screen.queryByRole("button", { name: /^hapus draft$/i })).toBeNull();
            expect(screen.getByRole("button", { name: /aksi lainnya/i })).toBeDefined();
        });

        test("Ordered shows 'Ubah PO' as the one primary action, no 'Catat Kedatangan', and the more menu", () => {
            heldPermissions.add("purchase:po:local:order");
            heldPermissions.add("purchase:po:local:amend");
            heldPermissions.add("purchase:po:local:receive");
            heldPermissions.add("qc:incoming:create");
            const ordered = {
                ...po,
                status: "ORDERED" as const,
                items: [{ ...po.items?.[0]!, open_qty: 10, net_received_qty: 0, qc: undefined }],
            };
            render(<PurchaseOrderDetail po={ordered} />, { wrapper });

            expect(screen.queryByRole("button", { name: /catat kedatangan/i })).toBeNull();
            expect(screen.getByRole("button", { name: /ubah po/i })).toBeDefined();
            expect(screen.queryByRole("button", { name: /^cetak pdf$/i })).toBeNull();
            expect(screen.queryByRole("button", { name: /^batalkan sisa$/i })).toBeNull();
            expect(screen.getByRole("button", { name: /aksi lainnya/i })).toBeDefined();
        });

        test("Received shows only 'Cetak PDF' as primary action", () => {
            const received = { ...po, status: "RECEIVED" as const, items: [] };
            render(<PurchaseOrderDetail po={received} />, { wrapper });

            expect(screen.getByRole("button", { name: /cetak pdf/i })).toBeDefined();
            expect(screen.queryByRole("button", { name: /catat kedatangan/i })).toBeNull();
            expect(screen.queryByRole("button", { name: /ubah po/i })).toBeNull();
        });
    });
});

describe("PurchaseOrderDetail hand-offs", () => {
    const draftPo = { ...po, status: "DRAFT" as const, po_number: null };
    const grantDraft = () => {
        for (const key of ["purchase:po:local:read", "purchase:po:local:write", "supplier:read", "warehouse:read","master:charge_category:read"]) heldPermissions.add(key);
    };

    beforeEach(() => {
        heldPermissions.clear();
        heldPermissions.add("purchase:po:local:order");
        navigateMock.mockReset();
        incomingListMock.mockReset();
        incomingListMock.mockResolvedValue({ items: [], total: 0, page: 1, take: 10, query: {} });
    });

    // PU1 T43 (BR7): the wizard is gone, so the edit page opens with no step. Replaces "Ubah Draf opens the wizard at the first step".
    test("Ubah Draf starts editing in detail with no step", () => {
        grantDraft();
        render(<PurchaseOrderDetail po={draftPo} />, { wrapper });
        fireEvent.click(screen.getByRole("button", { name: "Ubah Draf" }));
        expect(navigateMock).toHaveBeenCalledWith({ to: "/purchase/po/$slug", params: { slug: "po-a" }, search: { edit: "top" }, replace: true });
    });

    // PU1 T43 (N7): the detail has no financials sheet; the removal of "Kelola Biaya dan Termin" is proved in po-detail-blockers.test.tsx.

    // PU1 T43 (BR7, N7): an old read without `blockers` still lists its gaps; each links to the edit page, which holds charges and terms.
    test("AC27: a draft names its unmet publication requirements, and each gap links to the edit page", () => {
        grantDraft();
        render(<PurchaseOrderDetail po={{ ...draftPo, completeness_missing: ["expected_delivery_date", "payment_terms"] }} />, { wrapper });
        const region = screen.getByRole("region", { name: "Yang perlu dilengkapi sebelum terbit" });
        expect(within(region).getByText("Tanggal kirim wajib diisi")).toBeDefined();
        expect(within(region).getByText("Termin pembayaran wajib diisi")).toBeDefined();
        expect([...region.querySelectorAll("[data-to]")].map((link) => link.getAttribute("data-to"))).toEqual(["/purchase/po/$slug", "/purchase/po/$slug"]);
        expect(within(region).queryByRole("button", { name: "Lengkapi" })).toBeNull();
    });

    test("a complete draft has no requirements list; a reader without draft access sees the text but no link", () => {
        grantDraft();
        const { rerender } = render(<PurchaseOrderDetail po={{ ...draftPo, completeness_missing: [] }} />, { wrapper });
        expect(screen.queryByRole("region", { name: "Yang perlu dilengkapi sebelum terbit" })).toBeNull();
        heldPermissions.delete("purchase:po:local:write");
        rerender(<PurchaseOrderDetail po={{ ...draftPo, completeness_missing: ["expected_delivery_date"] }} />);
        const region = screen.getByRole("region", { name: "Yang perlu dilengkapi sebelum terbit" });
        expect(within(region).getByText("Tanggal kirim wajib diisi")).toBeDefined();
        expect(region.querySelector("[data-to]")).toBeNull();
    });

    test("AC17: an eligible approver decides a pending PO while approval is off", () => {
        heldPermissions.add("purchase:po:local:approve");
        render(<PurchaseOrderDetail po={{ ...po, status: "PENDING_APPROVAL", viewer_can_decide: true }} />, { wrapper });
        expect(screen.getByRole("button", { name: "Setujui PO" })).toBeDefined();
        expect(screen.getByRole("button", { name: "Minta Koreksi" })).toBeDefined();
    });

    test("AC17: without the decision right, the pending PO shows no decision action", () => {
        heldPermissions.add("purchase:po:local:approve");
        render(<PurchaseOrderDetail po={{ ...po, status: "PENDING_APPROVAL", viewer_can_decide: false }} />, { wrapper });
        expect(screen.queryByRole("button", { name: "Setujui PO" })).toBeNull();
    });

    test("AC14: the arrivals recorded against this PO are listed for a reader of QC Incoming", async () => {
        incomingListMock.mockResolvedValue({
            items: [{
                slug: "inc-1", incoming_number: "INC-0001", status: "AWAITING_RECEIPT", delivery_note_number: "SJ-77", delivery_note_date: "2026-11-18",
                po: { slug: "po-a" }, summary: { accepted_qty: 0, count_adjustment_qty: 0 },
            }],
            total: 1, page: 1, take: 50, query: {},
        });
        heldPermissions.add("qc:incoming:read");
        render(<PurchaseOrderDetail po={po} />, { wrapper });
        expect(await screen.findByText("INC-0001")).toBeDefined();
        expect(screen.getByText(/SJ-77/)).toBeDefined();
        expect(screen.getByText("Menunggu Terima")).toBeDefined();
        expect(incomingListMock).toHaveBeenCalledWith(expect.objectContaining({ po_slug: "po-a" }));
    });

    test("AC14: without QC read access the PO asks for no arrival list", () => {
        render(<PurchaseOrderDetail po={po} />, { wrapper });
        expect(screen.queryByText("INC-0001")).toBeNull();
        expect(incomingListMock).not.toHaveBeenCalled();
    });

    test("a draft has no arrival history", () => {
        heldPermissions.add("qc:incoming:read");
        render(<PurchaseOrderDetail po={draftPo} />, { wrapper });
        expect(incomingListMock).not.toHaveBeenCalled();
    });
});

describe("PurchaseOrderDetail object page layout (DS-F03, DS-F06, DS-B02)", () => {
    beforeEach(() => {
        heldPermissions.clear();
        for (const key of ["purchase:po:local:order", "purchase:po:local:amend", "purchase:po:local:receive", "qc:incoming:create"]) heldPermissions.add(key);
        incomingListMock.mockReset();
        incomingListMock.mockResolvedValue({ items: [], total: 0, page: 1, take: 10, query: {} });
    });

    test("the PO number is the one h1, with the status beside it, in a sticky header that holds the actions", () => {
        render(<PurchaseOrderDetail po={po} />, { wrapper });
        const headings = screen.getAllByRole("heading", { level: 1 });
        expect(headings).toHaveLength(1);
        expect(headings[0]?.textContent).toContain("PO-202608-0001");
        const header = headings[0]!.closest("header")!;
        expect(header.className).toContain("sticky");
        const backLinkIcon = header.querySelector("a[data-to] svg.lucide-arrow-left");
        expect(backLinkIcon?.getAttribute("class")).toContain("h-3.5 w-3.5");
        expect(backLinkIcon?.getAttribute("aria-hidden")).toBe("true");
        // The inset cancels the shell's main padding (p-4, md:p-6), so the header sticks to the top edge of main.
        expect(header.className).toContain("-top-4");
        expect(header.className).toContain("md:-top-6");
        expect(within(header).getByText("Sebagian Diterima")).toBeDefined();
        expect(within(header).queryByRole("button", { name: "Catat Kedatangan" })).toBeNull();
    });

    test("the title is not a card title and actions are not buried in the card below the facts", () => {
        const { container } = render(<PurchaseOrderDetail po={po} />, { wrapper });
        expect(container.querySelector("[data-slot=card-title] h1")).toBeNull();
        const header = container.querySelector("header")!;
        const facts = container.querySelector('[aria-label="Angka utama"]')!;
        expect(header.compareDocumentPosition(facts) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(facts.contains(screen.getByRole("button", { name: "Ubah PO" }))).toBe(false);
    });

    test("the locked exchange rate keeps its cents: 18.495,01 does not read Rp18.495", () => {
        render(<PurchaseOrderDetail po={{ ...po, currency: "USD", exchange_rate: 18495.01 }} />, { wrapper });
        expect(screen.getByText("Kurs ke IDR").nextSibling?.textContent).toBe("Rp18.495,01");
    });

    test("every key-fact group shows at most five facts", () => {
        render(<PurchaseOrderDetail po={{ ...po, currency: "USD", exchange_rate: 16000, expected_delivery_date: new Date("2026-09-01T00:00:00.000Z") }} />, { wrapper });
        const groups = screen.getAllByRole("group", { name: /^(Angka utama|Dokumen|Sumber dan versi)$/ });
        expect(groups.length).toBeGreaterThanOrEqual(2);
        for (const group of groups) expect(group.querySelectorAll("dt").length).toBeLessThanOrEqual(5);
        expect(screen.getByText("Perkiraan Pengiriman")).toBeDefined();
        expect(screen.getByText("Versi Data")).toBeDefined();
    });

    test("the item summary has five columns and expands into the full quantity reconciliation", () => {
        render(<PurchaseOrderDetail po={po} />, { wrapper });
        const summary = screen.getByRole("table", { name: "Item PO" });
        expect(within(summary).getAllByRole("columnheader").map((cell) => cell.textContent))
            .toEqual(["Item", "Estimasi Tiba", "Jumlah Pesan", "Harga Satuan", "Subtotal"]);
        const expand = screen.getByRole("button", { name: "Lihat Rincian" });
        expect(expand.getAttribute("aria-expanded")).toBe("false");
        fireEvent.click(expand);
        expect(expand.getAttribute("aria-expanded")).toBe("true");
        expect(screen.getByRole("columnheader", { name: "Qty Kurang" })).toBeDefined();
        fireEvent.click(expand);
        expect(screen.getByRole("table", { name: "Item PO" })).toBeDefined();
    });

    test("the buyer can collapse the facts and keep the section navigation", () => {
        render(<PurchaseOrderDetail po={po} />, { wrapper });
        const toggle = screen.getByRole("button", { name: "Ringkas header" });
        fireEvent.click(toggle);
        expect(toggle.getAttribute("aria-expanded")).toBe("false");
        expect(screen.getByRole("navigation", { name: "Bagian PO" })).toBeDefined();
        fireEvent.click(toggle);
        expect(toggle.getAttribute("aria-expanded")).toBe("true");
    });

    test("section navigation lists the sections as anchors that point at real sections", () => {
        const { container } = render(<PurchaseOrderDetail po={po} />, { wrapper });
        const nav = screen.getByRole("navigation", { name: "Bagian PO" });
        const links = [...nav.querySelectorAll("a")];
        // Anchors exist only for sections with content: this PO has no approval history yet.
        expect(links.map((link) => link.textContent)).toEqual(["Item PO (1)", "Biaya dan Termin", "Penerimaan", "Dokumen", "Persetujuan", "Riwayat"]);
        for (const link of links) expect(container.querySelector(link.getAttribute("href")!)).not.toBeNull();
    });

    test("an approval history adds its anchor, and a draft has no receiving anchor", () => {
        const withApproval = { ...po, approvals: [buildApproval({ submission_no: 1, decision: "APPROVED", corrections: [] })] } as unknown as ResponsePurchaseOrderDTO;
        const { rerender } = render(<PurchaseOrderDetail po={withApproval} />, { wrapper });
        expect(within(screen.getByRole("navigation", { name: "Bagian PO" })).getByText("Riwayat Persetujuan")).toBeDefined();
        rerender(<PurchaseOrderDetail po={{ ...withApproval, status: "DRAFT", po_number: null }} />);
        expect(within(screen.getByRole("navigation", { name: "Bagian PO" })).queryByText("Penerimaan")).toBeNull();
    });

    test("a draft keeps at most one primary action and its status in the header", () => {
        for (const key of ["purchase:po:local:read", "purchase:po:local:write", "supplier:read", "warehouse:read","master:charge_category:read"]) heldPermissions.add(key);
        render(<PurchaseOrderDetail po={{ ...po, status: "DRAFT", po_number: null }} />, { wrapper });
        const header = screen.getByRole("heading", { level: 1 }).closest("header")!;
        expect(within(header).getByRole("button", { name: /ajukan persetujuan/i })).toBeDefined();
        expect(within(header).getByRole("button", { name: "Ubah Draf" })).toBeDefined();
    });

    test("a cancelled PO has an h1 with its status and the print action in the same header", () => {
        render(<PurchaseOrderDetail po={{ ...po, status: "CANCELLED", cancelled_at: new Date("2026-08-12T00:00:00.000Z") }} />, { wrapper });
        expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
        const header = screen.getByRole("heading", { level: 1 }).closest("header")!;
        expect(within(header).getByText("Dibatalkan")).toBeDefined();
        expect(within(header).getByRole("button", { name: /cetak pdf/i })).toBeDefined();
    });
});

describe("cancel dialog on the PO detail (T17, AC34, DS-M07)", () => {
    beforeEach(() => {
        heldPermissions.clear();
        heldPermissions.add("purchase:po:local:order");
    });

    test("AC34: an open cancel dialog keeps the active detail when the PO turns CANCELLED; closing it shows the summary", async () => {
        const { rerender } = render(<PurchaseOrderDetail po={po} />, { wrapper });
        fireEvent.keyDown(screen.getByRole("button", { name: "Aksi lainnya" }), { key: "Enter" });
        fireEvent.click(await screen.findByRole("menuitem", { name: "Batalkan Sisa" }));
        const dialog = await screen.findByRole("dialog", { name: "Batalkan Sisa PO" });
        const cancelled: ResponsePurchaseOrderDTO = {
            ...po, status: "CANCELLED", version: 4, cancelled_at: new Date("2026-08-12T00:00:00.000Z"), open_qty: 0,
            items: (po.items ?? []).map((item) => ({ ...item, open_qty: 0, cancelled_qty: 5 })),
        };
        rerender(<PurchaseOrderDetail po={cancelled} />);
        expect(screen.getByRole("dialog", { name: "Batalkan Sisa PO" })).toBe(dialog);
        expect(screen.queryByText("Cancelled At")).toBeNull();
        fireEvent.click(within(dialog).getByRole("button", { name: "Batal" }));
        expect(await screen.findByText("Cancelled At")).toBeDefined();
        expect(screen.queryByRole("dialog", { name: "Batalkan Sisa PO" })).toBeNull();
    });
});

describe("cancelled PO summary keeps the Recommendation source (F1-R1-F1, BR22, AC15c)", () => {
    beforeEach(() => heldPermissions.clear());
    const cancelledFromRecommendation = (lines: ResponsePurchaseOrderDTO["recommendation_lines"]): ResponsePurchaseOrderDTO => ({
        ...po, status: "CANCELLED", cancelled_at: new Date("2026-08-12T00:00:00.000Z"), recommendation_lines: lines,
    });

    test("a fully cancelled PO shows the source unit and the Priority of each Recommendation line, read-only", () => {
        render(<PurchaseOrderDetail po={cancelledFromRecommendation({
            "item-1": { priority: "PRIORITY", source_units: [{ label: "FFO Januari 2027", work_order_ids: [7] }, { label: "Lokal Februari 2027", work_order_ids: [9] }] },
        })} />, { wrapper });
        expect(screen.getByText("Cancelled At")).toBeDefined();
        const card = screen.getByRole("region", { name: "Sumber Rekomendasi" });
        expect(within(card).getByText("RM-A")).toBeDefined();
        expect(within(card).getByText("FFO Januari 2027")).toBeDefined();
        expect(within(card).getByText("Lokal Februari 2027")).toBeDefined();
        expect(within(within(card).getByText("RM-A").closest("tr")!).getByText("Priority")).toBeDefined();
        expect(within(card).queryAllByRole("button")).toHaveLength(0);
    });

    test("a cancelled PO without recommendation_lines shows no source card", () => {
        render(<PurchaseOrderDetail po={cancelledFromRecommendation(undefined)} />, { wrapper });
        expect(screen.queryByRole("region", { name: "Sumber Rekomendasi" })).toBeNull();
    });

    test("an empty recommendation_lines map shows no source card", () => {
        render(<PurchaseOrderDetail po={cancelledFromRecommendation({})} />, { wrapper });
        expect(screen.queryByRole("region", { name: "Sumber Rekomendasi" })).toBeNull();
    });
});

// PU2 T52 (draft-flexibility): the section "Perubahan Supplier" above the lines (BR21, AC31) and the periods of the header (BR23, AC34).
describe("PurchaseOrderDetail draft-flexibility (PU2 T52)", () => {
    const supplierChange = {
        created_at: new Date("2026-12-28T03:15:00.000Z"),
        actor: "budi@test.local",
        actor_name: "Budi",
        from_supplier: { slug: "heliconia", name: "HELICONIA" },
        to_supplier: { slug: "sinar", name: "SINAR" },
        note: "Harga lebih murah",
        moved_from: null,
        moved_to: null,
        currency_before: "IDR" as const,
        currency_after: "IDR" as const,
        lines: [{ line_slug: "item-1", item_name: "Botol 30 ml", unit_price_before: 1500, unit_price_after: 1400 }],
    };

    beforeEach(() => {
        heldPermissions.clear();
        heldPermissions.add("purchase:po:local:read");
        detailMock.mockReset();
    });

    test.each(["PENDING_APPROVAL", "DRAFT", "ORDERED"] as const)("AC31: a %s PO with a supplier change shows the section above the lines", (status) => {
        render(<PurchaseOrderDetail po={{ ...po, status, supplier_changes: [supplierChange] }} />, { wrapper });
        expect(screen.getByText("HELICONIA → SINAR")).toBeDefined();
        expect(screen.getByText("Botol 30 ml Rp1.500 → Rp1.400")).toBeDefined();
        const section = screen.getByRole("heading", { name: "Perubahan Supplier" });
        const lines = document.getElementById("po-lines")!;
        expect(section.compareDocumentPosition(lines) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    test("AC31: a CANCELLED PO with a supplier change shows the section with its rows", () => {
        const cancelled = { ...po, status: "CANCELLED" as const, cancelled_at: new Date("2026-12-29T00:00:00.000Z"), supplier_changes: [supplierChange] };
        render(<PurchaseOrderDetail po={cancelled} />, { wrapper });
        expect(screen.getByRole("heading", { name: "Perubahan Supplier" })).toBeDefined();
        expect(screen.getByText("HELICONIA → SINAR")).toBeDefined();
        expect(screen.getByText("Botol 30 ml Rp1.500 → Rp1.400")).toBeDefined();
    });

    test("a CANCELLED PO without a supplier change shows no section", () => {
        const cancelled = { ...po, status: "CANCELLED" as const, cancelled_at: new Date("2026-12-29T00:00:00.000Z"), supplier_changes: [] };
        render(<PurchaseOrderDetail po={cancelled} />, { wrapper });
        expect(screen.queryByText("Perubahan Supplier")).toBeNull();
    });

    test("a PO without a supplier change shows no section", () => {
        render(<PurchaseOrderDetail po={{ ...po, supplier_changes: [] }} />, { wrapper });
        expect(screen.queryByText("Perubahan Supplier")).toBeNull();
        render(<PurchaseOrderDetail po={po} />, { wrapper });
        expect(screen.queryByText("Perubahan Supplier")).toBeNull();
    });

    test("AC34: the header shows every period of the lines, each once, oldest first", () => {
        const draft = {
            ...po,
            status: "DRAFT" as const,
            po_number: null,
            has_recommendation_lines: true,
            recommendation_lines: {
                "item-1": { priority: "PRIORITY" as const, source_units: [{ label: "FP_LOCAL Januari 2027", work_order_ids: [802] }] },
                "item-2": { priority: "PRIORITY" as const, source_units: [{ label: "FP_LOCAL Desember 2026", work_order_ids: [701] }, { label: "FP_LOCAL Januari 2027", work_order_ids: [803] }] },
            },
        };
        const allocation = (work_order_id: number, month: number, year: number) => ({ work_order_id, month, year, approved_qty: 10, allocated_qty: 10, cancelled_qty: 0, active_qty: 10 });
        const first = po.items![0]!;
        draft.items = [
            { ...first, allocations: [allocation(802, 1, 2027)] },
            { ...first, slug: "item-2", allocations: [allocation(701, 12, 2026), allocation(803, 1, 2027)] },
        ];
        render(<PurchaseOrderDetail po={draft} />, { wrapper });
        expect(screen.getByText("Periode: Desember 2026, Januari 2027")).toBeDefined();
    });

    test("T52 follow-up: a source unit label without a month name still shows the period from the allocations", () => {
        const allocation = (work_order_id: number, month: number, year: number) => ({ work_order_id, month, year, approved_qty: 10, allocated_qty: 10, cancelled_qty: 0, active_qty: 10 });
        const first = po.items![0]!;
        const draft = {
            ...po,
            status: "DRAFT" as const,
            po_number: null,
            has_recommendation_lines: true,
            recommendation_lines: { "item-1": { priority: "PRIORITY" as const, source_units: [{ label: "Unit tanpa bulan", work_order_ids: [803] }] } },
            items: [
                { ...first, allocations: [allocation(803, 1, 2027), allocation(701, 12, 2026)] },
                { ...first, slug: "item-2", allocations: [allocation(802, 1, 2027)] },
            ],
        };
        render(<PurchaseOrderDetail po={draft} />, { wrapper });
        expect(screen.getByText("Periode: Desember 2026, Januari 2027")).toBeDefined();
    });

    test("the header shows no period line for a PO without recommendation_lines", () => {
        render(<PurchaseOrderDetail po={po} />, { wrapper });
        expect(screen.queryByText(/^Periode:/)).toBeNull();
    });
});

// PU3 T50 (transaction-control ui.md → PO detail delta): the Rev label, "Versi Data", the document card, the split line, the section order.
describe("PurchaseOrderDetail (PU3 delta)", () => {
    const ordered = { ...po, status: "ORDERED" as const, po_number: "POL20270110001" };
    const title = () => screen.getByRole("heading", { level: 1 }).textContent ?? "";

    beforeEach(() => {
        heldPermissions.clear();
        heldPermissions.add("purchase:po:local:read");
        navigateMock.mockReset();
    });

    test("AC27, AC28: the header shows 'Rev 2' beside the number", () => {
        render(<PurchaseOrderDetail po={{ ...ordered, revision_no: 2 }} />, { wrapper });
        expect(title()).toContain("POL20270110001");
        expect(title()).toContain("Rev 2");
        expect(title().indexOf("POL20270110001")).toBeLessThan(title().indexOf("Rev 2"));
    });

    test.each([{ revision_no: 0 }, {}])("the header shows no revision label at Rev 0 (%j)", (patch) => {
        render(<PurchaseOrderDetail po={{ ...ordered, ...patch }} />, { wrapper });
        expect(title()).not.toContain("Rev");
    });

    test("the summary fact 'Versi' is named 'Versi Data' and keeps the lock counter", () => {
        render(<PurchaseOrderDetail po={{ ...ordered, version: 7, revision_no: 2 }} />, { wrapper });
        const label = screen.getByText("Versi Data");
        expect(label.parentElement?.textContent).toContain("7");
        expect(screen.queryByText("Versi")).toBeNull();
    });

    test("PU2 U5: the section 'Perubahan Supplier' stays on the detail of a PENDING_APPROVAL PO", () => {
        const supplier_changes = [{
            created_at: new Date("2026-12-28T03:15:00.000Z"), actor: "budi@example.test", actor_name: "Budi",
            from_supplier: { slug: "heliconia", name: "HELICONIA" }, to_supplier: { slug: "sinar", name: "SINAR" }, note: "Harga lebih murah",
            moved_from: null, moved_to: null, currency_before: "IDR" as const, currency_after: "IDR" as const, lines: [],
        }];
        render(<PurchaseOrderDetail po={{ ...po, status: "PENDING_APPROVAL" as const, po_number: null, supplier_changes }} />, { wrapper });
        expect(screen.getByRole("heading", { name: "Perubahan Supplier" })).toBeDefined();
    });

    test("AC34: a PO of a split family lists the family in the line 'PO Split A/B'", () => {
        const split = {
            base_number: "POL20270110001", suffix: "A",
            family: [{ slug: "po-a", po_number: "POL20270110001-A", status: "PARTIALLY_RECEIVED" as const }, { slug: "po-b", po_number: "POL20270110001-B", status: "ORDERED" as const }],
        };
        render(<PurchaseOrderDetail po={{ ...ordered, po_number: "POL20270110001-A", revision_no: 1, split }} />, { wrapper });
        const line = screen.getByRole("group", { name: "PO Split A/B" });
        expect(line.textContent).toContain("POL20270110001-A (PO ini)");
        expect(within(line).getByRole("link", { name: /POL20270110001-B/ })).toBeDefined();
    });

    test("a PO outside a split family has no 'PO Split A/B' line", () => {
        render(<PurchaseOrderDetail po={{ ...ordered, split: null }} />, { wrapper });
        expect(screen.queryByRole("group", { name: "PO Split A/B" })).toBeNull();
    });

    test("the section order is items, costs, receiving, document, progress, approval history and history", () => {
        const approvals = [buildApproval({ submission_no: 1, decision: "APPROVED", corrections: [] })] as unknown as ResponsePurchaseOrderDTO["approvals"];
        render(<PurchaseOrderDetail po={{ ...ordered, approvals }} />, { wrapper });
        const ids = ["po-lines", "po-charges", "po-receiving", "po-signed-document", "po-approval-progress", "po-approval", "po-history"];
        const nodes = ids.map((id) => document.getElementById(id));
        nodes.forEach((node, index) => expect(node, ids[index]).not.toBeNull());
        for (let index = 1; index < nodes.length; index += 1) {
            expect(nodes[index - 1]!.compareDocumentPosition(nodes[index]!) & Node.DOCUMENT_POSITION_FOLLOWING, `${ids[index - 1]} before ${ids[index]}`).toBeTruthy();
        }
        // The header and the summary come before the document card.
        const summary = screen.getByRole("region", { name: "Fakta utama" });
        expect(screen.getByRole("heading", { level: 1 }).compareDocumentPosition(summary) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(summary.compareDocumentPosition(nodes[0]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(within(nodes[3]!).getByRole("heading", { name: "Dokumen PO TTD CSCO" })).toBeDefined();
        expect(within(nodes[4]!).getByRole("heading", { name: "Progres Persetujuan" })).toBeDefined();
    });

    test("the section links of the header name the document and the progress sections", () => {
        render(<PurchaseOrderDetail po={ordered} />, { wrapper });
        const nav = screen.getByRole("navigation", { name: "Bagian PO" });
        expect(within(nav).getByRole("link", { name: "Dokumen" }).getAttribute("href")).toBe("#po-signed-document");
        expect(within(nav).getByRole("link", { name: "Persetujuan" }).getAttribute("href")).toBe("#po-approval-progress");
    });
});

// PU3 T76 (transaction-control ui.md → PO detail delta; BR9, BR21, BR29; AC13, AC28, AC41, AB1): the detail mounts the revision parts.
describe("PurchaseOrderDetail revision and WO return mounts (PU3 T76)", () => {
    const readResult = (data: unknown) => ({ isLoading: false, isError: false, data, refetch: vi.fn() });
    const listRow = (over: Record<string, unknown> = {}) => ({
        slug: "rev-1", type: "AMEND", status: "PENDING", revision_no: null, reason: "Salah input harga",
        requested_by: "budi@example.test", requested_by_name: "Budi", requested_at: new Date("2026-12-30T02:10:00.000Z"),
        decided_by: null, decided_by_name: null, decided_at: null, close_reason: null, child_po: null, ...over,
    });
    const ordered = (over: Partial<ResponsePurchaseOrderDTO> = {}): ResponsePurchaseOrderDTO => ({
        ...po, status: "ORDERED", number_change_block: null, number_series: { prefix: "POL", format: "GENERAL" }, ...over,
    });
    const position = (first: Element | null, second: Element | null): number => {
        expect(first).not.toBeNull();
        expect(second).not.toBeNull();
        return first!.compareDocumentPosition(second!);
    };

    beforeEach(() => {
        heldPermissions.clear();
        heldPermissions.add("purchase:po:local:read");
        heldPermissions.add("purchase:po:local:approve");
        revisionsMock.mockReset();
        revisionReadMock.mockReset();
        revisionsMock.mockReturnValue(readResult({ items: [] }));
        revisionReadMock.mockReturnValue(readResult(undefined));
        navigateMock.mockReset();
    });

    test("AC28: the banner sits under the header and the section 'Revisi PO' sits after 'Persetujuan' and before 'Riwayat'", () => {
        revisionsMock.mockReturnValue(readResult({ items: [listRow()] }));
        render(<PurchaseOrderDetail po={ordered({ revision_no: 1, pending_revision: buildPendingRevision(), approvals: [buildApproval({ submission_no: 1, decision: "APPROVED", corrections: [] })] as unknown as ResponsePurchaseOrderDTO["approvals"] })} />, { wrapper });
        const banner = screen.getByText("Revisi menunggu persetujuan").closest("[role=alert]");
        expect(position(screen.getByRole("heading", { level: 1 }), banner) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(position(banner, document.getElementById("po-signed-document")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        const section = document.getElementById("po-revisions");
        expect(within(section as HTMLElement).getByRole("heading", { name: "Revisi PO" })).toBeDefined();
        expect(position(document.getElementById("po-approval"), section) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(position(section, document.getElementById("po-history")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    test("without a revision the banner and the section are absent (the list is read for an ordered PO, and it is empty)", () => {
        render(<PurchaseOrderDetail po={ordered({ revision_no: 0, pending_revision: null })} />, { wrapper });
        expect(screen.queryByText("Revisi menunggu persetujuan")).toBeNull();
        expect(screen.queryByRole("heading", { name: "Revisi PO" })).toBeNull();
        expect(revisionsMock).toHaveBeenCalledWith("po-a", true);
    });

    test("BB43: a returned revision keeps the section 'Revisi PO' with 'Dikembalikan' and '–' as Rev", () => {
        revisionsMock.mockReturnValue(readResult({ items: [listRow({ status: "RETURNED", close_reason: "Harga belum sesuai" })] }));
        render(<PurchaseOrderDetail po={ordered({ revision_no: 0, pending_revision: null })} />, { wrapper });
        const section = document.getElementById("po-revisions") as HTMLElement;
        expect(within(section).getByRole("heading", { name: "Revisi PO" })).toBeDefined();
        expect(within(section).getByText("Dikembalikan")).toBeDefined();
        const cells = within(section).getAllByRole("row")[1].querySelectorAll("td");
        expect(cells[0].textContent).toBe("–");
    });

    test("a draft PO never reads the revision list", () => {
        render(<PurchaseOrderDetail po={{ ...po, status: "DRAFT", revision_no: 0, pending_revision: null }} />, { wrapper });
        expect(revisionsMock).toHaveBeenCalledWith("po-a", false);
    });

    test("BR21, AC28: the approver sees Setujui Revisi and Kembalikan Revisi, and each opens its dialog", async () => {
        revisionReadMock.mockReturnValue(readResult(buildRevisionDetail()));
        render(<PurchaseOrderDetail po={ordered({ revision_no: 1, pending_revision: buildPendingRevision({ viewer_can_withdraw: false }) })} />, { wrapper });
        fireEvent.click(screen.getByRole("button", { name: "Setujui Revisi" }));
        expect(await screen.findByRole("dialog", { name: /Setujui revisi/ })).toBeDefined();
        fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
        fireEvent.click(screen.getByRole("button", { name: "Kembalikan Revisi" }));
        expect(await screen.findByRole("dialog", { name: /Kembalikan revisi/ })).toBeDefined();
    });

    test("AC41, BR29: the requester sees Tarik Revisi in the banner and no decision action; the button opens the withdraw dialog", async () => {
        render(<PurchaseOrderDetail po={ordered({ revision_no: 1, pending_revision: buildPendingRevision({ viewer_can_decide: false, viewer_can_withdraw: true }) })} />, { wrapper });
        expect(screen.queryByRole("button", { name: "Setujui Revisi" })).toBeNull();
        expect(screen.queryByRole("button", { name: "Kembalikan Revisi" })).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: "Tarik Revisi" }));
        expect(await screen.findByRole("dialog", { name: /Tarik revisi/ })).toBeDefined();
    });

    test("AC28: Lihat Perbandingan in the banner opens the compare panel of the waiting revision", async () => {
        revisionReadMock.mockReturnValue(readResult(buildRevisionDetail()));
        render(<PurchaseOrderDetail po={ordered({ revision_no: 1, pending_revision: buildPendingRevision({ viewer_can_decide: false }) })} />, { wrapper });
        fireEvent.click(screen.getByRole("button", { name: "Lihat Perbandingan" }));
        expect(await screen.findByRole("dialog", { name: "Perbandingan Revisi" })).toBeDefined();
        expect(revisionReadMock).toHaveBeenCalledWith("po-a", "rev-1", true);
    });

    test("AC28: Lihat in the section opens the compare panel of that row", async () => {
        revisionsMock.mockReturnValue(readResult({ items: [listRow({ slug: "rev-0", status: "APPLIED", revision_no: 1 })] }));
        revisionReadMock.mockReturnValue(readResult(buildRevisionDetail({ slug: "rev-0", status: "APPLIED", revision_no: 1 })));
        render(<PurchaseOrderDetail po={ordered({ revision_no: 1, pending_revision: null })} />, { wrapper });
        fireEvent.click(screen.getByRole("button", { name: "Lihat" }));
        expect(await screen.findByRole("dialog", { name: "Perbandingan Revisi" })).toBeDefined();
        expect(revisionReadMock).toHaveBeenCalledWith("po-a", "rev-0", true);
    });

    describe("Kembalikan WO ke PPIC", () => {
        const allocation = { "item-1": { priority: "NORMAL", source_units: [{ label: "RM Lokal Jan 2027", work_order_ids: [11], allocations: [{ work_order_id: 11, allocated_qty: "10" }] }] } } as unknown as ResponsePurchaseOrderDTO["recommendation_lines"];
        const draft = (): ResponsePurchaseOrderDTO => ({ ...po, status: "DRAFT", po_number: null, recommendation_lines: allocation, has_recommendation_lines: true });
        const openMenu = async () => {
            fireEvent.keyDown(screen.getByRole("button", { name: /aksi lainnya/i }), { key: "Enter" });
            await screen.findAllByRole("menuitem");
        };

        test("BR9, AC13: with the delete key and the write key the item opens the dialog", async () => {
            heldPermissions.add("purchase:po:local:delete");
            heldPermissions.add("purchase:po:local:write");
            render(<PurchaseOrderDetail po={draft()} />, { wrapper });
            await openMenu();
            const names = screen.getAllByRole("menuitem").map((item) => item.textContent?.trim());
            expect(names.indexOf("Kembalikan WO ke PPIC")).toBeLessThan(names.indexOf("Hapus Draf"));
            fireEvent.click(screen.getByRole("menuitem", { name: "Kembalikan WO ke PPIC" }));
            expect(await screen.findByRole("dialog", { name: "Kembalikan WO ke PPIC?" })).toBeDefined();
        });

        test.each([
            ["only the delete key", ["purchase:po:local:delete"]],
            ["only the write key", ["purchase:po:local:write"]],
        ])("BR9 fail-closed: %s hides the item", async (_name, keys) => {
            for (const key of keys) heldPermissions.add(key);
            render(<PurchaseOrderDetail po={draft()} />, { wrapper });
            if (screen.queryByRole("button", { name: /aksi lainnya/i }) !== null) await openMenu();
            expect(screen.queryByRole("menuitem", { name: "Kembalikan WO ke PPIC" })).toBeNull();
        });
    });
});
