/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { OutletFormDialog } from "@/features/outlet/components/outlet-form-dialog";
import { ApiClientError } from "@/lib/api";
import type { ResponseOutletDTO } from "@erp/shared/outlet/outlet.schema";

// jsdom has no ResizeObserver; cmdk (inside SelectForm) needs it to open the list.
class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
}
globalThis.ResizeObserver = ResizeObserverMock;
Element.prototype.scrollIntoView = vi.fn();

const access = vi.hoisted(() => ({ permissions: new Set<string>() }));
const mocks = vi.hoisted(() => ({ create: vi.fn(), update: vi.fn() }));
const fgWarehouses = vi.hoisted(() => [
    { slug: "gfg-sby", name: "Pusat SBY" },
    { slug: "gfg-bdg", name: "Bandung" },
]);

vi.mock("@tanstack/react-router", () => ({
    Link: ({ to, params, children }: { to: string; params?: { slug: string }; children: ReactNode }) => (
        <a href={params ? to.replace("$slug", params.slug) : to}>{children}</a>
    ),
}));
vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({
        has: (key: string) => access.permissions.has(key),
        hasAny: () => false,
        hasAll: (keys: string[]) => keys.every((key) => access.permissions.has(key)),
    }),
}));
vi.mock("@/features/outlet/use.outlet", () => ({
    useOutletForm: () => ({
        create: { mutateAsync: mocks.create, isPending: false },
        update: { mutateAsync: mocks.update, isPending: false },
    }),
    useFgWarehouseOptions: () => ({ options: fgWarehouses, isLoading: false, isError: false }),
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

beforeEach(() => {
    access.permissions = new Set(["outlet:create", "outlet:update", "warehouse:read"]);
    mocks.create.mockReset().mockResolvedValue(outlet);
    mocks.update.mockReset().mockResolvedValue(outlet);
});

afterEach(() => cleanup());

test("AC30: Tambah Outlet shows one required select Gudang Pemasok Utama and no supplier picker", () => {
    render(<OutletFormDialog open onOpenChange={() => undefined} />);

    const select = screen.getByRole("combobox", { name: /Gudang Pemasok Utama/ });
    expect(select).toBeDefined();
    expect(screen.getByText(/Gudang Pemasok Utama/).closest("label")?.textContent).toContain("*");
    expect(screen.queryByRole("button", { name: /Naikkan prioritas|Turunkan prioritas|Hapus gfg/ })).toBeNull();
});

test("AC30: Tambah Outlet sends primary_warehouse_slug and never supply_warehouse_slugs", async () => {
    render(<OutletFormDialog open onOpenChange={() => undefined} />);

    fireEvent.change(screen.getByLabelText(/NAMA OUTLET/), { target: { value: "Outlet O9" } });
    fireEvent.click(screen.getByRole("combobox", { name: /Gudang Pemasok Utama/ }));
    fireEvent.click(await screen.findByRole("option", { name: "Pusat SBY" }));
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

    await waitFor(() => expect(mocks.create).toHaveBeenCalledTimes(1));
    const body = mocks.create.mock.calls[0][0];
    expect(body).toEqual({
        code: null,
        name: "Outlet O9",
        type: "RETAIL",
        phone: null,
        address: null,
        latitude: null,
        longitude: null,
        primary_warehouse_slug: "gfg-sby",
    });
    expect(body).not.toHaveProperty("supply_warehouse_slugs");
});

test("AC30: Tambah Outlet without a Gudang Pemasok Utama shows the field message and sends nothing", async () => {
    render(<OutletFormDialog open onOpenChange={() => undefined} />);

    fireEvent.change(screen.getByLabelText(/NAMA OUTLET/), { target: { value: "Outlet O9" } });
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

    expect(await screen.findByText("Gudang Pemasok Utama wajib diisi")).toBeDefined();
    expect(mocks.create).not.toHaveBeenCalled();
});

test("AC30: a 422 for a missing Warehouse from the server is shown at the Gudang Pemasok Utama field", async () => {
    mocks.create.mockRejectedValue(
        new ApiClientError(422, "Validasi gagal", {
            details: [{ path: "primary_warehouse_slug", message: "Gudang Pemasok Utama wajib diisi" }],
        }),
    );
    render(<OutletFormDialog open onOpenChange={() => undefined} />);

    fireEvent.change(screen.getByLabelText(/NAMA OUTLET/), { target: { value: "Outlet O9" } });
    fireEvent.click(screen.getByRole("combobox", { name: /Gudang Pemasok Utama/ }));
    fireEvent.click(await screen.findByRole("option", { name: "Pusat SBY" }));
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

    await waitFor(() => expect(mocks.create).toHaveBeenCalledTimes(1));
    expect(await screen.findByText("Gudang Pemasok Utama wajib diisi")).toBeDefined();
});

test("AC31: Ubah Outlet has no Gudang Pemasok Utama select", () => {
    render(<OutletFormDialog open outlet={outlet} onOpenChange={() => undefined} />);

    expect(screen.queryByRole("combobox", { name: /Gudang Pemasok Utama/ })).toBeNull();
});

test("AC31: Ubah Outlet with a new name saves without any supplier key and keeps the supply rows", async () => {
    render(<OutletFormDialog open outlet={outlet} onOpenChange={() => undefined} />);

    fireEvent.change(screen.getByLabelText(/NAMA OUTLET/), { target: { value: "Outlet Dua Baru" } });
    fireEvent.click(screen.getByRole("button", { name: "Update" }));

    await waitFor(() => expect(mocks.update).toHaveBeenCalledTimes(1));
    const call = mocks.update.mock.calls[0][0];
    expect(call.slug).toBe("o2");
    expect(call.body).toEqual({
        code: "O2",
        name: "Outlet Dua Baru",
        type: "RETAIL",
        phone: "0812",
        address: null,
        latitude: null,
        longitude: null,
    });
    expect(call.body).not.toHaveProperty("supply_warehouse_slugs");
    expect(call.body).not.toHaveProperty("primary_warehouse_slug");
});

test("AC32: Ubah Outlet lists the supplying Warehouses read only, as links with Prioritas, and the muted line", () => {
    render(<OutletFormDialog open outlet={outlet} onOpenChange={() => undefined} />);

    expect(screen.getByRole("link", { name: "Bandung" }).getAttribute("href")).toBe("/warehouse/gfg-bdg");
    expect(screen.getByRole("link", { name: "Bali" }).getAttribute("href")).toBe("/warehouse/gfg-bali");
    expect(screen.getByText("Prioritas 1")).toBeDefined();
    expect(screen.getByText("Prioritas 2")).toBeDefined();
    expect(screen.getByText(MUTED_LINE)).toBeDefined();
    expect(screen.queryByRole("combobox")).toBeNull();
});

test("Tambah Outlet shows no sample-data placeholder in the name, phone, address, or coordinate fields", () => {
    render(<OutletFormDialog open onOpenChange={() => undefined} />);

    expect(screen.getByLabelText(/NAMA OUTLET/).getAttribute("placeholder")).toBe("Nama outlet");
    expect(screen.getByLabelText(/TELEPON/).getAttribute("placeholder")).toBeNull();
    expect(screen.getByLabelText(/ALAMAT/).getAttribute("placeholder")).toBeNull();
    expect(screen.getByLabelText(/LATITUDE/).getAttribute("placeholder")).toBeNull();
    expect(screen.getByLabelText(/LONGITUDE/).getAttribute("placeholder")).toBeNull();
    expect(screen.getByText("Opsional")).toBeDefined();
    expect(screen.getByText("Opsional, derajat desimal")).toBeDefined();
});

test("AC32: Ubah Outlet shows the supplier names as text without warehouse:read", () => {
    access.permissions = new Set(["outlet:update"]);
    render(<OutletFormDialog open outlet={outlet} onOpenChange={() => undefined} />);

    expect(screen.queryByRole("link", { name: "Bandung" })).toBeNull();
    expect(screen.getByText("Bandung")).toBeDefined();
    expect(screen.getByText(MUTED_LINE)).toBeDefined();
});
