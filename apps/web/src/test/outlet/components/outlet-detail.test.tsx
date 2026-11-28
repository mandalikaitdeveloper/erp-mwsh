/** @vitest-environment jsdom */
import { cleanup, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, expect, test, vi } from "vitest";
import { OutletDetail } from "@/features/outlet/components/detail";
import type { ResponseOutletDTO } from "@erp/shared/outlet/outlet.schema";
import type { QueryOutletStockDetailDTO } from "@erp/shared/outlet/stock/stock.schema";

const access = vi.hoisted(() => ({ permissions: new Set<string>() }));
const fixture = vi.hoisted(() => ({ outlet: null as unknown }));

vi.mock("@tanstack/react-router", () => ({
    Link: ({ to, params, children }: { to: string; params?: { slug: string }; children: ReactNode }) => (
        <a href={params ? to.replace("$slug", params.slug) : to}>{children}</a>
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
vi.mock("@/features/outlet/stock/use.stock", () => ({
    useOutletStockDetail: () => ({ isLoading: false, data: undefined, error: null }),
}));
vi.mock("@/features/outlet/stock/components/stock-card", () => ({
    OutletStockCard: () => null,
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
const query: QueryOutletStockDetailDTO = { include_zero: false, page: 1, take: 25, sortBy: "code", sortOrder: "asc" };

afterEach(() => {
    cleanup();
    fixture.outlet = null;
});

test("AC32: Outlet detail shows the supplying Warehouses as links with Prioritas and the muted line for warehouse:read", () => {
    access.permissions = new Set(["outlet:read", "warehouse:read"]);
    fixture.outlet = outlet;
    render(<OutletDetail slug="o2" query={query} navigate={() => undefined} />);

    expect(screen.getByRole("link", { name: "Bandung" }).getAttribute("href")).toBe("/warehouse/gfg-bdg");
    expect(screen.getByRole("link", { name: "Bali" }).getAttribute("href")).toBe("/warehouse/gfg-bali");
    expect(screen.getByText("Prioritas 1")).toBeDefined();
    expect(screen.getByText("Prioritas 2")).toBeDefined();
    expect(screen.getByText(MUTED_LINE)).toBeDefined();
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(screen.queryByRole("button", { name: /Ubah/ })).toBeNull();
});

test("AC32: Outlet detail shows the supplier names as text without warehouse:read", () => {
    access.permissions = new Set(["outlet:read"]);
    fixture.outlet = outlet;
    render(<OutletDetail slug="o2" query={query} navigate={() => undefined} />);

    expect(screen.queryByRole("link", { name: "Bandung" })).toBeNull();
    expect(screen.getByText("Bandung")).toBeDefined();
    expect(screen.getByText("Bali")).toBeDefined();
    expect(screen.getByText(MUTED_LINE)).toBeDefined();
});
