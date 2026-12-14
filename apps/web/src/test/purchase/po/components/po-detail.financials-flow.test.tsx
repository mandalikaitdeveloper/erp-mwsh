// @vitest-environment jsdom
// AC4, AC6, AC7, AC8, AC9, AC12: "Ajukan Persetujuan" with the financials sheet. The detail page runs for real over a query, so the
// recap reads the draft that the PATCH returned (review F4). Only the services below the hooks are mocked.
import { beforeEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { ApiClientError } from "@/lib/api";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { buildPurchaseOrder, rmLineSeed } from "../fixtures";

class ResizeObserverMock { observe() {} unobserve() {} disconnect() {} }
globalThis.ResizeObserver = ResizeObserverMock;

const navigateMock = vi.fn();
const detailMock = vi.fn();
const updateFinancialsMock = vi.fn();
const submitMock = vi.fn();
const setAtomMock = vi.fn();
const heldPermissions = new Set<string>();

vi.mock("@/features/purchase/po/po.service", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/features/purchase/po/po.service")>()),
    detail: (...args: unknown[]) => detailMock(...args),
    updateDraftFinancials: (...args: unknown[]) => updateFinancialsMock(...args),
    submitPurchaseOrder: (...args: unknown[]) => submitMock(...args),
    getPurchaseSettings: () => Promise.resolve({ po_approval_enabled: true }),
    getApprovalPolicy: () => Promise.resolve({ po_approval_enabled: true, revision: "persisted:3" }),
}));
vi.mock("@/features/master/charge-category/use.charge-category-picker", async () => {
    const { chargeCategorySelectorFake } = await import("../fixtures");
    return { useChargeCategorySelector: chargeCategorySelectorFake([{ slug: "ongkir", name: "Ongkos kirim", treatment: "LANDED_COST", billed_by: "SUPPLIER" }]) };
});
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
vi.mock("jotai", async (importOriginal) => ({ ...(await importOriginal<typeof import("jotai")>()), useSetAtom: () => setAtomMock }));

import { PurchaseOrderDetail } from "@/features/purchase/po/components/po-detail";
import { NO_TERMS_WARNING } from "@/features/purchase/po/components/actions/submit-financials-recap";
import { poQueries } from "@/features/purchase/po/po.queries";

const WRITE_KEYS = ["purchase:po:local:read", "purchase:po:local:write", "supplier:read", "warehouse:read", "inventory:rm:read", "master:charge_category:read"];

const draft = (over: Partial<ResponsePurchaseOrderDTO> = {}, seed: Parameters<typeof buildPurchaseOrder>[0] = {}): ResponsePurchaseOrderDTO =>
    ({ ...buildPurchaseOrder({ itemLines: [rmLineSeed("rm-a", 10, 1000)], ...seed }), slug: "po-a", version: 4, ...over }) as ResponsePurchaseOrderDTO;

let serverPo: ResponsePurchaseOrderDTO;

function Page() {
    const { data } = useQuery(poQueries.detail("po-a"));
    return data ? <PurchaseOrderDetail po={data} /> : null;
}
const renderPage = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><Page /></QueryClientProvider>);

const enabledSubmit = async () => {
    const button = await screen.findByRole("button", { name: "Ajukan Persetujuan" });
    await waitFor(() => expect((button as HTMLButtonElement).disabled).toBe(false));
    return button;
};

beforeEach(() => {
    heldPermissions.clear();
    for (const key of [...WRITE_KEYS, "purchase:po:local:order"]) heldPermissions.add(key);
    navigateMock.mockReset();
    updateFinancialsMock.mockReset();
    submitMock.mockReset();
    setAtomMock.mockReset();
    serverPo = draft();
    detailMock.mockReset();
    detailMock.mockImplementation(() => Promise.resolve(serverPo));
    submitMock.mockResolvedValue({ ...draft(), status: "PENDING_APPROVAL" });
});

describe("Ajukan Persetujuan with the financials sheet", () => {
    test("AC4: a draft with no charges, terms, or flags opens the sheet first, not the recap", async () => {
        renderPage();
        fireEvent.click(await enabledSubmit());
        expect(await screen.findByRole("dialog", { name: "Biaya dan Termin" })).toBeDefined();
        expect(screen.queryByRole("dialog", { name: "Ajukan Approval" })).toBeNull();
    });

    test("AC6: Simpan dan Lanjut sends the PATCH, then the recap submits with the version of the PATCH response", async () => {
        const saved = draft({ version: 5 }, { payment_terms: [{ percent_of_total: 100, due_date: "2026-12-21T00:00:00.000Z" }] });
        // The detail read keeps returning the old version: the recap must still use the draft of the PATCH response (review F4).
        updateFinancialsMock.mockResolvedValue(saved);
        renderPage();
        fireEvent.click(await enabledSubmit());
        fireEvent.click(await screen.findByRole("button", { name: "Simpan dan Lanjut" }));
        const recap = await screen.findByRole("dialog", { name: "Ajukan Approval" });
        expect(within(recap).getByRole("region", { name: "Biaya dan Termin" }).textContent).toContain("Termin 100%");
        fireEvent.click(await within(recap).findByRole("button", { name: "Ajukan approval" }));
        await waitFor(() => expect(submitMock).toHaveBeenCalledTimes(1));
        expect(updateFinancialsMock).toHaveBeenCalledTimes(1);
        expect(updateFinancialsMock.mock.invocationCallOrder[0]!).toBeLessThan(submitMock.mock.invocationCallOrder[0]!);
        expect(submitMock.mock.calls[0]?.[1]).toMatchObject({ expected_version: 5 });
    });

    test("AC11: the financials save works and the submit fails: the recap says so, and the saved terms stay", async () => {
        const saved = draft({ version: 5 }, { payment_terms: [{ percent_of_total: 100, due_date: "2026-12-21T00:00:00.000Z" }] });
        updateFinancialsMock.mockImplementation(() => { serverPo = saved; return Promise.resolve(saved); });
        // A coded 4xx refusal is final (a bare error would show the unknown-outcome notice of the existing command slot).
        submitMock.mockRejectedValue(new ApiClientError(422, "PO belum lengkap", { code: "PO_INCOMPLETE", details: { missing: [] } }));
        renderPage();
        fireEvent.click(await enabledSubmit());
        fireEvent.click(await screen.findByRole("button", { name: "Simpan dan Lanjut" }));
        const recap = await screen.findByRole("dialog", { name: "Ajukan Approval" });
        fireEvent.click(await within(recap).findByRole("button", { name: "Ajukan approval" }));
        expect(await within(recap).findByText("PO belum lengkap")).toBeDefined();
        expect(within(recap).getByRole("region", { name: "Biaya dan Termin" }).textContent).toContain("Termin 100%");
        expect(updateFinancialsMock).toHaveBeenCalledTimes(1);
    });

    test("the recap says which choices are still open (BR6, review F3)", async () => {
        serverPo = draft({}, { payment_terms: [{ percent_of_total: 100, due_date: "2026-12-21T00:00:00.000Z" }] });
        renderPage();
        fireEvent.click(await enabledSubmit());
        const recap = await screen.findByRole("dialog", { name: "Ajukan Approval" });
        expect(within(recap).getByText("Biaya tambahan: belum diisi")).toBeDefined();
        expect(within(recap).getByText("PPN: belum diisi")).toBeDefined();
    });

    test("AC7: a draft that has terms opens the recap at once", async () => {
        serverPo = draft({}, { payment_terms: [{ percent_of_total: 100, due_date: "2026-12-21T00:00:00.000Z" }] });
        renderPage();
        fireEvent.click(await enabledSubmit());
        const recap = await screen.findByRole("dialog", { name: "Ajukan Approval" });
        expect(within(recap).getByRole("region", { name: "Biaya dan Termin" }).textContent).toContain("Termin 100%");
        expect(within(recap).queryByText(NO_TERMS_WARNING)).toBeNull();
        expect(screen.queryByRole("dialog", { name: "Biaya dan Termin" })).toBeNull();
        expect(updateFinancialsMock).not.toHaveBeenCalled();
    });

    test("AC9: a recap without terms warns that no payment can be recorded", async () => {
        serverPo = draft({ vat_exempt: true });
        renderPage();
        fireEvent.click(await enabledSubmit());
        const recap = await screen.findByRole("dialog", { name: "Ajukan Approval" });
        expect(within(recap).getByText(NO_TERMS_WARNING)).toBeDefined();
        expect(within(recap).getByText("Non-PPN")).toBeDefined();
    });

    test("AC8: a draft menu offers Kelola Biaya dan Termin; a pending PO does not", async () => {
        const { unmount } = renderPage();
        fireEvent.keyDown(await screen.findByRole("button", { name: "Aksi lainnya" }), { key: "Enter" });
        expect(await screen.findByRole("menuitem", { name: "Kelola Biaya dan Termin" })).toBeDefined();
        unmount();
        serverPo = draft({ status: "PENDING_APPROVAL" });
        renderPage();
        fireEvent.keyDown(await screen.findByRole("button", { name: "Aksi lainnya" }), { key: "Enter" });
        await screen.findByRole("menuitem", { name: "Cetak PDF" });
        expect(screen.queryByRole("menuitem", { name: "Kelola Biaya dan Termin" })).toBeNull();
    });

    test("AC12: a buyer without the draft write keys gets no sheet and no menu item; Ajukan opens the recap", async () => {
        for (const key of WRITE_KEYS.filter((item) => item !== "purchase:po:local:read")) heldPermissions.delete(key);
        renderPage();
        fireEvent.keyDown(await screen.findByRole("button", { name: "Aksi lainnya" }), { key: "Enter" });
        await screen.findByRole("menuitem", { name: "Cetak PDF" });
        expect(screen.queryByRole("menuitem", { name: "Kelola Biaya dan Termin" })).toBeNull();
        fireEvent.keyDown(document.body, { key: "Escape" });
        fireEvent.click(await enabledSubmit());
        expect(await screen.findByRole("dialog", { name: "Ajukan Approval" })).toBeDefined();
        expect(screen.queryByRole("dialog", { name: "Biaya dan Termin" })).toBeNull();
    });
});
