// @vitest-environment jsdom
import { describe, test, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ResetConfirmDialog } from "@/features/forecast/rm/components/reset-confirm-dialog";

vi.mock("@/features/forecast/rm/rm.service", () => ({ resetByRm: vi.fn() }));

describe("ResetConfirmDialog (RM)", () => {
    test("renders the RM name in the confirmation copy", () => {
        const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        render(
            <QueryClientProvider client={qc}>
                <ResetConfirmDialog open onOpenChange={vi.fn()} rm_slug="kain-katun" rm_name="Kain Katun" month={1} year={2026} />
            </QueryClientProvider>,
        );
        expect(screen.getByText(/Kain Katun/)).toBeTruthy();
    });
});