/** @vitest-environment jsdom */
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { DataTable } from "@/components/ui/table/data";
import { FGColumns } from "@/features/inventory/fg/components/table/columns";
import type { ResponseFGDTO } from "@/features/inventory/fg/fg.schema";

const product: ResponseFGDTO = {
    slug: "fg-1",
    code: "FG-001",
    name: "Produk Uji",
    status: "ACTIVE",
    gender: "MEN",
    size: 50,
    category: null,
    unit: "PCS",
    description: null,
    is_others: false,
    forecast_group: null,
    forecast_param: null,
    updated_by: null,
    created_at: new Date("2026-11-01T00:00:00.000Z"),
    updated_at: new Date("2026-11-01T00:00:00.000Z"),
    deleted_at: null,
};

function renderActions(actions: Omit<Parameters<typeof FGColumns>[0], "onSort">) {
    const columns = FGColumns({ ...actions, onSort: vi.fn() }).filter(({ id }) => id === "actions");
    return render(
        <DataTable
            columns={columns}
            data={[product]}
            page={1}
            pageSize={25}
            total={1}
            onPageChange={vi.fn()}
            onPageSizeChange={vi.fn()}
            renderToolbar={() => null}
            virtualize={false}
        />,
    );
}

async function openMenu(trigger: HTMLElement) {
    fireEvent.keyDown(trigger, { key: "ArrowDown" });
    return screen.findByRole("menu");
}

describe("FG row actions", () => {
    beforeEach(() => {
        vi.stubGlobal("ResizeObserver", class {
            observe() {}
            unobserve() {}
            disconnect() {}
        });
    });
    afterEach(() => vi.unstubAllGlobals());

    test("shows Edit directly and groups the remaining actions in Lainnya", async () => {
        const onEdit = vi.fn();
        renderActions({ onEdit, onStatus: vi.fn(), onResync: vi.fn(), onDelete: vi.fn() });

        fireEvent.click(screen.getByRole("button", { name: "Edit Produk FG-001" }));
        expect(onEdit).toHaveBeenCalledExactlyOnceWith("fg-1");
        expect(screen.queryByRole("button", { name: /^Hapus/ })).toBeNull();

        const menu = within(await openMenu(screen.getByRole("button", { name: "Aksi Lainnya untuk FG-001" })));
        expect(menu.getAllByRole("menuitem").map((item) => item.textContent?.trim())).toEqual([
            "Ubah Status", "Sinkronkan Sheet", "Hapus Produk",
        ]);
        expect(menu.getByRole("separator")).toBeTruthy();
    });

    test("confirms the row selected in the menu and restores focus after cancel", async () => {
        const onDelete = vi.fn().mockResolvedValue(undefined);
        renderActions({ onEdit: vi.fn(), onStatus: vi.fn(), onDelete });
        const trigger = screen.getByRole("button", { name: "Aksi Lainnya untuk FG-001" });

        fireEvent.click(within(await openMenu(trigger)).getByRole("menuitem", { name: "Hapus Produk" }));
        const dialog = await screen.findByRole("dialog", { name: "Hapus Produk FG-001?" });
        expect(screen.queryByRole("menu")).toBeNull();
        expect(onDelete).not.toHaveBeenCalled();
        fireEvent.click(within(dialog).getByRole("button", { name: "Batal" }));
        await waitFor(() => expect(document.activeElement).toBe(trigger));
        expect(onDelete).not.toHaveBeenCalled();

        fireEvent.click(within(await openMenu(trigger)).getByRole("menuitem", { name: "Hapus Produk" }));
        const reopened = await screen.findByRole("dialog", { name: "Hapus Produk FG-001?" });
        fireEvent.click(within(reopened).getByRole("button", { name: "Hapus" }));
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
        expect(onDelete).toHaveBeenCalledExactlyOnceWith("fg-1");
    });

    test("keeps the single delete action reachable with delete permission alone", async () => {
        const onDelete = vi.fn();
        renderActions({ onDelete });

        expect(screen.queryByRole("button", { name: /^Edit Produk/ })).toBeNull();
        expect(screen.queryByRole("button", { name: /^Aksi Lainnya/ })).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: "Hapus Produk FG-001" }));
        expect(await screen.findByRole("dialog", { name: "Hapus Produk FG-001?" })).toBeTruthy();
        expect(onDelete).not.toHaveBeenCalled();
    });
});
