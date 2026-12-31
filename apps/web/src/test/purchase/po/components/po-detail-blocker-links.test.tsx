// @vitest-environment jsdom
// Live QA decision 2026-12-28: a blocker action of a DRAFT detail links to the field on the edit page; VIEW_APPROVAL scrolls.
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { getDefaultStore } from "jotai";
import { actAsTokenAtom } from "@/features/auth/auth.store";
import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { buildPurchaseOrder, rmLineSeed } from "../fixtures";

class ResizeObserverMock { observe() {} unobserve() {} disconnect() {} }
globalThis.ResizeObserver = ResizeObserverMock;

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
    Link: ({ children, to, search, params }: { children: ReactNode; to?: string; search?: Record<string, unknown>; params?: Record<string, unknown> }) => (
        <a href={to} data-to={to} data-search={JSON.stringify(search ?? {})} data-params={JSON.stringify(params ?? {})}>{children}</a>
    ),
    useNavigate: () => vi.fn(),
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

import { scrollToApproval } from "@/features/purchase/po/components/po-blocker-strip";
import { PurchaseOrderDetail } from "@/features/purchase/po/components/po-detail";

const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{children}</QueryClientProvider>
);
const WRITE_KEYS = ["purchase:po:local:read", "purchase:po:local:write", "supplier:read", "warehouse:read", "master:charge_category:read", "purchase:po:local:order"];
const draft = (over: Partial<ResponsePurchaseOrderDTO> = {}): ResponsePurchaseOrderDTO => ({
    ...buildPurchaseOrder({ itemLines: [rmLineSeed("rm-a", 10, 1000)] }),
    slug: "po-a",
    version: 3,
    ...over,
});
const searchOf = (element: HTMLElement) => JSON.parse(element.closest("a")!.getAttribute("data-search")!) as Record<string, unknown>;

beforeEach(() => {
    heldPermissions.clear();
    for (const key of WRITE_KEYS) heldPermissions.add(key);
});

describe("PO detail blocker action links", () => {
    test("the compact requirements target shipping and terms only for draft editors", () => {
        const po = draft({ blockers: [
            { cause: "ETA_MISSING", owners: ["PURCHASE_STAFF"], action: "FILL_ETA", item_slugs: [] },
            { cause: "PAYMENT_TERMS_INVALID", owners: ["PURCHASE_STAFF"], action: "SET_PAYMENT_TERMS", item_slugs: [] },
        ] });
        const { rerender } = render(<PurchaseOrderDetail po={po} />, { wrapper });
        expect(searchOf(screen.getByRole("link", { name: "Lengkapi Draf" }))).toEqual({ edit: "po-charges", focus: "FILL_ETA" });
        expect(searchOf(screen.getByRole("link", { name: "Atur Termin" }))).toEqual({ edit: "po-charges", focus: "SET_PAYMENT_TERMS" });
        heldPermissions.delete("purchase:po:local:write");
        rerender(<PurchaseOrderDetail po={po} />);
        expect(screen.queryByRole("link", { name: "Lengkapi Draf" })).toBeNull();
        expect(screen.queryByRole("link", { name: "Atur Termin" })).toBeNull();
    });

    test("a DRAFT with ETA_MISSING shows 'Isi ETA' as a link to detail edit mode with focus=FILL_ETA", () => {
        render(<PurchaseOrderDetail po={draft({ blockers: [{ cause: "ETA_MISSING", owners: ["PURCHASE_STAFF"], action: "FILL_ETA", item_slugs: [] }] })} />, { wrapper });
        const link = screen.getByRole("link", { name: "Isi ETA" });
        expect(link.getAttribute("data-to")).toBe("/purchase/po/$slug");
        expect(searchOf(link)).toEqual({ edit: "po-charges", focus: "FILL_ETA" });
    });

    test("a line cause carries the first slug as line", () => {
        render(<PurchaseOrderDetail po={draft({ blockers: [{ cause: "LINES_INCOMPLETE", owners: ["PURCHASE_STAFF"], action: "COMPLETE_LINES", item_slugs: ["poi-rm-a", "poi-b"] }] })} />, { wrapper });
        expect(searchOf(screen.getByRole("link", { name: "Lengkapi qty dan harga baris" }))).toEqual({ edit: "po-lines", focus: "COMPLETE_LINES", line: "poi-rm-a" });
    });

    // draft-move-panel ui.md → PO detail (AC18): the action of SUPPLIER_INACTIVE opens the panel "Ubah Supplier".
    test("CHANGE_SUPPLIER shows 'Ubah Supplier' as a button that opens the panel with every line", () => {
        const onOpenPanel = vi.fn();
        render(<PurchaseOrderDetail onOpenPanel={onOpenPanel} po={draft({ blockers: [{ cause: "SUPPLIER_INACTIVE", owners: ["PURCHASE_STAFF"], action: "CHANGE_SUPPLIER", item_slugs: [] }] })} />, { wrapper });
        const button = screen.getByRole("button", { name: "Ubah Supplier" });
        fireEvent.click(button);
        expect(onOpenPanel.mock.calls).toEqual([[{ kind: "move", slug: "po-a", opener: button }]]);
        expect(screen.queryByText(/Hapus draft dan buat PO/)).toBeNull();
    });

    test("without the write right CHANGE_SUPPLIER stays text", () => {
        heldPermissions.delete("purchase:po:local:write");
        render(<PurchaseOrderDetail onOpenPanel={vi.fn()} po={draft({ blockers: [{ cause: "SUPPLIER_INACTIVE", owners: ["PURCHASE_STAFF"], action: "CHANGE_SUPPLIER", item_slugs: [] }] })} />, { wrapper });
        expect(screen.queryByRole("button", { name: "Ubah Supplier" })).toBeNull();
        expect(screen.getByText(/Aksi: Ubah Supplier/)).toBeDefined();
    });

    test("without the edit right the action stays text", () => {
        heldPermissions.delete("purchase:po:local:write");
        render(<PurchaseOrderDetail po={draft({ blockers: [{ cause: "ETA_MISSING", owners: ["PURCHASE_STAFF"], action: "FILL_ETA", item_slugs: [] }] })} />, { wrapper });
        expect(screen.queryByRole("link", { name: "Isi ETA" })).toBeNull();
        expect(screen.getByText(/Aksi: Isi ETA/)).toBeDefined();
    });

    test("VIEW_APPROVAL keeps the approval history target when decisions exist", () => {
        render(<><section id="po-approval-progress" /><section id="po-approval"><h2>Riwayat Persetujuan</h2></section></>);
        const history = document.getElementById("po-approval")!;
        history.scrollIntoView = vi.fn();
        scrollToApproval();
        expect(history.scrollIntoView).toHaveBeenCalledTimes(1);
    });

    test("VIEW_APPROVAL targets progress when no approval history exists", () => {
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
            expect((scrollIntoView.mock.contexts[0] as HTMLElement).id).toBe("po-approval-progress");
        } finally {
            HTMLElement.prototype.scrollIntoView = original;
        }
    });
});

describe("PO detail act-as (ui.md: Ajukan Persetujuan hidden under act-as, BR12)", () => {
    afterEach(() => getDefaultStore().set(actAsTokenAtom, null));

    test("with the act-as token set, the DRAFT detail has no Ajukan Persetujuan but keeps Ubah Draf", () => {
        getDefaultStore().set(actAsTokenAtom, "act-as-token");
        render(<PurchaseOrderDetail po={draft({ blockers: [] })} />, { wrapper });
        expect(screen.queryByRole("button", { name: "Ajukan Persetujuan" })).toBeNull();
        expect(screen.queryByText("Draf siap diajukan")).toBeNull();
        expect(screen.getByRole("button", { name: "Ubah Draf" })).toBeDefined();
    });

    test("without act-as, a user with the order key sees Ajukan Persetujuan", () => {
        render(<PurchaseOrderDetail po={draft({ blockers: [] })} />, { wrapper });
        expect(screen.getByRole("button", { name: "Ajukan Persetujuan" })).toBeDefined();
    });
});
