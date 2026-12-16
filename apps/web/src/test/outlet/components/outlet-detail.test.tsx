/** @vitest-environment jsdom */
import { cleanup, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, expect, test, vi } from "vitest";
import { OutletDetail } from "@/features/outlet/components/detail";
import type { ResponseOutletDTO } from "@erp/shared/outlet/outlet.schema";

const access = vi.hoisted(() => ({ permissions: new Set<string>() }));
const fixture = vi.hoisted(() => ({ outlet: null as unknown }));

vi.mock("@tanstack/react-router", () => ({
    Link: ({ to, params, search, children }: { to: string; params?: { slug: string }; search?: Record<string, string>; children: ReactNode }) => (
        <a href={`${params ? to.replace("$slug", params.slug) : to}${search ? `?${new URLSearchParams(search).toString()}` : ""}`}>{children}</a>
    ),
}));
vi.mock("@/components/providers/page-title", () => ({ usePageTitle: () => undefined }));
vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({
        has: (key: string) => access.permissions.has(key),
        hasAny: () => false,
        hasAll: (keys: string[]) => keys.every((key) => access.permissions.has(key)),
    }),
}));
vi.mock("@/features/outlet/use.outlet", () => ({
    useOutlet: () => ({ outlet: fixture.outlet }),
}));

const outlet: ResponseOutletDTO = {
    slug: "o2",
    code: "O2",
    name: "Outlet Dua",
    type: "RETAIL",
    phone: "0812",
    address: null,
    latitude: null,
    longitude: null,
    updated_by: null,
    created_at: new Date("2026-11-01"),
    updated_at: new Date("2026-11-01"),
    deleted_at: null,
    supplies: [
        { warehouse_slug: "gfg-bdg", name: "Bandung", priority: 1 },
        { warehouse_slug: "gfg-bali", name: "Bali", priority: 2 },
    ],
};

const MUTED_LINE = "Gudang pemasok diatur di Detail Gudang, bagian Outlet yang Disuplai.";

afterEach(() => {
    cleanup();
    fixture.outlet = null;
});

test("AC32: Outlet detail shows the supplying Warehouses as links with Prioritas and the muted line for warehouse:read", () => {
    access.permissions = new Set(["outlet:read", "warehouse:read"]);
    fixture.outlet = outlet;
    render(<OutletDetail slug="o2" />);

    expect(screen.getByRole("link", { name: "Bandung" }).getAttribute("href")).toBe("/warehouse/gfg-bdg");
    expect(screen.getByRole("link", { name: "Bali" }).getAttribute("href")).toBe("/warehouse/gfg-bali");
    expect(screen.getByText("Prioritas 1")).toBeDefined();
    expect(screen.getByText("Prioritas 2")).toBeDefined();
    expect(screen.getByText(MUTED_LINE)).toBeDefined();
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(screen.queryByRole("button", { name: /Ubah/ })).toBeNull();
});

// AC15. Until T13 moves the route, "Lihat Stok" opens the item stock screen path that exists now (plan N5).
const STOCK_HREF = "/outlet/item-stock?outlet=out-1";
const stockOutlet: ResponseOutletDTO = { ...outlet, slug: "out-1", code: "OUT-1", name: "Outlet Satu" };

test("AC15: the page has no stock card and shows Lihat Stok with outlet:read and outlet:item-stock:read", () => {
    access.permissions = new Set(["outlet:read", "outlet:item-stock:read"]);
    fixture.outlet = stockOutlet;
    render(<OutletDetail slug="OUT-1" />);

    expect(screen.queryByText("Kartu stok")).toBeNull();
    expect(screen.getByRole("link", { name: "Lihat Stok" }).getAttribute("href")).toBe(STOCK_HREF);
    expect(screen.getByRole("link", { name: /Kembali ke Daftar/ }).getAttribute("href")).toBe("/outlet");
});

test("AC15: no Lihat Stok with outlet:read only", () => {
    access.permissions = new Set(["outlet:read"]);
    fixture.outlet = stockOutlet;
    render(<OutletDetail slug="OUT-1" />);

    expect(screen.queryByRole("link", { name: "Lihat Stok" })).toBeNull();
    expect(screen.getByRole("link", { name: /Kembali ke Daftar/ }).getAttribute("href")).toBe("/outlet");
});

test("AC15: no Lihat Stok for an outlet in Trash", () => {
    access.permissions = new Set(["outlet:read", "outlet:item-stock:read"]);
    fixture.outlet = { ...stockOutlet, deleted_at: new Date("2026-11-02") };
    render(<OutletDetail slug="OUT-1" />);

    expect(screen.getByText("Di trash")).toBeDefined();
    expect(screen.queryByRole("link", { name: "Lihat Stok" })).toBeNull();
});

test("AC15: no Lihat Stok while the outlet master data loads", () => {
    access.permissions = new Set(["outlet:read", "outlet:item-stock:read"]);
    fixture.outlet = undefined;
    render(<OutletDetail slug="OUT-1" />);

    expect(screen.queryByRole("link", { name: "Lihat Stok" })).toBeNull();
});

test("AC32: Outlet detail shows the supplier names as text without warehouse:read", () => {
    access.permissions = new Set(["outlet:read"]);
    fixture.outlet = outlet;
    render(<OutletDetail slug="o2" />);

    expect(screen.queryByRole("link", { name: "Bandung" })).toBeNull();
    expect(screen.getByText("Bandung")).toBeDefined();
    expect(screen.getByText("Bali")).toBeDefined();
    expect(screen.getByText(MUTED_LINE)).toBeDefined();
});
