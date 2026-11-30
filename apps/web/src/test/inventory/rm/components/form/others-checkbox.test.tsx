// @vitest-environment jsdom
// AC41 (BR14): with FG Forecast active (RM Issuance off) the RM create and edit forms hide the Others
// checkbox, and a save keeps the stored is_others value.
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

global.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
};

const createMock = vi.fn();
const updateMock = vi.fn();
const detailMock = vi.fn();
const issuance = vi.hoisted(() => ({ enabled: true }));
vi.mock("@/features/auth/use.auth", () => ({ useRmIssuanceEnabled: () => issuance.enabled }));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({
    has: () => true,
    hasAny: () => true,
    hasAll: () => true,
}) }));
vi.mock("@/features/inventory/rm/rm.service", () => ({
    create: (...args: unknown[]) => createMock(...args),
    update: (...args: unknown[]) => updateMock(...args),
    detail: (...args: unknown[]) => detailMock(...args),
}));
vi.mock("jotai", async (importOriginal) => {
    const actual = await importOriginal<typeof import("jotai")>();
    return { ...actual, useSetAtom: () => vi.fn() };
});
vi.mock("@/features/master/unit/use.unit-picker", () => ({ useUnitSelector: () => ({ options: [{ value: "Roll", label: "Roll" }], isLoading: false, isError: false, refetch: vi.fn() }) }));
vi.mock("@/features/master/rm-category/use.rm-category", () => ({ useRMCategorySelector: () => ({ options: [], isLoading: false, isError: false, refetch: vi.fn() }) }));
vi.mock("@/features/inventory/rm/components/rm-supplier-table", () => ({ RMSupplierTable: () => null }));

import { CreateRMBody } from "@/features/inventory/rm/components/form/create";
import { EditRMBody } from "@/features/inventory/rm/components/form/edit";

const OTHERS_LABEL = /Others — tanpa resep; pemakaian dari RM Issuance/;

function renderWithQuery(node: React.ReactNode) {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(<QueryClientProvider client={qc}>{node}</QueryClientProvider>);
}

beforeEach(() => {
    createMock.mockReset();
    updateMock.mockReset();
    detailMock.mockReset();
    detailMock.mockResolvedValue({ name: "Lakban OTH-TAPE", slug: "oth-tape", barcode: null, min_stock: null, unit: "Roll", raw_mat_category: null, suppliers: [], is_others: true, z_value: null });
});
afterEach(cleanup);

describe("RM create form — Others checkbox (AC41)", () => {
    test("shows the checkbox when FG Forecast is inactive", () => {
        issuance.enabled = true;
        renderWithQuery(<CreateRMBody />);
        expect(screen.getByRole("checkbox", { name: OTHERS_LABEL })).toBeTruthy();
    });

    test("hides the checkbox when FG Forecast is active, and a save sends is_others false", async () => {
        issuance.enabled = false;
        createMock.mockResolvedValue({ slug: "baru" });
        renderWithQuery(<CreateRMBody />);
        expect(screen.queryByRole("checkbox", { name: OTHERS_LABEL })).toBeNull();
        expect(screen.queryByText(OTHERS_LABEL)).toBeNull();

        fireEvent.change(document.querySelector<HTMLInputElement>('input[name="name"]')!, { target: { value: "Lakban Baru" } });
        fireEvent.click(screen.getByRole("combobox", { name: "Unit (UOM)" }));
        fireEvent.click(await screen.findByRole("option", { name: "Roll" }));
        fireEvent.click(await screen.findByRole("button", { name: "Tambah" }));

        await waitFor(() => expect(createMock).toHaveBeenCalledWith(expect.objectContaining({ name: "Lakban Baru", is_others: false })));
    });
});

describe("RM edit form — Others checkbox (AC41)", () => {
    test("shows the checked checkbox when FG Forecast is inactive", async () => {
        issuance.enabled = true;
        renderWithQuery(<EditRMBody slug="oth-tape" />);
        await screen.findByDisplayValue("Lakban OTH-TAPE");
        await waitFor(() => expect((screen.getByRole("checkbox", { name: OTHERS_LABEL }) as HTMLButtonElement).getAttribute("aria-checked")).toBe("true"));
    });

    test("hides the checkbox when FG Forecast is active, and a save sends the stored is_others true", async () => {
        issuance.enabled = false;
        updateMock.mockResolvedValue({ slug: "oth-tape" });
        renderWithQuery(<EditRMBody slug="oth-tape" />);
        await screen.findByDisplayValue("Lakban OTH-TAPE");
        expect(screen.queryByRole("checkbox", { name: OTHERS_LABEL })).toBeNull();
        expect(screen.queryByText(OTHERS_LABEL)).toBeNull();

        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

        await waitFor(() => expect(updateMock).toHaveBeenCalledWith("oth-tape", expect.objectContaining({ is_others: true })));
    });
});
