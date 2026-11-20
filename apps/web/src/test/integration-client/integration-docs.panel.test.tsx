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
    test("the document lists every GET endpoint, the purchase order, warehouse, outlet, and forecast group endpoints included", () => {
        expect(integrationApiDoc.endpoints.map((e) => [e.operationId, e.tag, e.itemSchema, e.response])).toEqual([
            ["listCatalogFinishedGoods", "catalog", "IntegrationFG", "page"],
            ["listCatalogFinishedGoodsPage", "catalog", "IntegrationFGPageRow", "page"],
            ["listCatalogFinishedGoodsFilterOptions", "catalog", "IntegrationFGFilterOptions", "object"],
            ["listCatalogOutlets", "catalog", "IntegrationOutlet", "page"],
            ["listOutlets", "outlet", "IntegrationOutletPageRow", "page"],
            ["getOutlet", "outlet", "IntegrationOutletDetail", "object"],
            ["listForecastGroups", "forecast-group", "IntegrationForecastGroupSection", "page"],
            ["getOutletStock", "outlet-stock", "IntegrationOutletStockItem", "page"],
            ["listPurchaseOrders", "purchase-order", "IntegrationPurchaseOrder", "page"],
            ["getPurchaseOrder", "purchase-order", "IntegrationPurchaseOrder", "object"],
            ["listWarehouses", "warehouse", "IntegrationWarehousePageRow", "page"],
            ["getWarehouse", "warehouse", "IntegrationWarehouse", "object"],
        ]);
    });

    test("renders both purchase order endpoints with the three PO scope labels", () => {
        renderEndpoints([]);

        for (const path of ["/purchase-orders", "/purchase-orders/{po_number}"]) {
            const heading = headingOf(path);
            for (const label of ["Purchase order fragrance (baca)", "Purchase order import (baca)", "Purchase order local (baca)"]) {
                expect(heading.getByText(label)).toBeTruthy();
            }
        }
    });

    test("a client without any PO scope sees the warning on both purchase order endpoints", () => {
        renderEndpoints(["integration:catalog:read"]);

        expect(headingOf("/purchase-orders").getByText(NO_ACCESS)).toBeTruthy();
        expect(headingOf("/purchase-orders/{po_number}").getByText(NO_ACCESS)).toBeTruthy();
        expect(headingOf("/catalog/outlets").queryByText(NO_ACCESS)).toBeNull();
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

    test("one PO category scope is enough: neither purchase order endpoint shows the warning", () => {
        renderEndpoints(["integration:purchase-order:local:read"]);

        expect(headingOf("/purchase-orders").queryByText(NO_ACCESS)).toBeNull();
        expect(headingOf("/purchase-orders/{po_number}").queryByText(NO_ACCESS)).toBeNull();
        expect(headingOf("/catalog/outlets").getByText(NO_ACCESS)).toBeTruthy();
    });
});
