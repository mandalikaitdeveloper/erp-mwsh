// @vitest-environment jsdom
import { describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { BulkMaterialDialog } from "@/features/forecast/rm/components/bulk-material-dialog";

const rows = [
    { item_id: "alpha", name: "Alpha Box", sku: "BAR-001" },
    { item_id: "beta", name: "Beta Bottle", sku: "BAR-002" },
    { item_id: "gamma", name: "Gamma Bag", sku: "SKU-003" },
];

describe("bulk item dialog wording", () => {
    test.each([["hide", "Sembunyikan item"], ["show", "Tampilkan item"]] as const)("the %s title says item", (action, title) => {
        render(<BulkMaterialDialog action={action} rows={rows} onClose={vi.fn()} onChoose={vi.fn()} />);
        expect(screen.getByText(title)).toBeDefined();
        expect(screen.getByText("0 dari 3 item dipilih")).toBeDefined();
    });
});

function setup() {
    const choose = vi.fn();
    render(<BulkMaterialDialog action="horizon" fullScope rows={rows} onClose={vi.fn()} onChoose={choose} />);
    const search = screen.getByRole("searchbox", { name: "Cari item berdasarkan SKU atau nama" });
    return { choose, search };
}

describe("bulk horizon material search", () => {
    test("matches names and SKUs case-insensitively", () => {
        const { search } = setup();
        fireEvent.change(search, { target: { value: " alpha " } });
        expect(screen.getByText("Alpha Box")).toBeDefined();
        expect(screen.queryByText("Beta Bottle")).toBeNull();
        fireEvent.change(search, { target: { value: "bar-002" } });
        expect(screen.getByText("Beta Bottle")).toBeDefined();
        expect(screen.queryByText("Alpha Box")).toBeNull();
        fireEvent.change(search, { target: { value: "gamma" } });
        expect(screen.getByText("Gamma Bag")).toBeDefined();
    });

    test("selects all search results while preserving choices outside the search", () => {
        const { choose, search } = setup();
        fireEvent.click(screen.getByRole("checkbox", { name: /Alpha Box/ }));
        fireEvent.change(search, { target: { value: "BAR-002" } });
        fireEvent.click(screen.getByRole("button", { name: "Pilih semua" }));
        expect(screen.getByText("2 dari 3 item dipilih")).toBeDefined();
        fireEvent.change(search, { target: { value: "" } });
        expect(screen.getByRole("checkbox", { name: /Alpha Box/ }).getAttribute("aria-checked")).toBe("true");
        expect(screen.getByRole("checkbox", { name: /Beta Bottle/ }).getAttribute("aria-checked")).toBe("true");
        expect(screen.getByRole("checkbox", { name: /Gamma Bag/ }).getAttribute("aria-checked")).toBe("false");
        fireEvent.click(screen.getByRole("button", { name: "Pilih semua" }));
        fireEvent.click(screen.getByRole("button", { name: "Lanjut" }));
        expect(choose).toHaveBeenCalledWith(rows, "horizon");
    });

    test("does not discard hidden selections when deselecting filtered results", () => {
        const { choose, search } = setup();
        fireEvent.click(screen.getByRole("button", { name: "Pilih semua" }));
        fireEvent.change(search, { target: { value: "Beta" } });
        fireEvent.click(screen.getByRole("button", { name: "Batal semua" }));
        fireEvent.click(screen.getByRole("button", { name: "Lanjut" }));
        expect(choose).toHaveBeenCalledWith([rows[0], rows[2]], "horizon");
    });

    test("shows no matches and prevents selecting an empty result", () => {
        const { search } = setup();
        fireEvent.change(search, { target: { value: "unknown sku" } });
        expect(screen.getByText("Tidak ada item yang cocok dengan pencarian.")).toBeDefined();
        expect(screen.getByRole("button", { name: "Pilih semua" }).hasAttribute("disabled")).toBe(true);
    });
});
