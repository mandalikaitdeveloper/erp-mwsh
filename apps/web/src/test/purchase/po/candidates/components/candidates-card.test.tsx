/** @vitest-environment jsdom */
import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: () => true }) }));

import { apiFetch } from "@/lib/api";
import { PurchaseOrderCandidatesCard } from "@/features/purchase/po/candidates/components/candidates-card";

const apiFetchMock = vi.mocked(apiFetch);

function wrapper({ children }: { children: ReactNode }) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

beforeEach(() => {
    apiFetchMock.mockReset();
});

describe("PurchaseOrderCandidatesCard", () => {
    test("renders candidate rows", async () => {
        apiFetchMock.mockResolvedValueOnce([
            {
                rm_slug: "rm-a", rm_code: "RM-A", rm_name: "RM A", uom: "KG",
                month: 8, year: 2026, approved_qty: 120,
                supplier_slug: "supplier-local", supplier_name: "Supplier Local", source: "LOCAL",
            },
        ]);
        render(<PurchaseOrderCandidatesCard category="LOCAL" />, { wrapper });
        expect(await screen.findByText("RM A")).toBeDefined();
        // qty renders inline as "RM-A · 120 KG" in one text node, not an
        // isolated "120" — match the substring instead of an exact string.
        expect(screen.getByText(/120/)).toBeDefined();
    });

    test("renders empty state when there are no candidates", async () => {
        apiFetchMock.mockResolvedValueOnce([]);
        render(<PurchaseOrderCandidatesCard category="LOCAL" />, { wrapper });
        expect(await screen.findByText(/tidak ada rm/i)).toBeDefined();
    });

    test("renders error state with retry", async () => {
        apiFetchMock.mockRejectedValueOnce(new Error("network"));
        render(<PurchaseOrderCandidatesCard category="LOCAL" />, { wrapper });
        expect(await screen.findByRole("button", { name: /coba lagi/i })).toBeDefined();
    });
});
