// @vitest-environment jsdom
import { describe, test, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import type { ColumnDef } from "@tanstack/react-table";
import { STOCK_CONDITION_GROUP_ID, stockConditionColumnGroup } from "../condition-columns";

type Row = { good_qty: number | null; hold_qty?: number; reject_qty: number };

const leaves = (group: ColumnDef<Row>) => (("columns" in group && group.columns) || []).map((c) => c.id);

const renderCell = (column: ColumnDef<Row>, row: Row) => {
    const cell = column.cell as (ctx: { row: { original: Row } }) => React.ReactNode;
    render(<>{cell({ row: { original: row } })}</>);
};

describe("stockConditionColumnGroup", () => {
    test("groups GOOD and REJECT under one KONDISI header", () => {
        const group = stockConditionColumnGroup<Row>({ good: (r) => r.good_qty, reject: (r) => r.reject_qty });
        expect(group.id).toBe(STOCK_CONDITION_GROUP_ID);
        expect(group.header).toBe("KONDISI");
        expect(leaves(group)).toEqual(["good_qty", "reject_qty"]);
    });

    test("adds HOLD between GOOD and REJECT when a hold reader is given", () => {
        const group = stockConditionColumnGroup<Row>({ good: (r) => r.good_qty, hold: (r) => r.hold_qty, reject: (r) => r.reject_qty });
        expect(leaves(group)).toEqual(["good_qty", "hold_qty", "reject_qty"]);
    });

    test("formats the value and shows 0 for a missing quantity", () => {
        const group = stockConditionColumnGroup<Row>({
            good: (r) => r.good_qty,
            reject: (r) => r.reject_qty,
            format: (value) => value.toLocaleString("id-ID"),
        });
        const [good, reject] = ("columns" in group && group.columns) || [];
        renderCell(good!, { good_qty: null, reject_qty: 1500 });
        renderCell(reject!, { good_qty: null, reject_qty: 1500 });
        expect(screen.getByText("0")).toBeTruthy();
        expect(screen.getByText("1.500")).toBeTruthy();
    });
});
