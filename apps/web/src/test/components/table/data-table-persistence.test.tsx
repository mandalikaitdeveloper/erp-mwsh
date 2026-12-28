/** @vitest-environment jsdom */
import { fireEvent, render, screen } from "@testing-library/react";
import type { ColumnDef } from "@tanstack/react-table";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { DataTable } from "@/components/ui/table/data";

type Row = { code: string; name: string; qty: number };

const columns: ColumnDef<Row>[] = [
    { accessorKey: "code", header: "Kode" },
    { accessorKey: "name", header: "Nama" },
    { accessorKey: "qty", header: "Qty" },
];
const data: Row[] = [{ code: "FG001", name: "Parfum A", qty: 3 }];

const view = (tableId: string, cols: ColumnDef<Row>[] = columns) => (
    <DataTable tableId={tableId} columns={cols} data={data} page={1} pageSize={25} total={1}
        onPageChange={() => {}} onPageSizeChange={() => {}} />
);
const headers = () => screen.getAllByRole("columnheader").map((cell) => cell.dataset.columnId);
const stored = (key: string): unknown => JSON.parse(localStorage.getItem(key) ?? "null");

describe("DataTable preference persistence", () => {
    beforeEach(() => localStorage.clear());

    test("restores saved visibility, order and pins on mount", () => {
        localStorage.setItem("t-visibility", '{"qty":false}');
        localStorage.setItem("t-order", '["name","code","qty"]');
        localStorage.setItem("t-pinning", '{"left":["code"],"right":[]}');
        render(view("t"));
        expect(headers()).toEqual(["code", "name"]);
        expect(stored("t-visibility")).toEqual({ qty: false });
        expect(stored("t-pinning")).toEqual({ left: ["code"], right: [] });
    });

    test("columns that arrive after mount keep their saved order and pins", () => {
        localStorage.setItem("late-order", '["qty","name","code"]');
        localStorage.setItem("late-pinning", '{"left":["qty"],"right":[]}');
        const hook = render(view("late", columns.slice(0, 1)));
        hook.rerender(view("late"));
        expect(headers()).toEqual(["qty", "name", "code"]);
        expect(stored("late-order")).toEqual(["qty", "name", "code"]);
        expect(stored("late-pinning")).toEqual({ left: ["qty"], right: [] });
    });

    test("center reset clears saved order including absent columns across remount", async () => {
        localStorage.setItem("center-order", '["qty","later","name","code"]');
        const table = <DataTable tableId="center" centerPins={{left:[],right:[]}} columns={columns} data={data}
            page={1} pageSize={25} total={1} onPageChange={() => {}} onPageSizeChange={() => {}}/>;
        const first = render(table);
        expect(headers()).toEqual(["qty","name","code"]);
        fireEvent.click(screen.getByRole("button",{name:"Kolom"}));
        fireEvent.click(await screen.findByRole("button",{name:"Reset ke Default"}));
        expect(stored("center-order")).toEqual([]);
        first.unmount();
        render(table);
        expect(headers()).toEqual(["code","name","qty"]);
    });

    test("a user order change is saved and keeps saved ids of columns not rendered yet", async () => {
        localStorage.setItem("user-order", '["qty","later","name","code"]');
        render(view("user"));
        expect(headers()).toEqual(["qty", "name", "code"]);
        fireEvent.click(screen.getByRole("button", { name: "Kolom" }));
        fireEvent.click(await screen.findByRole("button", { name: "Reset ke Default" }));
        expect(stored("user-order")).toEqual(["qty", "name", "code", "later"]);
    });

    test("switching tableId loads that table's own visibility and order without overwriting it", () => {
        localStorage.setItem("one-visibility", '{"qty":false}');
        localStorage.setItem("two-visibility", '{"name":false}');
        localStorage.setItem("two-order", '["qty","code","name"]');
        const hook = render(view("one"));
        expect(headers()).toEqual(["code", "name"]);
        hook.rerender(view("two"));
        expect(headers()).toEqual(["qty", "code"]);
        expect(stored("one-visibility")).toEqual({ qty: false });
        expect(stored("two-visibility")).toEqual({ name: false });
        expect(stored("two-order")).toEqual(["qty", "code", "name"]);
    });
});

test.each([false, true])("previews a drag without saving it and honors reduced motion = %s", reduced => {
    localStorage.clear();
    const animate = vi.fn(() => ({cancel: vi.fn()}));
    const bounds = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
        const cell = this.closest("th,td") as HTMLTableCellElement | null;
        return new DOMRect((cell?.cellIndex ?? 0) * 80, 0, 80, 30);
    });
    vi.stubGlobal("matchMedia", (query: string) => ({matches: query.includes("reduced-motion") ? reduced : true}));
    try {
        const {container} = render(<DataTable tableId="motion" centerPins={{left:["code"],right:[]}}
            columns={columns} data={data} page={1} pageSize={25} total={1} onPageChange={() => {}} onPageSizeChange={() => {}}/>);
        const name = screen.getByRole("columnheader", {name:"Nama"});
        const qty = screen.getByRole("columnheader", {name:"Qty"});
        const cell = container.querySelector('td[data-column-id="qty"]')!;
        Object.defineProperty(cell, "animate", {value: animate});
        fireEvent.dragStart(name);
        fireEvent.dragOver(qty);
        expect(animate.mock.calls.length > 0).toBe(!reduced);
        expect(headers()).toEqual(["code","name","qty"]);
        fireEvent.dragEnd(name);
        expect(stored("motion-order")).toBeNull();
        fireEvent.dragStart(name);
        fireEvent.drop(qty);
        expect(headers()).toEqual(["code","qty","name"]);
        expect(stored("motion-order")).toEqual(["code","qty","name"]);
    } finally {
        bounds.mockRestore();
        vi.unstubAllGlobals();
    }
});

test("moves a center header onto either fixed edge and releases the whole leaf", () => {
    render(<DataTable tableId="edges" centerPins={{left:["code"],right:["qty"]}} columns={columns} data={data}
        page={1} pageSize={25} total={1} onPageChange={() => {}} onPageSizeChange={() => {}} />);
    const header = (name: string) => screen.getByText(name).closest("th")!;
    for (const [edge, side] of [["Kode","left"],["Qty","right"]]) {
        fireEvent.dragStart(header("Nama"));
        fireEvent.drop(header(edge));
        expect(header("Nama").dataset.pinSide).toBe(side);
    }
    fireEvent.click(screen.getByRole("button",{name:"Atur pin Nama"}));
    fireEvent.click(screen.getByRole("button",{name:"Lepas pin Nama"}));
    expect(header("Nama").dataset.pinSide).toBeUndefined();
});
