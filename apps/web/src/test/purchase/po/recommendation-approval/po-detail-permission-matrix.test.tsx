// @vitest-environment jsdom
// T65 sweep (L230, FA01, FU04, DS-N01): the PO detail rows of the permission matrix of ui.md, rendered per role.
//   - "delete a Draft PO with a reason (`purchase:po:<category>:delete`)": allow for Purchase, deny for every other role.
//   - "see Sumber": the column renders from `recommendation_lines`; the read key reaches the route (see the logic matrix).
// The Hapus Draf dialog itself (the reason field, the messages, DS-M07) is proven in `po-delete-draft-dialog.test.tsx`.
import { beforeEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { PERMISSIONS } from "@/shared/permissions";

class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
}
globalThis.ResizeObserver = ResizeObserverMock;

const heldPermissions = new Set<string>();

vi.mock("@/features/purchase/po/po.service", () => ({
    detail: vi.fn(),
    deleteDraft: vi.fn(),
    list: vi.fn(),
    prodevSources: vi.fn().mockResolvedValue({ items: [] }),
    getPurchaseSettings: vi.fn().mockResolvedValue({ po_approval_enabled: true }),
}));
vi.mock("@/features/purchase/po/receipt/receipt.service", () => ({ create: vi.fn(), reverse: vi.fn() }));
vi.mock("@/features/qc/incoming/incoming.service", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/features/qc/incoming/incoming.service")>()),
    list: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, take: 10, query: {} }),
}));
vi.mock("@/features/warehouse/warehouse.service", () => ({
    list: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, take: 100 }),
}));
vi.mock("@tanstack/react-router", () => ({
    Link: ({ children, to }: { children: ReactNode; to?: string }) => <a href={to}>{children}</a>,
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
vi.mock("@/features/purchase/po/components/po-print", () => ({ printPurchaseOrder: vi.fn() }));

import { PurchaseOrderDetail } from "@/features/purchase/po/components/po-detail";
import { buildPurchaseOrder } from "../fixtures";

const P = PERMISSIONS;
const FORECAST_READ = [P.forecastRm.read, P.prodev.read];

/** `deleteDraft`: the matrix cell "delete a Draft PO with a reason". */
const ROLES: { name: string; keys: string[]; deleteDraft: boolean }[] = [
    { name: "PPIC", keys: [...FORECAST_READ, P.forecastRm.submit, P.forecastRm.workOrderWrite, P.prodev.manage], deleteDraft: false },
    { name: "Manager SC", keys: [...FORECAST_READ, P.forecastRm.approve], deleteDraft: false },
    { name: "Both", keys: [...FORECAST_READ, P.forecastRm.submit, P.forecastRm.approve], deleteDraft: false },
    { name: "Purchase with the delete key", keys: [P.purchase.localRead, P.purchase.localWrite, P.purchase.localDelete, P.purchase.localOrder], deleteDraft: true },
    { name: "Purchase without the delete key", keys: [P.purchase.localRead, P.purchase.localWrite, P.purchase.localOrder], deleteDraft: false },
    { name: "Reader", keys: FORECAST_READ, deleteDraft: false },
    { name: "Admin Forecast", keys: [P.forecastRm.unfinalize], deleteDraft: false },
    { name: "Admin Kurs", keys: [P.master.exchangeRateRefresh], deleteDraft: false },
];

const draft: ResponsePurchaseOrderDTO = {
    ...buildPurchaseOrder({ status: "DRAFT", itemLines: [{ slug: "poi-a", sku: "SHR-10", qty: 3, price: 1000 }] }),
    has_recommendation_lines: true,
    recommendation_lines: { "poi-a": { priority: "PRIORITY", source_units: [{ label: "FFO Januari 2027", work_order_ids: [7] }] } },
};

function wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{children}</QueryClientProvider>;
}

const moreMenuButton = () => screen.queryByRole("button", { name: /aksi lainnya/i });

beforeEach(() => {
    heldPermissions.clear();
});

describe("PO detail of a Recommendation draft: the matrix cell per role (FU04, AC22)", () => {
    test.each(ROLES)("$name: the menu item 'Hapus Draf' shows only for the delete key (allow: $deleteDraft)", async ({ keys, deleteDraft }) => {
        for (const key of keys) heldPermissions.add(key);
        render(<PurchaseOrderDetail po={draft} />, { wrapper });
        const button = moreMenuButton();
        if (button) fireEvent.keyDown(button, { key: "Enter" });
        if (deleteDraft) {
            expect(await screen.findByRole("menuitem", { name: "Hapus Draf" })).toBeDefined();
        } else {
            // Wait one tick so a late menu would show before the check.
            await waitFor(() => expect(screen.queryByRole("menuitem", { name: "Hapus Draf" })).toBeNull());
        }
    });

    test("Given a Purchase reader, then the column 'Sumber' shows the source unit and the Priority of the line (AC15c, AC29)", () => {
        heldPermissions.add(P.purchase.localRead);
        render(<PurchaseOrderDetail po={draft} />, { wrapper });
        fireEvent.click(screen.getByRole("button", { name: "Lihat Rincian" }));
        expect(screen.getByRole("columnheader", { name: "Sumber" })).toBeDefined();
        expect(screen.getByText("FFO Januari 2027 · WO 7")).toBeDefined();
        expect(screen.getByText("Priority")).toBeDefined();
    });

    test("Given a draft the server marks without Recommendation lines, then 'Hapus Draf' still follows the delete key alone (the reason is optional there)", async () => {
        heldPermissions.add(P.purchase.localRead);
        heldPermissions.add(P.purchase.localDelete);
        const { recommendation_lines: _lines, ...rest } = draft;
        void _lines;
        render(<PurchaseOrderDetail po={{ ...rest, has_recommendation_lines: false }} />, { wrapper });
        fireEvent.keyDown(screen.getByRole("button", { name: /aksi lainnya/i }), { key: "Enter" });
        expect(await screen.findByRole("menuitem", { name: "Hapus Draf" })).toBeDefined();
        expect(screen.queryByRole("columnheader", { name: "Sumber" })).toBeNull();
    });
});
