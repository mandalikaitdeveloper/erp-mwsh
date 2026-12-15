/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { PERMISSIONS } from "@/shared/permissions";
import { StockDocumentsMenu } from "@/features/warehouse/stock/stock/components/stock-documents-menu";

vi.mock("@tanstack/react-router", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    Link: (await import("../card/link-mock")).MockLink,
}));

const auth = vi.hoisted(() => ({ granted: new Set<string>() }));
vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({
        has: (key: string) => auth.granted.has(key),
        hasAny: (keys: string[]) => keys.some((key) => auth.granted.has(key)),
        hasAll: (keys: string[]) => keys.every((key) => auth.granted.has(key)),
        isSuperAdmin: false,
    }),
}));

beforeEach(() => {
    auth.granted = new Set();
});
afterEach(cleanup);

function openMenu() {
    fireEvent.pointerDown(screen.getByRole("button", { name: "Dokumen" }), { button: 0, ctrlKey: false });
}

describe("StockDocumentsMenu on Stok RM Item (S4-2c, carry-over of T17)", () => {
    it("links Pemusnahan to the RM disposal list with the RM read key and a dispose key", async () => {
        auth.granted = new Set([PERMISSIONS.warehouse.itemStockRmRead, PERMISSIONS.warehouse.itemStockRmDispose]);
        render(<StockDocumentsMenu type="rm" />);
        openMenu();
        const items = await screen.findAllByRole("menuitem");
        expect(items.map((item) => item.textContent?.trim())).toEqual(["Pemusnahan"]);
        expect(screen.getByRole("menuitem", { name: "Pemusnahan" }).getAttribute("href")).toContain("/warehouse/stock/rm/disposal");
    });

    it("shows Pemusnahan for the approve key alone", async () => {
        auth.granted = new Set([PERMISSIONS.warehouse.itemStockRmRead, PERMISSIONS.warehouse.itemStockRmApproveDispose]);
        render(<StockDocumentsMenu type="rm" />);
        openMenu();
        expect(await screen.findByRole("menuitem", { name: "Pemusnahan" })).toBeTruthy();
    });

    it("hides the button without the RM read key", () => {
        auth.granted = new Set([PERMISSIONS.warehouse.itemStockRmDispose]);
        render(<StockDocumentsMenu type="rm" />);
        expect(screen.queryByRole("button", { name: "Dokumen" })).toBeNull();
    });

    it("hides the button with the read key only (the route guard would refuse the list)", () => {
        auth.granted = new Set([PERMISSIONS.warehouse.itemStockRmRead]);
        render(<StockDocumentsMenu type="rm" />);
        expect(screen.queryByRole("button", { name: "Dokumen" })).toBeNull();
    });

    it("keeps the FG menu on FG keys and does not offer the RM disposal", async () => {
        auth.granted = new Set([PERMISSIONS.warehouse.itemStockRmRead, PERMISSIONS.warehouse.itemStockRmDispose]);
        render(<StockDocumentsMenu type="fg" />);
        expect(screen.queryByRole("button", { name: "Dokumen" })).toBeNull();
    });

    it("keeps the FG disposal link on the FG list", async () => {
        auth.granted = new Set([PERMISSIONS.warehouse.itemStockFgRead, PERMISSIONS.warehouse.itemStockFgDispose]);
        render(<StockDocumentsMenu type="fg" />);
        openMenu();
        expect(screen.getByRole("menuitem", { name: "Pemusnahan" }).getAttribute("href")).toContain("/warehouse/stock/fg/disposal");
    });
});
