// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi, type Mock } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { ResponsePurchaseOrderLineSchema, type ResponsePurchaseOrderLineDTO } from "@erp/shared/purchase/po/po.schema";

vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), apiFetch: vi.fn() }));
vi.mock("@tanstack/react-router", () => ({
    Link: ({ children, to }: { children: ReactNode; to?: string }) => <a data-to={to}>{children}</a>,
}));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: () => true, hasAll: () => true }) }));

import { apiFetch } from "@/lib/api";
import { PurchaseOrderItemViewTable } from "@/features/purchase/po/components/po-item-view-table";
import { PurchaseOrderLinesTable } from "@/features/purchase/po/components/po-lines-table";
import { buildPurchaseOrder } from "../fixtures";

const apiFetchMock = apiFetch as Mock<typeof apiFetch>;

const PROJECTION_ID = "0b9e4a52-1f0c-4a6e-8b7e-2f5d3c1a9e10";
const LABEL = /Termasuk Prodev/;

const sentSlugs = () => apiFetchMock.mock.calls.map((call) => String(call[1]?.searchParams?.po_item_slugs));
const calledPaths = () => apiFetchMock.mock.calls.map((call) => call[0]);

/** The server answers for the requested slugs; only `prodevLines` have a Prodev allocation. */
function serverKnows(prodevLines: Record<string, string[]>) {
    apiFetchMock.mockImplementation((_path, options) =>
        Promise.resolve({
            items: String(options?.searchParams?.po_item_slugs)
                .split(",")
                .map((po_item_slug) => ({
                    po_item_slug,
                    projections: (prodevLines[po_item_slug] ?? []).map((name) => ({ projection_id: PROJECTION_ID, name, finished: false })),
                })),
        }),
    );
}

function renderWithClient(ui: ReactNode) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

// A strictly parsed PO detail: the lines carry `items[].slug`.
const detail = buildPurchaseOrder({
    status: "ORDERED",
    itemLines: [
        { slug: "poi-botol", sku: "BTL-100", name: "Botol 100", qty: 100, price: 500 },
        { slug: "poi-parfum", sku: "PRF-01", name: "Parfum", qty: 20, price: 9000 },
    ],
});

function renderDetailTable() {
    return renderWithClient(
        <PurchaseOrderLinesTable items={detail.items} currency={detail.currency} totals={detail} charges={detail.charges ?? []} />,
    );
}

// A strictly parsed lines-page row: the line carries `line.slug`.
const lineRow = (index: number): ResponsePurchaseOrderLineDTO =>
    ResponsePurchaseOrderLineSchema.parse({
        po: {
            slug: `po-${Math.ceil(index / 3)}`,
            po_number: `PO-${Math.ceil(index / 3)}`,
            category: "LOCAL",
            status: "ORDERED",
            currency: "IDR",
            po_date: "2026-09-10T00:00:00.000Z",
            supplier: { slug: "sup-a", code: "SUP-A", name: "Supplier A" },
        },
        line: {
            slug: `line-${index}`,
            item: { id: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`, sku: `SKU-${index}`, name: `Bahan ${index}`, type: "RM" }, unit: { id: 13, name: "KG" },
            item_unit: { id: 13, name: "KG" }, item_unit_ratio: { n: "1", d: "1" }, item_unit_qty: 100,
            ordered_qty: 100, net_received_qty: 40, missing_qty: 10, cancelled_qty: 0, open_qty: 50,
            unit_price: 1000, unit_price_idr: 1000, line_total: 100000, line_total_idr: 100000,
            expected_delivery_date: null, estimated_arrival_date: null, notes: null,
        },
        continues_from_previous: false,
        continues_on_next: false,
    });

const lineRows = (count: number) => Array.from({ length: count }, (_, index) => lineRow(index + 1));

function renderLinesTable(rows: ResponsePurchaseOrderLineDTO[]) {
    return renderWithClient(
        <PurchaseOrderItemViewTable rows={rows} total={rows.length} page={1} pageSize={rows.length} onPageChange={() => undefined} onPageSizeChange={() => undefined} />,
    );
}

beforeEach(() => {
    vi.clearAllMocks();
    serverKnows({});
});

describe("PurchaseOrderLinesTable (PO detail)", () => {
    test("asks once with the slugs of the detail items and labels only the line with a Prodev allocation", async () => {
        serverKnows({ "poi-parfum": ["Grup Aurora"] });
        renderDetailTable();

        const label = await screen.findByText("Termasuk Prodev: Grup Aurora");
        expect(calledPaths()).toEqual(["/purchase/po/prodev-sources"]);
        expect(sentSlugs()).toEqual(["poi-botol,poi-parfum"]);
        expect(screen.getAllByText(LABEL)).toHaveLength(1);
        expect(within(label.closest("tr") as HTMLElement).getByText("Parfum")).toBeDefined();
        expect(within(screen.getByText("Botol 100").closest("tr") as HTMLElement).queryByText(LABEL)).toBeNull();
    });

    test("names every Projection of a line", async () => {
        serverKnows({ "poi-botol": ["Grup Aurora", "Grup Zenith"] });
        renderDetailTable();

        expect(await screen.findByText("Termasuk Prodev: Grup Aurora, Grup Zenith")).toBeDefined();
    });

    test("shows no label when no line has a Prodev allocation", async () => {
        renderDetailTable();

        await waitFor(() => expect(apiFetchMock).toHaveBeenCalledTimes(1));
        expect(screen.queryByText(LABEL)).toBeNull();
    });

    test("still shows the lines when the label call fails", async () => {
        apiFetchMock.mockRejectedValue(new Error("boom"));
        renderDetailTable();

        await waitFor(() => expect(apiFetchMock).toHaveBeenCalledTimes(1));
        expect(screen.getByText("Botol 100")).toBeDefined();
        expect(screen.queryByText(LABEL)).toBeNull();
    });
});

describe("PurchaseOrderItemViewTable (lines page)", () => {
    test("asks once for a page of lines, with the `line.slug` of each row", async () => {
        serverKnows({ "line-2": ["Grup Aurora"] });
        renderLinesTable(lineRows(3));

        const label = await screen.findByText("Termasuk Prodev: Grup Aurora");
        expect(calledPaths()).toEqual(["/purchase/po/prodev-sources"]);
        expect(sentSlugs()).toEqual(["line-1,line-2,line-3"]);
        expect(screen.getAllByText(LABEL)).toHaveLength(1);
        expect(within(label.closest("tr") as HTMLElement).getByText("Bahan 2")).toBeDefined();
    });

    test("asks once per fetched page of 25 lines when more pages are loaded", async () => {
        renderLinesTable(lineRows(30));

        await waitFor(() => expect(apiFetchMock).toHaveBeenCalledTimes(2));
        const [first, second] = sentSlugs().map((slugs) => slugs.split(","));
        expect(first).toHaveLength(25);
        expect(first?.[0]).toBe("line-1");
        expect(first?.[24]).toBe("line-25");
        expect(second).toEqual(["line-26", "line-27", "line-28", "line-29", "line-30"]);
    });

    test("does not ask again when the rows render again", async () => {
        const rows = lineRows(3);
        const view = renderLinesTable(rows);
        await waitFor(() => expect(apiFetchMock).toHaveBeenCalledTimes(1));

        view.rerender(
            <QueryClientProvider client={new QueryClient()}>
                <PurchaseOrderItemViewTable rows={rows} total={3} page={1} pageSize={3} onPageChange={() => undefined} onPageSizeChange={() => undefined} />
            </QueryClientProvider>,
        );

        expect(apiFetchMock).toHaveBeenCalledTimes(1);
    });

    test("shows no label when no line has a Prodev allocation", async () => {
        renderLinesTable(lineRows(3));

        await waitFor(() => expect(apiFetchMock).toHaveBeenCalledTimes(1));
        expect(screen.queryByText(LABEL)).toBeNull();
    });

    test("makes no call for an empty page", () => {
        renderLinesTable([]);

        expect(apiFetchMock).not.toHaveBeenCalled();
    });
});
