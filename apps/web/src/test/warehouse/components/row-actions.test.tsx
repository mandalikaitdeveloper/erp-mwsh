/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { WarehouseRowActions, type WarehouseRowActionsProps } from "@/features/warehouse/components/table/row-actions";

const WAREHOUSE = { slug: "gudang-pusat", name: "Gudang Pusat" };
const TRIGGER = { name: "Pilih Aksi untuk Gudang Pusat" };

function renderActions(props: Partial<WarehouseRowActionsProps>) {
    return render(
        <TooltipProvider>
            <WarehouseRowActions warehouse={WAREHOUSE} isTrashMode={false} {...props} />
        </TooltipProvider>,
    );
}

async function openMenu() {
    fireEvent.keyDown(screen.getByRole("button", TRIGGER), { key: "ArrowDown" });
    return within(await screen.findByRole("menu"));
}

beforeEach(() => {
    vi.stubGlobal("ResizeObserver", class {
        observe() {}
        unobserve() {}
        disconnect() {}
    });
});

afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
});

describe("WarehouseRowActions", () => {
    test("AC6: offers only Hapus Gudang and never Ubah Gudang, which the Informasi tab owns (BR5)", async () => {
        renderActions({ onDelete: vi.fn() });
        const menu = await openMenu();
        expect(menu.getAllByRole("menuitem").map((item) => item.textContent?.trim())).toEqual(["Hapus Gudang"]);
        expect(menu.queryByRole("menuitem", { name: /ubah gudang/i })).toBeNull();
        expect(menu.queryByRole("separator")).toBeNull();
    });

    test("deletes only after the confirmation names the Warehouse", async () => {
        const onDelete = vi.fn().mockResolvedValue(undefined);
        renderActions({ onDelete });
        fireEvent.click((await openMenu()).getByRole("menuitem", { name: "Hapus Gudang" }));
        const dialog = await screen.findByRole("dialog", { name: "Hapus gudang Gudang Pusat?" });
        expect(onDelete).not.toHaveBeenCalled();
        fireEvent.click(within(dialog).getByRole("button", { name: "Hapus" }));
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
        expect(onDelete).toHaveBeenCalledExactlyOnceWith("gudang-pusat");
    });

    test("shows a direct Pulihkan button in Sampah without a confirmation", () => {
        const onRestore = vi.fn();
        renderActions({ isTrashMode: true, onRestore, onDelete: vi.fn() });
        expect(screen.queryByRole("button", TRIGGER)).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: "Pulihkan" }));
        expect(onRestore).toHaveBeenCalledExactlyOnceWith("gudang-pusat");
    });

    test("renders nothing when the user may not act on the row", () => {
        const { container } = renderActions({});
        expect(container.textContent).toBe("");
    });
});
