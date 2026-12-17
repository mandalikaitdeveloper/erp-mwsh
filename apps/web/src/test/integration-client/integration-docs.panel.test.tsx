/** @vitest-environment jsdom */
import { describe, expect, test } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import type { IntegrationScopeDTO } from "@erp/shared/integration/scope";
import { integrationApiDoc } from "@/features/integration-client/integration-docs.openapi";
import { INTEGRATION_SCOPE_LABELS } from "@/features/integration-client/integration-client.labels";
import { buildIntegrationSamples } from "@/features/integration-client/integration-docs.samples";

// jsdom has no ResizeObserver (used by the Radix primitives).
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };

import { IntegrationDocs } from "@/features/integration-client/components/integration-docs";

const NO_ACCESS = "Client ini belum punya izin";

function renderEndpoints(scopes: IntegrationScopeDTO[]) {
    render(<IntegrationDocs scopes={scopes} />);
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Endpoint" }), { button: 0 });
}
// The heading row of one endpoint: method, path, the scope pills, and the warning pill.
const headingOf = (path: string) => {
    const row = screen.getByText(path, { exact: true }).parentElement;
    if (!row) throw new Error(`heading for ${path} missing`);
    return within(row);
};

describe("integration docs panel with the generated OpenAPI document (plan N4, AC6)", () => {
    test("the document lists every GET endpoint; the purchase order endpoints are gone (BR19)", () => {
        expect(integrationApiDoc.endpoints.map((e) => [e.operationId, e.tag, e.itemSchema, e.response])).toEqual([
            ["listCatalogFinishedGoods", "catalog", "IntegrationFG", "page"],
            ["listCatalogFinishedGoodsPage", "catalog", "IntegrationFGPageRow", "page"],
            ["listCatalogFinishedGoodsFilterOptions", "catalog", "IntegrationFGFilterOptions", "object"],
            ["listCatalogOutlets", "catalog", "IntegrationOutlet", "page"],
            ["listOutlets", "outlet", "IntegrationOutletPageRow", "page"],
            ["getOutlet", "outlet", "IntegrationOutletDetail", "object"],
            ["listForecastGroups", "forecast-group", "IntegrationForecastGroupSection", "page"],
            ["getOutletStock", "outlet-stock", "IntegrationOutletStockItem", "page"],
            ["listWarehouses", "warehouse", "IntegrationWarehousePageRow", "page"],
            ["getWarehouse", "warehouse", "IntegrationWarehouse", "object"],
        ]);
    });

    test("the panel renders no purchase order endpoint, path, or scope label (BR19)", () => {
        renderEndpoints([]);

        expect(screen.queryByText("/purchase-orders", { exact: true })).toBeNull();
        expect(screen.queryByText("/purchase-orders/{po_number}", { exact: true })).toBeNull();
        expect(screen.queryByText(/Purchase order/)).toBeNull();
        expect(headingOf("/catalog/outlets").getByText(NO_ACCESS)).toBeTruthy();
    });

    test("both warehouse endpoints show the warehouse scope label, and only that scope clears the warning", () => {
        renderEndpoints(["integration:catalog:read"]);

        for (const path of ["/warehouses", "/warehouses/{slug}"]) {
            expect(headingOf(path).getByText("Gudang (baca)")).toBeTruthy();
            expect(headingOf(path).getByText(NO_ACCESS)).toBeTruthy();
        }
    });

    test("a client with integration:warehouse:read sees no warning on the warehouse endpoints", () => {
        renderEndpoints(["integration:warehouse:read"]);

        expect(headingOf("/warehouses").queryByText(NO_ACCESS)).toBeNull();
        expect(headingOf("/warehouses/{slug}").queryByText(NO_ACCESS)).toBeNull();
        expect(headingOf("/catalog/outlets").getByText(NO_ACCESS)).toBeTruthy();
    });

    test("both outlet endpoints show the outlet scope label, and only that scope clears the warning", () => {
        renderEndpoints(["integration:catalog:read"]);
        for (const path of ["/outlets", "/outlets/{code}"]) {
            expect(headingOf(path).getByText("Outlet (baca)")).toBeTruthy();
            expect(headingOf(path).getByText(NO_ACCESS)).toBeTruthy();
        }
    });

    test("a client with integration:outlet:read sees no warning on the outlet endpoints", () => {
        renderEndpoints(["integration:outlet:read"]);
        expect(headingOf("/outlets").queryByText(NO_ACCESS)).toBeNull();
        expect(headingOf("/outlets/{code}").queryByText(NO_ACCESS)).toBeNull();
        expect(headingOf("/outlets/{code}/stock").getByText(NO_ACCESS)).toBeTruthy();
    });

    test("the outlet read scope has an Indonesian label, and the cURL sample names its list and detail reads", () => {
        expect(INTEGRATION_SCOPE_LABELS["integration:outlet:read"]).toEqual({
            label: "Outlet (baca)",
            description: "Baca daftar dan detail outlet beserta gudang yang menyuplai",
        });
        const curl = buildIntegrationSamples("https://erp.test/api/integration/v1")[0]?.code ?? "";
        expect(curl).toContain("scope integration:outlet:read");
        expect(curl).toContain("https://erp.test/api/integration/v1/outlets?take=25&type=RETAIL");
        expect(curl).toContain("https://erp.test/api/integration/v1/outlets/<code-outlet>\"");
    });

    test("the docs panel shows no fg_slug field and no slug key in the catalog and stock examples (BR20)", () => {
        const { container } = render(<IntegrationDocs scopes={["integration:catalog:read"]} />);
        fireEvent.mouseDown(screen.getByRole("tab", { name: "Endpoint" }), { button: 0 });
        fireEvent.click(screen.getByRole("button", { name: /Lihat bentuk response katalog/ }));
        fireEvent.click(screen.getByRole("button", { name: /Lihat bentuk response stok outlet/ }));
        for (const button of screen.getAllByRole("button", { name: /Lihat field response/ })) fireEvent.click(button);

        expect(container.textContent).toContain('"fg_code": "GOR-30"');
        expect(container.textContent).not.toContain("fg_slug");
        expect(container.textContent).not.toContain('"slug": "..."');
    });

    test("the outlet stock rules block states the item balance rules of S11 (BR7, BR20)", () => {
        renderEndpoints(["integration:outlet-stock:read"]);
        const heading = screen.getByText("Aturan stok outlet", { exact: true });
        const section = heading.closest("section") ?? heading.parentElement?.parentElement;
        if (!section) throw new Error("outlet stock rules block missing");
        const text = section.textContent ?? "";

        expect(text).toContain("RETURN");
        expect(text).toContain("transfer item");
        expect(text).toContain("Impor Penjualan Outlet");
        expect(text).toContain("tidak pernah negatif");
        expect(text).toContain("last_updated_at");
        expect(text).toContain("404");
        expect(text).not.toContain("kondisi GOOD)");
        expect(text).not.toContain("bulan");
        expect(text).not.toContain("import stok FG");
        expect(text).not.toContain("0 atau kurang");
    });

    test("the scope labels hold no purchase order entry (BR19)", () => {
        expect(Object.keys(INTEGRATION_SCOPE_LABELS).filter((scope) => scope.startsWith("integration:purchase-order:"))).toEqual([]);
    });
});
