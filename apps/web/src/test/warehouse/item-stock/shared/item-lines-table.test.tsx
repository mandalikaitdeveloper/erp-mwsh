/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useForm } from "react-hook-form";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Form } from "@/components/ui/form/main";
import { ItemLinesTable, type ItemLinePick } from "@/features/warehouse/item-stock/shared/components/item-lines-table";
import type { ItemFormLine } from "@/features/warehouse/item-stock/shared/item-line-form.schema";

afterEach(cleanup);
const gor30: ItemFormLine = { item_id: "item-1", sku: "GOR-30", name: "GORGEOUS 30ML", qty: "2", sisa: 5 };
const gor50: ItemFormLine = { item_id: "item-2", sku: "GOR-50", name: "GORGEOUS 50ML", qty: "1" };

/** The real form and table; only the picker of the screen is a stand-in that reports what the table gives it. */
function Harness({ lines, disabled = false, onPicker }: { lines: ItemFormLine[]; disabled?: boolean; onPicker?: (taken: ReadonlySet<string>) => void }) {
    const form = useForm<{ lines: ItemFormLine[] }>({ defaultValues: { lines } });
    return (
        <Form methods={form}>
            <ItemLinesTable disabled={disabled} renderPicker={(picker) => {
                onPicker?.(picker.taken);
                const pick: ItemLinePick = { item_id: "item-3", sku: "GOR-70", name: "GORGEOUS 70ML", sisa: 8 };
                return <button type="button" disabled={picker.disabled} onClick={() => picker.onPick(pick)}>Tambah barang</button>;
            }} />
        </Form>
    );
}
const rowOf = (sku: string) => screen.getByText(sku).closest("tr") as HTMLElement;

describe("ItemLinesTable (AC132, AC133, AC134, AC139)", () => {
    it("shows the empty text and the column headers without lines", () => {
        render(<Harness lines={[]} />);
        expect(screen.getByText("Belum ada barang. Pilih Tambah barang.")).toBeTruthy();
        expect(screen.getAllByRole("columnheader").map((header) => header.textContent?.trim())).toEqual(["SKU", "Nama", "Jumlah", "Aksi"]);
    });

    it("shows SKU, Nama, the quantity, and Sisa of a line, and no Sisa for a line that does not know it", () => {
        render(<Harness lines={[gor30, gor50]} />);
        expect(screen.queryByText("Belum ada barang. Pilih Tambah barang.")).toBeNull();
        const first = within(rowOf("GOR-30"));
        expect(first.getByText("GORGEOUS 30ML")).toBeTruthy();
        expect((first.getByLabelText("Jumlah GOR-30") as HTMLInputElement).value).toBe("2");
        expect(first.getByText("Sisa: 5")).toBeTruthy();
        const second = within(rowOf("GOR-50"));
        expect((second.getByLabelText("Jumlah GOR-50") as HTMLInputElement).value).toBe("1");
        expect(second.queryByText(/^Sisa:/)).toBeNull();
    });

    it("removes only the line whose Hapus was clicked", () => {
        render(<Harness lines={[gor30, gor50]} />);
        fireEvent.click(screen.getByRole("button", { name: "Hapus GOR-30" }));
        expect(screen.queryByText("GOR-30")).toBeNull();
        expect(screen.getByText("GOR-50")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Hapus GOR-50" }));
        expect(screen.getByText("Belum ada barang. Pilih Tambah barang.")).toBeTruthy();
    });

    it("adds a picked item as a line with an empty quantity and hands the picker the items already taken", () => {
        const taken = vi.fn();
        render(<Harness lines={[gor30]} onPicker={taken} />);
        expect(Array.from(taken.mock.calls.at(-1)?.[0] ?? [])).toEqual(["item-1"]);
        fireEvent.click(screen.getByRole("button", { name: "Tambah barang" }));
        const added = within(rowOf("GOR-70"));
        expect((added.getByLabelText("Jumlah GOR-70") as HTMLInputElement).value).toBe("");
        expect(added.getByText("Sisa: 8")).toBeTruthy();
        expect(Array.from(taken.mock.calls.at(-1)?.[0] ?? [])).toEqual(["item-1", "item-3"]);
    });

    it("disables the quantity, the remove action, and the picker while the screen is busy", () => {
        render(<Harness lines={[gor30]} disabled />);
        expect((screen.getByLabelText("Jumlah GOR-30") as HTMLInputElement).disabled).toBe(true);
        expect((screen.getByRole("button", { name: "Hapus GOR-30" }) as HTMLButtonElement).disabled).toBe(true);
        expect((screen.getByRole("button", { name: "Tambah barang" }) as HTMLButtonElement).disabled).toBe(true);
    });
});
