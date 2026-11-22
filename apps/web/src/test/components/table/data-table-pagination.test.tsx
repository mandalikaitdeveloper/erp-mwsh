/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { DataTablePagination } from "@/components/ui/table/data-table-pagination";

afterEach(() => {
    cleanup();
});

describe("DataTablePagination", () => {
    it("renders page info correctly when total > 0", () => {
        render(
            <DataTablePagination
                page={2}
                take={25}
                total={120}
                onPageChange={vi.fn()}
                onPageSizeChange={vi.fn()}
            />,
        );
        expect(screen.getByText("26-50")).toBeDefined();
        expect(screen.getByText("120")).toBeDefined();
    });

    it("renders 0-0 when total is 0 and disables navigation", () => {
        render(
            <DataTablePagination
                page={1}
                take={25}
                total={0}
                onPageChange={vi.fn()}
                onPageSizeChange={vi.fn()}
            />,
        );
        expect(screen.getByText("0-0")).toBeDefined();
        const buttons = screen.getAllByRole("button");
        expect(buttons.filter((b) => (b as HTMLButtonElement).disabled).length).toBeGreaterThanOrEqual(4);
    });

    it("names the four icon buttons for screen readers (QA Q9)", () => {
        render(<DataTablePagination page={2} take={25} total={120} onPageChange={vi.fn()} onPageSizeChange={vi.fn()} />);
        for (const name of ["Halaman pertama", "Halaman sebelumnya", "Halaman berikutnya", "Halaman terakhir"]) {
            expect(screen.getByRole("button", { name })).toBeDefined();
        }
    });

    it("invokes onPageChange when clicking next/prev buttons", () => {
        const onPageChange = vi.fn();
        render(
            <DataTablePagination
                page={2}
                take={25}
                total={120}
                onPageChange={onPageChange}
                onPageSizeChange={vi.fn()}
            />,
        );
        const buttons = screen.getAllByRole("button");
        // buttons[0]: first, buttons[1]: prev, buttons[2]: next, buttons[3]: last
        fireEvent.click(buttons[2]!);
        expect(onPageChange).toHaveBeenCalledWith(3);
    });
});
