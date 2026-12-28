// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { RmFilterRow } from "@/features/forecast/rm/components/rm-filter-row";

class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
}
globalThis.ResizeObserver = ResizeObserverMock;
Element.prototype.scrollIntoView = vi.fn();

// The children have their own tests; the filter row test checks only the Priority wiring.
vi.mock("@/features/forecast/rm/components/rm-category-filter", () => ({ RmCategoryFilter: () => <div /> }));
vi.mock("@/features/forecast/rm/components/recommendation-horizon-filters", () => ({ RecommendationHorizonFilters: () => <div /> }));

afterEach(cleanup);

type Table = Parameters<typeof RmFilterRow>[0]["table"];

const makeTable = (overrides: Record<string, unknown> = {}): Table => ({
    search: "", setSearch: vi.fn(), categorySlugs: [], toggleCategorySlug: vi.fn(), setCategorySlugs: vi.fn(),
    status: undefined, setStatus: vi.fn(), workOrderReview: undefined, setWorkOrderReview: vi.fn(),
    priority: undefined, setPriority: vi.fn(), start_month: 1, start_year: 2027, setStartPeriod: vi.fn(),
    horizon: 4, po_months: 3, setHorizon: vi.fn(), visibility: "VISIBLE", resetFilters: vi.fn(), group: "FFO",
    ...overrides,
}) as unknown as Table;

// ui.md → List state in the URL: `priority` is a select "Priority" in the filter row of the group screens (AC3).
describe("RmFilterRow: the Priority filter", () => {
    it("is shown for a Recommendation group and not for Master RM", () => {
        const { unmount } = render(<RmFilterRow table={makeTable()} />);
        expect(screen.getByRole("combobox", { name: "Filter Priority" })).toBeTruthy();
        unmount();
        render(<RmFilterRow table={makeTable({ group: undefined })} />);
        expect(screen.queryByRole("combobox", { name: "Filter Priority" })).toBeNull();
    });

    it("sends the chosen value to the table state", async () => {
        const setPriority = vi.fn();
        render(<RmFilterRow table={makeTable({ setPriority })} />);

        fireEvent.click(screen.getByRole("combobox", { name: "Filter Priority" }));
        fireEvent.click(await screen.findByRole("option", { name: "Priority" }));

        expect(setPriority).toHaveBeenCalledWith("PRIORITY");
    });

    it("shows the value of the URL in the trigger", () => {
        render(<RmFilterRow table={makeTable({ priority: "NON_PRIORITY" })} />);

        expect(within(screen.getByRole("combobox", { name: "Filter Priority" })).getByText("Non-Priority")).toBeTruthy();
    });

    it("shows Reset when only the Priority filter is set, and Reset clears all filters through the table state", () => {
        const resetFilters = vi.fn();
        render(<RmFilterRow table={makeTable({ priority: "PRIORITY", resetFilters })} />);

        fireEvent.click(screen.getByRole("button", { name: /Reset/ }));

        expect(resetFilters).toHaveBeenCalledTimes(1);
    });

    it("shows no Reset when no filter is set", () => {
        render(<RmFilterRow table={makeTable()} />);

        expect(screen.queryByRole("button", { name: /Reset/ })).toBeNull();
    });
});
