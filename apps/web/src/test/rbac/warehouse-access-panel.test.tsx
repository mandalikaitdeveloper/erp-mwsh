// @vitest-environment jsdom
import { afterEach, describe, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { WarehouseAccessChoice } from "@erp/shared/rbac/warehouse-access";
import type { WarehouseRoleMatch } from "@erp/shared/rbac/warehouse-roles";
import { getPermissionScopes } from "@/features/rbac/permission/permission-scopes";
import { WarehouseAccessPanel } from "@/features/rbac/role/components/warehouse-access-panel";

const items = [
    { key: "warehouse:read", description: "Lihat data gudang", module: "warehouse" },
    { key: "warehouse:read:gfg-sby", description: "Lihat gudang Pusat SBY", module: "warehouse" },
    { key: "warehouse:read:grm-prd", description: "Lihat gudang Produksi", module: "warehouse" },
];

type Overrides = Partial<{
    choice: WarehouseAccessChoice;
    adjusted: string[];
    incomplete: boolean;
    catalog: typeof items;
    delegable: (key: string) => boolean;
    selected: Set<string>;
    role: WarehouseRoleMatch | null;
    roleDisabled: boolean;
}>;

function renderPanel(overrides: Overrides = {}) {
    const onChange = vi.fn();
    const scope = getPermissionScopes(overrides.catalog ?? items).find((candidate) => candidate.kind === "warehouse");
    if (!scope) throw new Error("no Gudang scope");
    render(
        <WarehouseAccessPanel
            scope={scope}
            choice={overrides.choice ?? { scope: "none", level: "view", slugs: [] }}
            adjusted={overrides.adjusted ?? []}
            incomplete={overrides.incomplete ?? false}
            onChange={onChange}
            delegable={overrides.delegable ?? (() => true)}
            selected={overrides.selected ?? new Set()}
            role={overrides.role ?? null}
            catalog={[]}
            roleDisabled={overrides.roleDisabled ?? false}
            onRole={vi.fn()}
            onToggleKey={vi.fn()}
        />,
    );
    return onChange;
}

afterEach(cleanup);

describe("WarehouseAccessPanel", () => {
    test("shows the Cakupan group and one short line per Level (AC32)", () => {
        renderPanel({ choice: { scope: "all", level: "stock", slugs: [] } });
        const scope = screen.getByRole("radiogroup", { name: "Cakupan" });
        expect(within(scope).getAllByRole("radio").map((radio) => radio.textContent)).toEqual(["Tidak ada akses", "Semua gudang", "Gudang tertentu"]);
        expect(within(scope).getByRole("radio", { name: "Semua gudang" }).getAttribute("aria-checked")).toBe("true");
        const level = screen.getByRole("radiogroup", { name: "Level" });
        expect(within(level).getAllByRole("radio").map((radio) => radio.textContent)).toEqual(["Lihat data", "Lihat data + stok", "Kelola master"]);
        expect(within(level).getByRole("radio", { name: "Lihat data + stok" }).getAttribute("aria-checked")).toBe("true");
        expect(screen.getByText(/Daftar dan detail gudang/)).toBeDefined();
        expect(screen.getByText(/\+ Stok FG dan RM per gudang/)).toBeDefined();
        expect(screen.getByText(/\+ Tambah, edit, hapus, pulihkan, kosongkan sampah/)).toBeDefined();
    });

    test("sends the chosen Cakupan and Level", () => {
        const onChange = renderPanel({ choice: { scope: "all", level: "view", slugs: [] } });
        fireEvent.click(screen.getByRole("radio", { name: "Gudang tertentu" }));
        expect(onChange).toHaveBeenLastCalledWith({ scope: "specific" });
        fireEvent.click(screen.getByRole("radio", { name: "Kelola master" }));
        expect(onChange).toHaveBeenLastCalledWith({ level: "master" });
    });

    test("Level is disabled for Tidak ada akses", () => {
        renderPanel();
        for (const radio of within(screen.getByRole("radiogroup", { name: "Level" })).getAllByRole("radio")) {
            expect(radio.hasAttribute("disabled")).toBe(true);
        }
        expect(screen.queryByRole("checkbox")).toBeNull();
    });

    test("lists one checkbox per Warehouse for Gudang tertentu and toggles its slug", () => {
        const onChange = renderPanel({ choice: { scope: "specific", level: "view", slugs: ["gfg-sby"] } });
        const boxes = screen.getAllByRole("checkbox");
        expect(boxes).toHaveLength(2);
        expect(screen.getByText("warehouse:read:grm-prd")).toBeDefined();
        fireEvent.click(screen.getByRole("checkbox", { name: /Lihat gudang Produksi/ }));
        expect(onChange).toHaveBeenLastCalledWith({ slugs: ["gfg-sby", "grm-prd"] });
        fireEvent.click(screen.getByRole("checkbox", { name: /Lihat gudang Pusat SBY/ }));
        expect(onChange).toHaveBeenLastCalledWith({ slugs: [] });
    });

    test("Kelola master is disabled for Gudang tertentu and shows its hint (AC34)", () => {
        const onChange = renderPanel({ choice: { scope: "specific", level: "stock", slugs: ["gfg-sby"] } });
        const master = screen.getByRole("radio", { name: "Kelola master" });
        expect(master.hasAttribute("disabled")).toBe(true);
        expect(screen.getByText("Kelola master hanya untuk cakupan Semua gudang.")).toBeDefined();
        fireEvent.click(master);
        expect(onChange).not.toHaveBeenCalled();
    });

    test("Kelola master is selectable and shows no hint for Semua gudang", () => {
        renderPanel({ choice: { scope: "all", level: "view", slugs: [] } });
        expect(screen.getByRole("radio", { name: "Kelola master" }).hasAttribute("disabled")).toBe(false);
        expect(screen.queryByText("Kelola master hanya untuk cakupan Semua gudang.")).toBeNull();
    });

    test("asks for a Warehouse when Gudang tertentu has none, and says so when none is active", () => {
        renderPanel({ choice: { scope: "specific", level: "view", slugs: [] }, incomplete: true });
        expect(screen.getByText("Pilih minimal satu gudang.")).toBeDefined();
        cleanup();
        renderPanel({ choice: { scope: "specific", level: "view", slugs: [] }, incomplete: true, catalog: items.slice(0, 1) });
        expect(screen.getByText("Belum ada gudang aktif.")).toBeDefined();
        expect(screen.getByText("Pilih minimal satu gudang.")).toBeDefined();
    });

    test("shows the mark with the keys a save removes (AC35)", () => {
        renderPanel({ choice: { scope: "all", level: "view", slugs: [] }, adjusted: ["warehouse:create", "warehouse:update"] });
        const mark = screen.getByRole("status");
        expect(mark.textContent).toContain("Disesuaikan saat disimpan");
        expect(mark.textContent).toContain("warehouse:create, warehouse:update");
    });

    test("shows no mark when nothing is adjusted (AC36)", () => {
        renderPanel({ choice: { scope: "all", level: "view", slugs: [] } });
        expect(screen.queryByText("Disesuaikan saat disimpan")).toBeNull();
    });

    test("marks a selected Warehouse key the actor cannot delegate (AC26)", () => {
        renderPanel({
            choice: { scope: "specific", level: "view", slugs: ["gfg-sby", "grm-prd"] },
            delegable: (key) => key !== "warehouse:read:grm-prd",
        });
        expect(screen.getAllByText("Tidak bisa didelegasikan")).toHaveLength(1);
    });

    test("marks and disables an unticked Warehouse the actor cannot delegate before the tick (QA Q8)", () => {
        renderPanel({
            choice: { scope: "specific", level: "view", slugs: ["gfg-sby"] },
            delegable: (key) => key !== "warehouse:read:grm-prd",
        });
        const blocked = screen.getByRole("checkbox", { name: /Lihat gudang Produksi/ });
        expect(blocked.hasAttribute("disabled")).toBe(true);
        expect(screen.getAllByText("Tidak bisa didelegasikan")).toHaveLength(1);
        expect(screen.getByRole("checkbox", { name: /Lihat gudang Pusat SBY/ }).hasAttribute("disabled")).toBe(false);
    });

    test("keeps a ticked Warehouse the actor cannot delegate enabled, so it can be unticked (QA Q8)", () => {
        const onChange = renderPanel({
            choice: { scope: "specific", level: "view", slugs: ["grm-prd"] },
            delegable: (key) => key !== "warehouse:read:grm-prd",
        });
        const held = screen.getByRole("checkbox", { name: /Lihat gudang Produksi/ });
        expect(held.hasAttribute("disabled")).toBe(false);
        fireEvent.click(held);
        expect(onChange).toHaveBeenLastCalledWith({ slugs: [] });
    });

    test("marks a Semua gudang key the actor cannot delegate (AC26)", () => {
        renderPanel({ choice: { scope: "all", level: "view", slugs: [] }, delegable: () => false });
        expect(screen.getAllByText("Tidak bisa didelegasikan")).toHaveLength(1);
    });

    test("puts Peran Gudang after Cakupan and Level in the one panel Gudang (N5, ui.md)", () => {
        renderPanel({ choice: { scope: "all", level: "view", slugs: [] } });
        const panel = screen.getByRole("region", { name: "Gudang" });
        expect(within(panel).getAllByRole("radiogroup").map((group) => group.getAttribute("aria-labelledby"))).toEqual([
            "warehouse-access-scope-label",
            "warehouse-access-level-label",
            "warehouse-role-label",
        ]);
    });

    test("disables Peran Gudang with Tidak ada akses (AC17)", () => {
        renderPanel({ roleDisabled: true });
        const group = screen.getByRole("radiogroup", { name: /Peran Gudang/ });
        for (const radio of within(group).getAllByRole("radio")) expect(radio.hasAttribute("disabled")).toBe(true);
    });
});
