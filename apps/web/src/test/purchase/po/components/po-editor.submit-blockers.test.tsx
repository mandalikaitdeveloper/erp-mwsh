// @vitest-environment jsdom
import { describe, expect, test, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { buildPurchaseOrder, rmLineSeed } from "../fixtures";

class ResizeObserverMock { observe() {} unobserve() {} disconnect() {} }
globalThis.ResizeObserver = ResizeObserverMock;
HTMLElement.prototype.scrollIntoView = vi.fn();

const setAtomMock = vi.fn();


vi.mock("@/features/purchase/po/use.po", async () => ({
    useFormPurchaseOrder: () => ({ create: { mutateAsync: vi.fn(), isPending: false }, replace: { mutateAsync: vi.fn(), isPending: false } }),
    // The one-page editor submits through the action hook (T41); this test never clicks "Ajukan Persetujuan".
    useActionPurchaseOrder: () => ({ submit: { mutateAsync: vi.fn(), isPending: false }, refreshAfterConflict: vi.fn() }),
    usePurchaseOrderItemOptions: (await import("../fixtures")).emptyEditorDataHooks.itemOptions,
}));
vi.mock("@/features/purchase/po/use.po-supplier-options", async () => ({
    usePurchaseOrderSupplierOptions: (await import("../fixtures")).emptyEditorDataHooks.supplierOptions,
}));
vi.mock("@/features/warehouse/use.warehouse", async () => ({
    useWarehouseQuery: (await import("../fixtures")).emptyEditorDataHooks.warehouseQuery,
}));
vi.mock("@/features/master/exchange-rate/use.exchange-rate", async () => ({
    useExchangeRates: (await import("../fixtures")).emptyEditorDataHooks.exchangeRates,
}));
vi.mock("@/features/master/charge-category/use.charge-category-picker", async () => {
    const { chargeCategorySelectorFake } = await import("../fixtures");
    return { useChargeCategorySelector: chargeCategorySelectorFake([]) };
});
vi.mock("@tanstack/react-router", () => ({ Link: ({ children }: { children: ReactNode }) => <a>{children}</a>, useNavigate: () => vi.fn() }));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: () => true, hasAll: () => true, hasAny: () => true }) }));
vi.mock("jotai", async () => {
    const actual = await vi.importActual<typeof import("jotai")>("jotai");
    return { ...actual, useSetAtom: () => setAtomMock };
});

import { PurchaseOrderEditor } from "@/features/purchase/po/components/form/po-editor";

function wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })}>{children}</QueryClientProvider>;
}

const base = buildPurchaseOrder({ itemLines: [rmLineSeed("rm-b", 10, 5)] });
const revisionBlocker: NonNullable<ResponsePurchaseOrderDTO["blockers"]>[number] = { cause: "RECOMMENDATION_IN_REVISION", owners: ["PPIC"], action: "WAIT_PPIC_REVISION", item_slugs: ["poi-rm-b"] };
const submitButton = () => screen.getByRole("button", { name: "Ajukan Persetujuan" }) as HTMLButtonElement;

// BB74 (AC21): the edit page follows the same submit blocker state as the detail (IN_APPROVAL is no submit cause).
describe("submit button of the editor follows the blockers (BB74)", () => {
    test("a draft with a submit cause cannot be submitted in edit mode", () => {
        render(<PurchaseOrderEditor initial={{ ...base, blockers: [revisionBlocker] }} />, { wrapper });
        expect(submitButton().disabled).toBe(true);
    });

    test("a draft without blockers can be submitted in edit mode", () => {
        render(<PurchaseOrderEditor initial={{ ...base, blockers: [] }} />, { wrapper });
        expect(submitButton().disabled).toBe(false);
    });

    test("an IN_APPROVAL blocker alone does not disable the button", () => {
        render(<PurchaseOrderEditor initial={{ ...base, blockers: [{ cause: "IN_APPROVAL", owners: ["PO_APPROVER"], action: "VIEW_APPROVAL", item_slugs: [] }] }} />, { wrapper });
        expect(submitButton().disabled).toBe(false);
    });
});
