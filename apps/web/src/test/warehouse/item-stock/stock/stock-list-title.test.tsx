/** @vitest-environment jsdom */
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PageTitleProvider, useCurrentPageTitle } from "@/components/providers/page-title";
import { StockListScreen } from "@/features/warehouse/item-stock/stock/components/stock-list-screen";
import { ItemStockRouteSearchSchema } from "@/features/warehouse/item-stock/stock/stock-state";
import type { ItemStockType } from "@/features/warehouse/item-stock/stock/stock.service";

// Only the page title is under test. The two tabs and the reload hook are replaced, so the screen needs no data or client.
vi.mock("@/features/warehouse/item-stock/stock/components/stock-daftar", () => ({ StockDaftar: () => null }));
vi.mock("@/features/warehouse/item-stock/stock/components/stock-ringkasan", () => ({ StockRingkasan: () => null }));
vi.mock("@/features/warehouse/item-stock/stock/use.stock", () => ({ useItemStockReload: () => async () => true }));
vi.mock("@/features/warehouse/item-stock/condition/use.condition", () => ({
    useActionConditionFG: () => ({
        status: "idle", isSaving: false, resending: false, canResend: false,
        attempt: null, error: null, firstSendFailure: null, postReplayRejection: null,
        submit: vi.fn(), resend: vi.fn(), acknowledge: vi.fn(),
    }),
    useActionUploadConditionAttachment: () => ({ submit: vi.fn() }),
}));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: () => false }) }));
vi.mock("@tanstack/react-router", async (original) => ({
    ...(await original<object>()),
    useNavigate: () => vi.fn(),
}));

afterEach(() => {
    cleanup();
});

/** Shows the title that the topbar breadcrumb reads from the real provider. */
function BreadcrumbProbe() {
    return <span data-testid="breadcrumb">{useCurrentPageTitle()}</span>;
}

function renderScreen(type: ItemStockType) {
    render(
        <PageTitleProvider>
            <BreadcrumbProbe />
            <StockListScreen type={type} search={ItemStockRouteSearchSchema.parse({})} onSearchChange={vi.fn()} />
        </PageTitleProvider>,
    );
}

describe("StockListScreen sets the breadcrumb title (BR20)", () => {
    it("sets Stok Finish Goods for the fg screen, the same text as the h1", () => {
        renderScreen("fg");

        expect(screen.getByTestId("breadcrumb").textContent).toBe("Stok Finish Goods");
        expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Stok Finish Goods");
    });

    it("sets Stok Raw Material for the rm screen, the same text as the h1", () => {
        renderScreen("rm");

        expect(screen.getByTestId("breadcrumb").textContent).toBe("Stok Raw Material");
        expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Stok Raw Material");
    });
});
