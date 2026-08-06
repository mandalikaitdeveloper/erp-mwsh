// @vitest-environment jsdom
import { describe, test, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { FinalizeForecastRmDialog } from "@/features/forecast/rm/components/finalize-dialog";
import { vi } from "vitest";

vi.mock("@/features/forecast/rm/rm.service", () => ({ finalize: vi.fn() }));

describe("FinalizeForecastRmDialog", () => {
    test("renders the finalize warning copy", () => {
        const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        render(
            <QueryClientProvider client={qc}>
                <FinalizeForecastRmDialog open onOpenChange={vi.fn()} defaultMonth={1} defaultYear={2026} />
            </QueryClientProvider>,
        );
        expect(screen.getByText(/Finalize Periode Forecast RM/i)).toBeTruthy();
    });
});