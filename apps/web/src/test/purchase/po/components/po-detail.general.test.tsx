// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";

class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
}
globalThis.ResizeObserver = ResizeObserverMock;

const heldPermissions = new Set<string>();

vi.mock("@/features/purchase/po/po.service", () => ({
    detail: vi.fn(), deleteDraft: vi.fn(), list: vi.fn(),
    getPurchaseSettings: vi.fn().mockResolvedValue({ po_approval_enabled: true }),
}));
vi.mock("@/features/purchase/po/receipt/receipt.service", () => ({
    reverse: vi.fn(), receiveGeneral: vi.fn(), reverseGeneral: vi.fn(),
}));
vi.mock("@/features/warehouse/warehouse.service", () => ({
    list: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, take: 100 }),
}));
vi.mock("@tanstack/react-router", () => ({
    Link: ({ children, to }: { children: ReactNode; to?: string }) => <a data-to={to}>{children}</a>,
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
vi.mock("jotai", async (importOriginal) => {
    const actual = await importOriginal<typeof import("jotai")>();
    return { ...actual, useSetAtom: () => vi.fn() };
});

import { PurchaseOrderDetail } from "@/features/purchase/po/components/po-detail";
import { buildPurchaseOrder } from "../fixtures";

type Item = NonNullable<ResponsePurchaseOrderDTO["items"]>[number];
type Receipt = NonNullable<ResponsePurchaseOrderDTO["receipts"]>[number];

const generalReceipt: Receipt = {
    slug: "rcv-g", receipt_number: "RCV-202611-0007", type: "RECEIPT", warehouse: null,
    receipt_date: new Date("2026-11-16"), original_receipt_slug: null, created_by: "a@test.local", created_at: new Date("2026-11-16"),
    items: [{
        slug: "rcv-g-i", po_item_slug: "poi-kertas", rm: { slug: "kertas", code: "KERTAS", name: "Kertas A4", uom: "kg" },
        type: "RECEIPT", qty: 3, missing_qty: 0, over_receipt_reason: null, reversal_reason: null, reversal_of_item_slug: null,
        reversed_by_item_slug: null, is_reversible: true, created_by: "a@test.local", created_at: new Date("2026-11-16"),
    }],
};

function mixedPo(options: { generalOpen?: number; roleOpen?: number; receipts?: Receipt[] } = {}): ResponsePurchaseOrderDTO {
    const base = buildPurchaseOrder({
        status: "ORDERED",
        items: [{ rmSlug: "kertas", name: "Kertas A4", qty: 10, price: 5 }, { rmSlug: "alkohol", name: "Alkohol", qty: 10, price: 8 }],
    });
    const { generalOpen = 10, roleOpen = 10 } = options;
    const items = (base.items ?? []).map((item): Item => item.rm.slug === "kertas"
        ? { ...item, open_qty: generalOpen, rm: { ...item.rm, item_kind: "GENERAL" } }
        : { ...item, open_qty: roleOpen });
    return { ...base, category: "LOCAL", version: 4, items, receipts: options.receipts ?? [] };
}

function wrapper({ children }: { children: ReactNode }) {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

describe("PurchaseOrderDetail general lines (IM25)", () => {
    beforeEach(() => {
        heldPermissions.clear();
        heldPermissions.add("purchase:po:local:receive");
        heldPermissions.add("purchase:po:local:reverse");
        heldPermissions.add("qc:incoming:create");
    });

    test("a general line shows Tanpa QC and a Terima action that opens the general receipt dialog", async () => {
        render(<PurchaseOrderDetail po={mixedPo()} />, { wrapper });

        expect(screen.getByText("Tanpa QC")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Terima Kertas A4" }));

        expect(await screen.findByRole("dialog", { name: "Terima Barang Umum" })).toBeTruthy();
    });

    test("Terima needs the category receive key", () => {
        heldPermissions.delete("purchase:po:local:receive");
        render(<PurchaseOrderDetail po={mixedPo()} />, { wrapper });

        expect(screen.queryByRole("button", { name: "Terima Kertas A4" })).toBeNull();
    });

    test("Terima disappears once the general line has no open quantity", () => {
        render(<PurchaseOrderDetail po={mixedPo({ generalOpen: 0 })} />, { wrapper });

        expect(screen.queryByRole("button", { name: "Terima Kertas A4" })).toBeNull();
    });

    test("the QC arrival button and dialog ignore general lines", async () => {
        const { unmount } = render(<PurchaseOrderDetail po={mixedPo({ roleOpen: 0 })} />, { wrapper });
        expect(screen.queryByRole("button", { name: "Terima Barang" })).toBeNull();
        unmount();

        render(<PurchaseOrderDetail po={mixedPo()} />, { wrapper });
        fireEvent.click(screen.getByRole("button", { name: "Terima Barang" }));
        const dialog = await screen.findByRole("dialog");
        expect(within(dialog).queryByText("Kertas A4")).toBeNull();
        expect(within(dialog).getAllByText("Alkohol").length).toBeGreaterThan(0);
    });

    test("a general receipt offers Batalkan penerimaan with a reason dialog", async () => {
        render(<PurchaseOrderDetail po={mixedPo({ receipts: [generalReceipt] })} />, { wrapper });

        fireEvent.click(screen.getByRole("button", { name: "Batalkan penerimaan RCV-202611-0007" }));

        expect(await screen.findByRole("dialog", { name: "Batalkan penerimaan RCV-202611-0007?" })).toBeTruthy();
        expect(screen.getByLabelText("Alasan pembatalan penerimaan")).toBeTruthy();
    });
});
