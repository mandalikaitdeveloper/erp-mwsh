// @vitest-environment jsdom
import { describe, test, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

global.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
};

const updateMock = vi.fn();
const detailMock = vi.fn();
const setAtomMock = vi.fn();
const permissionState = vi.hoisted(() => ({ permissions: new Set<string>() }));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({
    has: (key: string) => permissionState.permissions.has(key),
    hasAny: (keys: string[]) => keys.some(key => permissionState.permissions.has(key)),
    hasAll: (keys: string[]) => keys.every(key => permissionState.permissions.has(key)),
}) }));
vi.mock("@/features/inventory/rm/rm.service", () => ({
    update: (...args: unknown[]) => updateMock(...args),
    detail: (...args: unknown[]) => detailMock(...args),
}));
vi.mock("jotai", async (importOriginal) => {
    const actual = await importOriginal<typeof import("jotai")>();
    return { ...actual, useSetAtom: () => setAtomMock };
});
vi.mock("@/features/master/unit/use.unit-picker", () => ({ useUnitSelector: () => ({ options: [{ value: "Meter", label: "Meter" }], isLoading: false, isError: false, refetch: vi.fn() }) }));
vi.mock("@/features/master/rm-category/use.rm-category", () => ({ useRMCategorySelector: () => ({ options: [], isLoading: false, isError: false, refetch: vi.fn() }) }));
vi.mock("@/features/inventory/rm/components/rm-supplier-table", () => ({ RMSupplierTable: () => null }));

import { EditRMBody } from "@/features/inventory/rm/components/form/edit";

function renderDialog(onSuccess?: () => void) {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const rendered = render(
        <QueryClientProvider client={qc}>
            <EditRMBody slug="kain-katun" onSuccess={onSuccess} />
        </QueryClientProvider>,
    );
    return { ...rendered, qc };
}

describe("EditRMBody — z_value field", () => {
    beforeEach(() => {
        permissionState.permissions = new Set(["inventory:rm:write", "inventory:rm-forecast:read", "inventory:rm-forecast:write"]);
        updateMock.mockReset();
        detailMock.mockReset();
        setAtomMock.mockReset();
        detailMock.mockResolvedValue({ name: "Kain Katun", slug: "kain-katun", barcode: null, min_stock: null, unit: "Meter", raw_mat_category: null, suppliers: [], is_others: true, z_value: 1.8 });
    });

    test.each(["inventory:rm-forecast:read", "inventory:rm-forecast:write"])("ordinary Master edits omit Z-value when %s is missing", async (missing) => {
        permissionState.permissions.delete(missing);
        updateMock.mockResolvedValue({ slug: "kain-katun" });
        renderDialog();
        await screen.findByDisplayValue("Kain Katun");
        expect(screen.queryByPlaceholderText("Default 1.65")).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
        await waitFor(() => expect(updateMock).toHaveBeenCalled());
        expect(updateMock.mock.calls[0][1]).not.toHaveProperty("z_value");
    });

    test("renders the current z_value in the input", async () => {
        renderDialog();
        const input = await screen.findByPlaceholderText("Default 1.65");
        expect(input).toBeTruthy();
    });
    test("blocks the edit form when backend denies material edit", async () => {
        detailMock.mockResolvedValue({ name: "Kain Katun", slug: "kain-katun", barcode: null, min_stock: null, unit: "Meter", raw_mat_category: null, suppliers: [], is_others: true, z_value: 1.8, can_edit: false });
        renderDialog();
        expect(await screen.findByRole("alert")).toBeTruthy();
        expect(screen.queryByRole("button", { name: "Simpan" })).toBeNull();
        expect(updateMock).not.toHaveBeenCalled();
    });

    test("renders the default z_value when the RM has no value", async () => {
        detailMock.mockResolvedValue({ name: "Kain Katun", slug: "kain-katun", barcode: null, min_stock: null, unit: "Meter", raw_mat_category: null, suppliers: [], is_others: true, z_value: null });

        renderDialog();

        const input = await screen.findByPlaceholderText("Default 1.65") as HTMLInputElement;
        await waitFor(() => expect(input.value).toBe("1.65"));
    });

    test("submits the default z_value when the input is cleared", async () => {
        updateMock.mockResolvedValue({ slug: "kain-katun" });
        renderDialog();

        const input = await screen.findByPlaceholderText("Default 1.65") as HTMLInputElement;
        await waitFor(() => expect(input.value).toBe("1.8"));
        fireEvent.change(input, { target: { value: "" } });
        fireEvent.click(await screen.findByRole("button", { name: "Simpan" }));

        await waitFor(() => expect(updateMock).toHaveBeenCalledWith(
            "kain-katun",
            expect.objectContaining({ z_value: 1.65 }),
        ));
    });

    test("saves through the RM update mutation, invalidates RM queries, then calls onSuccess", async () => {
        updateMock.mockResolvedValue({ slug: "kain-katun" });
        const onSuccess = vi.fn();
        const { qc } = renderDialog(onSuccess);
        const invalidateQueries = vi.spyOn(qc, "invalidateQueries");

        fireEvent.change(document.querySelector<HTMLInputElement>('input[name="name"]')!, { target: { value: "Kain Katun" } });
        fireEvent.click(screen.getByRole("combobox", { name: "Unit (UOM)" }));
        fireEvent.click(await screen.findByRole("option", { name: "Meter" }));
        fireEvent.click(await screen.findByRole("button", { name: "Simpan" }));

        await waitFor(() => expect(updateMock).toHaveBeenCalledWith("kain-katun", expect.objectContaining({ name: "Kain Katun" })));
        await waitFor(() => expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ["inventory.rm"], type: "all" }));
        await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1));
        expect(invalidateQueries.mock.invocationCallOrder[0]).toBeLessThan(onSuccess.mock.invocationCallOrder[0]!);
    });
});
