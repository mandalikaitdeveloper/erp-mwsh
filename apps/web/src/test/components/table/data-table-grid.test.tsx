/** @vitest-environment jsdom */
import { render, screen } from "@testing-library/react";
import type { ColumnDef } from "@tanstack/react-table";
import { beforeEach, describe, expect, test } from "vitest";
import { DataTable } from "@/components/ui/table/data";

type Row = { code: string; name: string };

const columns: ColumnDef<Row>[] = [
    { accessorKey: "code", header: "Kode", cell: ({ row }) => row.original.code },
    { accessorKey: "name", header: "Nama", cell: ({ row }) => row.original.name },
];

describe("DataTable grid borders", () => {
    beforeEach(() => window.localStorage.clear());

    test("renders a border around every header and body cell", () => {
        render(
            <DataTable
                tableId="grid-test"
                columns={columns}
                data={[{ code: "FG001", name: "Parfum A" }]}
                page={1}
                pageSize={25}
                total={1}
                onPageChange={() => {}}
                onPageSizeChange={() => {}}
                enableReorder={false}
                persistState={false}
            />,
        );

        const headerCells = screen.getAllByRole("columnheader");
        const bodyCells = screen.getAllByRole("cell");

        expect(headerCells.every((cell) => cell.className.includes("border-r"))).toBe(true);
        expect(bodyCells.every((cell) => cell.className.includes("border-r"))).toBe(true);
        expect(screen.getByRole("table").className).toContain("border");
    });

    test("resets malformed persisted column state instead of crashing", () => {
        window.localStorage.setItem("forecast-table-order", JSON.stringify({ code: true }));
        window.localStorage.setItem("forecast-table-visibility", JSON.stringify(["code"]));

        render(
            <DataTable
                tableId="forecast-table"
                columns={columns}
                data={[{ code: "FG001", name: "Parfum A" }]}
                page={1}
                pageSize={25}
                total={1}
                onPageChange={() => {}}
                onPageSizeChange={() => {}}
            />,
        );

        expect(screen.getByRole("table")).toBeTruthy();
        expect(JSON.parse(window.localStorage.getItem("forecast-table-order") ?? "null")).toEqual([
            "code",
            "name",
        ]);
        expect(JSON.parse(window.localStorage.getItem("forecast-table-visibility") ?? "null")).toEqual({});
    });
});
