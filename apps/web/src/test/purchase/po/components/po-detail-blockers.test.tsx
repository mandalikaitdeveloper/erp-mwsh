// @vitest-environment jsdom
// PU1 T43 (draft-po-management): the detail of a draft shows the badges, the blocker strip, the markers of its lines, and the
// state of "Ajukan Persetujuan" and "Ubah". AC5, AC12, AC13, AC22 (line marker), AC24, AC28 (detail warning); BR3, BR4, BR10, BR11, BR14.
import { beforeEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { buildPurchaseOrder, rmLineSeed } from "../fixtures";

class ResizeObserverMock { observe() {} unobserve() {} disconnect() {} }
globalThis.ResizeObserver = ResizeObserverMock;

const navigateMock = vi.fn();
const heldPermissions = new Set<string>();

vi.mock("@/features/purchase/po/po.service", () => ({
    detail: vi.fn(),
    list: vi.fn(),
    history: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, take: 20 }),
    prodevSources: vi.fn().mockResolvedValue({ items: [] }),
    getPurchaseSettings: vi.fn().mockResolvedValue({ po_approval_enabled: true }),
}));
vi.mock("@/features/qc/incoming/incoming.service", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/features/qc/incoming/incoming.service")>()),
    list: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, take: 10, query: {} }),
}));
vi.mock("@/features/warehouse/warehouse.service", () => ({ list: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, take: 100 }) }));
vi.mock("@tanstack/react-router", () => ({
    Link: ({ children, to }: { children: ReactNode; to?: string }) => <a href={to} data-to={to}>{children}</a>,
    useNavigate: () => navigateMock,
}));
vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({
        has: (permission: string) => heldPermissions.has(permission),
        hasAny: (permissions: string[]) => permissions.some((permission) => heldPermissions.has(permission)),
        hasAll: (permissions: string[]) => permissions.every((permission) => heldPermissions.has(permission)),
        isSuperAdmin: false,
        perms: [...heldPermissions],
    }),
}));
vi.mock("jotai", async (importOriginal) => ({ ...(await importOriginal<typeof import("jotai")>()), useSetAtom: () => vi.fn() }));
vi.mock("@/features/purchase/po/components/po-print", () => ({ printPurchaseOrder: vi.fn() }));

import { PurchaseOrderDetail } from "@/features/purchase/po/components/po-detail";

const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{children}</QueryClientProvider>
);

const WRITE_KEYS = ["purchase:po:local:read", "purchase:po:local:write", "supplier:read", "warehouse:read", "master:charge_category:read", "purchase:po:local:order"];

type Blocker = NonNullable<ResponsePurchaseOrderDTO["blockers"]>[number];
const THREE_BLOCKERS: Blocker[] = [
    { cause: "ETA_MISSING", owners: ["PURCHASE_STAFF"], action: "FILL_ETA", item_slugs: [] },
    { cause: "PAYMENT_TERMS_INVALID", owners: ["PURCHASE_STAFF"], action: "SET_PAYMENT_TERMS", item_slugs: [] },
    { cause: "LINES_INCOMPLETE", owners: ["PURCHASE_STAFF"], action: "COMPLETE_LINES", item_slugs: ["poi-rm-a"] },
];

const draft = (over: Partial<ResponsePurchaseOrderDTO> = {}): ResponsePurchaseOrderDTO => ({
    ...buildPurchaseOrder({ itemLines: [rmLineSeed("rm-a", 10, 1000)] }),
    slug: "po-a",
    version: 3,
    ...over,
});

beforeEach(() => {
    heldPermissions.clear();
    for (const key of WRITE_KEYS) heldPermissions.add(key);
    navigateMock.mockReset();
});

describe("PO detail badges (BR3, BR4)", () => {
    test("AC5: 2 PRIORITY lines and 1 NON_PRIORITY line show the header badge Mixed Priority and each line its own label", () => {
        const base = buildPurchaseOrder({ itemLines: [rmLineSeed("rm-a", 10, 1000), rmLineSeed("rm-b", 5, 1000), { ...rmLineSeed("rm-a", 3, 1000), slug: "poi-c", sku: "RM-C" }] });
        render(<PurchaseOrderDetail po={{
            ...base, slug: "po-a", priority_summary: "MIXED", source: "FORECAST_WORK_ORDER",
            line_details: {
                "poi-rm-a": { priority: "PRIORITY", priority_origin: "WORK_ORDER", allocated_qty: 10, above_allocation: false },
                "poi-rm-b": { priority: "PRIORITY", priority_origin: "MANUAL", allocated_qty: null, above_allocation: false },
                "poi-c": { priority: "NON_PRIORITY", priority_origin: "MANUAL", allocated_qty: null, above_allocation: false },
            },
        }} />, { wrapper });

        const header = screen.getByRole("heading", { level: 1 }).closest("header")!;
        expect(within(header).getByText("Mixed Priority")).toBeDefined();
        expect(within(header).getByText("Work Order")).toBeDefined();
        expect(within(screen.getByText("RM-A").closest("tr")!).getByText("Priority · Work Order")).toBeDefined();
        expect(within(screen.getByText("RM-B").closest("tr")!).getByText("Priority")).toBeDefined();
        expect(within(screen.getByText("RM-C").closest("tr")!).getByText("Non-Priority")).toBeDefined();
    });

    test("AC24: a legacy WO line without a snapshot and a manual PRIORITY line show Mixed Priority", () => {
        render(<PurchaseOrderDetail po={draft({ priority_summary: "MIXED", source: "MIXED" })} />, { wrapper });
        const header = screen.getByRole("heading", { level: 1 }).closest("header")!;
        expect(within(header).getByText("Mixed Priority")).toBeDefined();
    });

    test("a PO with 0 lines (no priority_summary) shows a source badge and no Priority badge", () => {
        render(<PurchaseOrderDetail po={draft({ priority_summary: null, items: [] })} />, { wrapper });
        const header = screen.getByRole("heading", { level: 1 }).closest("header")!;
        expect(within(header).getByText("Manual")).toBeDefined();
        expect(within(header).queryByText(/priority/i)).toBeNull();
    });
});

describe("PO detail section Riwayat (BR13, T44)", () => {
    test("a draft detail mounts the history read in the section Riwayat", async () => {
        render(<PurchaseOrderDetail po={draft()} />, { wrapper });
        expect(await screen.findByText("Belum ada riwayat")).toBeDefined();
    });
});

describe("PO detail blockers (BR10, BR11)", () => {
    test("AC12: the strip shows 3 blockers with their owner and action, and Ajukan Persetujuan is disabled with the count", () => {
        render(<PurchaseOrderDetail po={draft({ blockers: THREE_BLOCKERS })} />, { wrapper });

        const strip = screen.getByText("ETA belum diisi").closest("ul")!;
        expect(within(strip).getAllByRole("listitem")).toHaveLength(3);
        expect(within(strip).getAllByText(/Pemilik: Staff Purchase/)).toHaveLength(3);
        // The action is a link to the field on the edit page (live QA 2026-12-28): its visible text stays the action text.
        expect(within(strip).getByRole("link", { name: "Isi ETA" })).toBeDefined();
        const submit = screen.getByRole("button", { name: "Ajukan Persetujuan" }) as HTMLButtonElement;
        expect(submit.disabled).toBe(true);
        expect(screen.getByText("3 persyaratan belum terpenuhi")).toBeDefined();
    });

    test("a draft without blockers has no strip and a working Ajukan Persetujuan", async () => {
        render(<PurchaseOrderDetail po={draft({ blockers: [] })} />, { wrapper });
        expect(screen.queryByText(/persyaratan belum terpenuhi/)).toBeNull();
        expect(screen.queryByText("ETA belum diisi")).toBeNull();
        // The button waits for the approval setting, then it works.
        await waitFor(() => expect((screen.getByRole("button", { name: "Ajukan Persetujuan" }) as HTMLButtonElement).disabled).toBe(false));
        expect(screen.getByText("Draf siap diajukan")).toBeDefined();
    });

    test("AC13: a PENDING_APPROVAL PO shows Ubah disabled, the cause, the owner, and Lihat persetujuan", () => {
        render(<PurchaseOrderDetail po={draft({
            status: "PENDING_APPROVAL",
            blockers: [{ cause: "IN_APPROVAL", owners: ["PO_APPROVER"], action: "VIEW_APPROVAL", item_slugs: [] }],
        })} />, { wrapper });

        expect((screen.getByRole("button", { name: "Ubah" }) as HTMLButtonElement).disabled).toBe(true);
        expect(screen.getByText("PO menunggu persetujuan")).toBeDefined();
        expect(screen.getByText(/Draf terkunci selama peninjauan/)).toBeDefined();
        expect(screen.getByText(/Pemilik: Approver PO/)).toBeDefined();
        expect(screen.getByRole("button", { name: "Lihat persetujuan" })).toBeDefined();
        expect(screen.queryByRole("button", { name: "Ubah Draf" })).toBeNull();
        expect(screen.queryByText(/persyaratan belum terpenuhi/)).toBeNull();
    });

    test("Lihat persetujuan scrolls to the section Persetujuan", () => {
        const scrollIntoView = vi.fn();
        const original = HTMLElement.prototype.scrollIntoView;
        HTMLElement.prototype.scrollIntoView = scrollIntoView;
        try {
            render(<PurchaseOrderDetail po={draft({
                status: "PENDING_APPROVAL",
                blockers: [{ cause: "IN_APPROVAL", owners: ["PO_APPROVER"], action: "VIEW_APPROVAL", item_slugs: [] }],
            })} />, { wrapper });
            fireEvent.click(screen.getByRole("button", { name: "Lihat persetujuan" }));
            expect(scrollIntoView).toHaveBeenCalledTimes(1);
        } finally {
            HTMLElement.prototype.scrollIntoView = original;
        }
    });

    test("Ubah Draf starts editing in detail of the draft with no step (BR7)", () => {
        render(<PurchaseOrderDetail po={draft({ blockers: [] })} />, { wrapper });
        fireEvent.click(screen.getByRole("button", { name: "Ubah Draf" }));
        expect(navigateMock).toHaveBeenCalledWith({ to: "/purchase/po/$slug", params: { slug: "po-a" }, search: { edit: "top" }, replace: true });
    });

    test("the detail has no financials sheet: the menu offers no Kelola Biaya dan Termin (N7)", async () => {
        render(<PurchaseOrderDetail po={draft({ blockers: [] })} />, { wrapper });
        fireEvent.keyDown(screen.getByRole("button", { name: "Aksi lainnya" }), { key: "Enter" });
        await screen.findByRole("menuitem", { name: "Cetak PDF" });
        expect(screen.queryByRole("menuitem", { name: "Kelola Biaya dan Termin" })).toBeNull();
    });
});

describe("PO detail blocker of a unit in revision (transaction-control AC21, BR15)", () => {
    const inRevision = (unitLabel: string, itemSlugs: string[], workOrderIds: number[]): Blocker => ({
        cause: "RECOMMENDATION_IN_REVISION",
        owners: ["PPIC"],
        action: "WAIT_PPIC_REVISION",
        item_slugs: itemSlugs,
        details: { unit_label: unitLabel, work_order_ids: workOrderIds },
    });
    const twoLines = (blockers: Blocker[]): ResponsePurchaseOrderDTO => ({
        ...buildPurchaseOrder({ itemLines: [rmLineSeed("rm-a", 10, 1000), rmLineSeed("rm-b", 5, 1000)] }),
        slug: "po-rev",
        version: 3,
        blockers,
    });

    test("AC21: the strip shows the cause with the unit label, owner PPIC, the action, and no link", () => {
        heldPermissions.add("purchase:po:local:order");
        render(<PurchaseOrderDetail po={twoLines([inRevision("RM Lokal Jan 2027", ["poi-rm-a"], [1])])} />, { wrapper });
        const strip = screen.getByText("Menunggu revisi PPIC (RM Lokal Jan 2027)").closest("li")!;
        expect(strip.textContent).toContain("Pemilik: PPIC");
        expect(strip.textContent).toContain("Aksi: Tunggu persetujuan revisi Rekomendasi");
        expect(within(strip).queryByRole("link")).toBeNull();
        expect(within(strip).queryByRole("button")).toBeNull();
    });

    test("AC21: one row per unit shows, and only the line of a unit in revision shows the line marker", () => {
        render(<PurchaseOrderDetail po={twoLines([inRevision("Unit A", ["poi-rm-a"], [1]), inRevision("Unit B", ["poi-rm-a"], [2])])} />, { wrapper });
        expect(screen.getByText("Menunggu revisi PPIC (Unit A)")).toBeDefined();
        expect(screen.getByText("Menunggu revisi PPIC (Unit B)")).toBeDefined();
        expect(within(screen.getByText("RM-A").closest("tr")!).getByText("Menunggu revisi PPIC")).toBeDefined();
        expect(within(screen.getByText("RM-B").closest("tr")!).queryByText("Menunggu revisi PPIC")).toBeNull();
    });

    test("a PO without that cause shows no line marker", () => {
        render(<PurchaseOrderDetail po={twoLines([])} />, { wrapper });
        expect(screen.queryByText("Menunggu revisi PPIC")).toBeNull();
    });
});

describe("PO detail line markers (BR3, BR14, BR6)", () => {
    const woPo = () => ({
        ...buildPurchaseOrder({ itemLines: [{ ...rmLineSeed("rm-a", 12000, 100), }, rmLineSeed("rm-b", 5, 100)] }),
        slug: "po-wo",
        source: "FORECAST_WORK_ORDER" as const,
        priority_summary: "NON_PRIORITY" as const,
    });
    const withDetails = (aboveAllocation: boolean): ResponsePurchaseOrderDTO => {
        const base = woPo();
        return {
            ...base,
            items: base.items?.map((item) => (item.slug === "poi-rm-a" ? { ...item, manual_qty: 2000 } : { ...item, manual_qty: 0 })),
            line_details: {
                "poi-rm-a": { priority: "NON_PRIORITY", priority_origin: "WORK_ORDER", allocated_qty: 10000, above_allocation: aboveAllocation },
                "poi-rm-b": { priority: "NON_PRIORITY", priority_origin: "MANUAL", allocated_qty: null, above_allocation: false },
            },
        };
    };

    test("AC22: the WO line shows the marker Manual 2.000 and a line without allocation shows Manual", () => {
        render(<PurchaseOrderDetail po={withDetails(false)} />, { wrapper });
        expect(within(screen.getByText("RM-A").closest("tr")!).getByText("Manual 2.000")).toBeDefined();
        expect(within(screen.getByText("RM-B").closest("tr")!).getByText("Manual")).toBeDefined();
    });

    test("AC28: above_allocation shows the warning on the line, and the strip does not list it", () => {
        render(<PurchaseOrderDetail po={{ ...withDetails(true), blockers: [] }} />, { wrapper });
        const row = screen.getByText("RM-A").closest("tr")!;
        expect(within(row).getByText("Qty melebihi kebutuhan WO")).toBeDefined();
        expect(within(screen.getByText("RM-B").closest("tr")!).queryByText("Qty melebihi kebutuhan WO")).toBeNull();
        expect(screen.getAllByText("Qty melebihi kebutuhan WO")).toHaveLength(1);
    });

    test("below the allocation no warning shows", () => {
        render(<PurchaseOrderDetail po={withDetails(false)} />, { wrapper });
        expect(screen.queryByText("Qty melebihi kebutuhan WO")).toBeNull();
    });
});
