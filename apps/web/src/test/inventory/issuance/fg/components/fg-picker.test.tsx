/** @vitest-environment jsdom */
import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
}
vi.stubGlobal("ResizeObserver", ResizeObserverMock);
Element.prototype.scrollIntoView = vi.fn();

const listMock = vi.hoisted(() => vi.fn());
vi.mock("@/features/inventory/fg/fg.service", () => ({
    list: listMock,
    detail: vi.fn(),
}));

import { FgPicker } from "@/features/inventory/issuance/fg/components/form/fg-picker";

type FgStatus = "PENDING" | "ACTIVE" | "FAVOURITE" | "NEW_LAUNCHING";
type FakeFg = { slug: string; code: string; name: string; status: FgStatus };

const FG_ROWS: FakeFg[] = [
    { slug: "fg-pending", code: "FG-P", name: "Parfum Pending", status: "PENDING" },
    { slug: "fg-active", code: "FG-A", name: "Parfum Active", status: "ACTIVE" },
    { slug: "fg-favourite", code: "FG-F", name: "Parfum Favourite", status: "FAVOURITE" },
    { slug: "fg-new", code: "FG-N", name: "Parfum New Launching", status: "NEW_LAUNCHING" },
];

/** The list endpoint the picker calls: it honours `exclude_status` like `GET /api/app/inventory/fg`. */
function fakeFgList(params: { exclude_status?: FgStatus }) {
    const items = FG_ROWS.filter((row) => row.status !== params.exclude_status);
    // reason: the picker reads only slug, code, and name of each row; the full ResponseFGDTO adds nothing to this test.
    return Promise.resolve({ items, total: items.length, page: 1, take: 50, query: params } as never);
}

function wrapper({ children }: { children: ReactNode }) {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

beforeEach(() => {
    listMock.mockImplementation(fakeFgList);
});

afterEach(() => {
    vi.clearAllMocks();
});

describe("FgPicker (BR6, AC15)", () => {
    test("AC15: asks the FG list without PENDING, as the save does", async () => {
        render(<FgPicker value="" onChange={vi.fn()} />, { wrapper });
        fireEvent.click(screen.getByRole("button"));

        await waitFor(() => expect(listMock).toHaveBeenCalled());
        expect(listMock.mock.calls).toEqual([
            [{ search: undefined, take: 50, sortBy: "name", sortOrder: "asc", page: 1, exclude_status: "PENDING" }],
        ]);
    });

    test("AC15: with FG of status PENDING, ACTIVE, FAVOURITE, and NEW_LAUNCHING, every FG except the PENDING one shows", async () => {
        render(<FgPicker value="" onChange={vi.fn()} />, { wrapper });
        fireEvent.click(screen.getByRole("button"));

        expect(await screen.findByText("FG-A — Parfum Active")).toBeTruthy();
        expect(screen.getByText("FG-F — Parfum Favourite")).toBeTruthy();
        expect(screen.getByText("FG-N — Parfum New Launching")).toBeTruthy();
        expect(screen.queryByText("FG-P — Parfum Pending")).toBeNull();
    });

    test("picking a row sends its slug", async () => {
        const onChange = vi.fn();
        render(<FgPicker value="" onChange={onChange} />, { wrapper });
        fireEvent.click(screen.getByRole("button"));

        fireEvent.click(await screen.findByText("FG-F — Parfum Favourite"));

        expect(onChange).toHaveBeenCalledWith("fg-favourite");
    });
});
