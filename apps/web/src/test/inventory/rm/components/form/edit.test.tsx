// @vitest-environment jsdom
import { describe, test, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

global.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
};

const updateMock = vi.fn();
vi.mock("../../../../features/inventory/rm/use.rm", () => ({
    useInventoryRM: () => ({ rm: { name: "Kain Katun", slug: "kain-katun", unit: "Meter", suppliers: [], is_can_forecast: true, z_value: 1.8 } }),
    useFormInventoryRM: () => ({ update: { mutateAsync: updateMock, isPending: false } }),
}));
vi.mock("@/features/master/unit/use.unit-picker", () => ({ useUnitSelector: () => ({ options: [], isLoading: false, isError: false, refetch: vi.fn() }) }));
vi.mock("@/features/master/rm-category/use.rm-category", () => ({ useRMCategorySelector: () => ({ options: [], isLoading: false, isError: false, refetch: vi.fn() }) }));

import { EditRMBody } from "@/features/inventory/rm/components/form/edit";

function renderDialog() {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
        <QueryClientProvider client={qc}>
            <EditRMBody slug="kain-katun" />
        </QueryClientProvider>,
    );
}

describe("EditRMBody — z_value field", () => {
    test("renders the current z_value in the input", async () => {
        renderDialog();
        const input = await screen.findByPlaceholderText("Default 1.65");
        expect(input).toBeTruthy();
    });
});