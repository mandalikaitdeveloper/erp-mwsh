// @vitest-environment jsdom
import { describe, test, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ResetConfirmDialog } from "@/features/forecast/rm/components/reset-confirm-dialog";

vi.mock("@/features/forecast/rm/rm.service", () => ({ resetByRm: vi.fn() }));

describe("ResetConfirmDialog (RM)", () => {
    test("names the item by SKU and name in the confirmation copy", () => {
        const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        render(
            <QueryClientProvider client={qc}>
                <ResetConfirmDialog open onOpenChange={vi.fn()} item_id="11111111-1111-4111-8111-111111111111" sku="RM-001" name="Kain Katun" month={1} year={2026} />
            </QueryClientProvider>,
        );
        expect(screen.getByText(/Kain Katun/)).toBeTruthy();
        expect(screen.getByText(/RM-001/)).toBeTruthy();
    });
});