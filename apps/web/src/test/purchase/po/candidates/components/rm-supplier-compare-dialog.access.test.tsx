/** @vitest-environment jsdom */
// P1-R1-F5 and P2-R1-F6: the supplier lookup needs the PO read key (api.md:249). Without it the dialog sends no supplier GET
// and no add-to-draft POST, and it shows one access reason where the user meets the restriction (R37).
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), apiFetch: vi.fn() }));
let granted = new Set<string>();
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: (permission: string) => granted.has(permission) }) }));

import { ApiClientError, apiFetch } from "@/lib/api";
import { RmSupplierCompareDialog } from "@/features/purchase/po/candidates/components/rm-supplier-compare-dialog";
import { PERMISSIONS } from "@/shared/permissions";
import { itemFields, itemIdOf } from "../item-fixtures";

const apiFetchMock = vi.mocked(apiFetch);
const ITEM_ID = itemIdOf("rm-a");
const SUPPLIERS_PATH = `/purchase/po/candidates/fragrance/${ITEM_ID}/suppliers`;
const suppliersBody = { ...itemFields("rm-a", "RM A", "RM-A"), suppliers: [{ supplier_slug: "sup-a", supplier_code: "SUP-A", supplier_name: "Supplier A", currency: "IDR", unit_price: 1000, min_buy: 5, lead_time: 3, is_preferred: true, merge_draft: null }] };
const paths = () => apiFetchMock.mock.calls.map(([path]) => String(path));
const writes = () => apiFetchMock.mock.calls.filter(([, options]) => (options as { method?: string } | undefined)?.method === "POST");

let client: QueryClient;
const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
const dialog = () => (
    <RmSupplierCompareDialog scope="FRAGRANCE" itemId={ITEM_ID} defaultQty={30} open onOpenChange={() => {}} createPerm={PERMISSIONS.purchase.fragranceWrite} />
);

beforeEach(() => {
    apiFetchMock.mockReset();
    apiFetchMock.mockImplementation((path) => {
        if (String(path) === SUPPLIERS_PATH) return Promise.resolve(suppliersBody);
        return Promise.reject(new Error(`unexpected ${String(path)}`));
    });
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    granted = new Set();
});
afterEach(() => {
    cleanup();
    client.clear();
});

describe("RmSupplierCompareDialog without the PO read key (R37)", () => {
    test("the write key alone sends no supplier GET and no POST, and shows one read reason", async () => {
        granted = new Set([PERMISSIONS.purchase.fragranceWrite]);
        render(dialog(), { wrapper });

        expect(await screen.findByText("Perlu akses baca PO Fragrance")).toBeDefined();
        await new Promise((resolve) => setTimeout(resolve, 30));
        expect(paths().filter((path) => path.endsWith("/suppliers"))).toHaveLength(0);
        expect(screen.queryByRole("button", { name: /Tambah ke PO/ })).toBeNull();
        expect(screen.queryByText("Gagal memuat data supplier")).toBeNull();
        expect(screen.getAllByText(/^Perlu akses/)).toHaveLength(1);
        expect(writes()).toHaveLength(0);
    });

    test("no key at all gives the read reason first, never the write reason", async () => {
        render(dialog(), { wrapper });
        expect(await screen.findByText("Perlu akses baca PO Fragrance")).toBeDefined();
        expect(screen.queryByText("Perlu akses tulis PO Fragrance")).toBeNull();
        expect(paths().filter((path) => path.endsWith("/suppliers"))).toHaveLength(0);
    });

    test("a 403 of the supplier read shows the read reason, not the load error", async () => {
        granted = new Set([PERMISSIONS.purchase.fragranceRead, PERMISSIONS.purchase.fragranceWrite]);
        apiFetchMock.mockImplementation((path) => String(path) === SUPPLIERS_PATH
            ? Promise.reject(new ApiClientError(403, "Forbidden", { code: "FORBIDDEN" }))
            : Promise.reject(new Error(`unexpected ${String(path)}`)));
        render(dialog(), { wrapper });

        expect(await screen.findByText("Perlu akses baca PO Fragrance")).toBeDefined();
        expect(screen.queryByText("Gagal memuat data supplier")).toBeNull();
        expect(screen.queryByRole("button", { name: /coba lagi/i })).toBeNull();
    });

    test("the read key lost while the sheet is open hides the cached suppliers and sends nothing", async () => {
        granted = new Set([PERMISSIONS.purchase.fragranceRead, PERMISSIONS.purchase.fragranceWrite]);
        const view = render(dialog(), { wrapper });
        const add = await screen.findByRole("button", { name: "Tambah ke PO Supplier A" });
        expect((add as HTMLButtonElement).disabled).toBe(false);

        granted = new Set([PERMISSIONS.purchase.fragranceWrite]);
        view.rerender(dialog());

        expect(await screen.findByText("Perlu akses baca PO Fragrance")).toBeDefined();
        expect(screen.queryByRole("button", { name: "Tambah ke PO Supplier A" })).toBeNull();
        expect(writes()).toHaveLength(0);
    });

    test("the read key and the write key still list the suppliers (regression)", async () => {
        granted = new Set([PERMISSIONS.purchase.fragranceRead, PERMISSIONS.purchase.fragranceWrite]);
        render(dialog(), { wrapper });
        const add = await screen.findByRole("button", { name: "Tambah ke PO Supplier A" });
        expect((add as HTMLButtonElement).disabled).toBe(false);
        expect(screen.queryByText(/^Perlu akses/)).toBeNull();
    });
});
