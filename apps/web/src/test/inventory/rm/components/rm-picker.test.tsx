/** @vitest-environment jsdom */
import { useState } from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach, beforeAll } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RmPicker } from "@/features/inventory/rm/components/rm-picker";

beforeAll(() => {
    global.ResizeObserver = class {
        observe() {}
        unobserve() {}
        disconnect() {}
    };
    // cmdk scrolls the active item into view; jsdom lacks this API.
    Element.prototype.scrollIntoView = () => {};
});

type Item = { slug: string; name: string; barcode: string | null };
type ListParams = { search?: string };

const DEFAULT_ITEMS: Item[] = [
    { slug: "rm-a", name: "RM A", barcode: "BC-A" },
    { slug: "rm-b", name: "RM B", barcode: "BC-B" },
];

// Configurable per test: page items (optionally by search), reported total, and error.
let pageItems: (params: ListParams) => Item[] = () => DEFAULT_ITEMS;
let reportedTotal: number | null = null;
let failWith: Error | null = null;
const queryFnMock = vi.fn();

const listMock = vi.fn((params: ListParams) => ({
    queryKey: ["rm", params],
    queryFn: async () => {
        queryFnMock();
        if (failWith) throw failWith;
        const items = pageItems(params);
        return { items, total: reportedTotal ?? items.length, page: 1, take: 50, query: params };
    },
}));

vi.mock("@/features/inventory/rm/rm.queries", () => ({
    inventoryRmQueries: { list: (params: ListParams) => listMock(params) },
}));

function renderWithClient(ui: React.ReactElement) {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

function ControlledPicker({ initial = "" }: { initial?: string }) {
    const [value, setValue] = useState(initial);
    return <RmPicker value={value} onChange={setValue} />;
}

describe("RmPicker", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        pageItems = () => DEFAULT_ITEMS;
        reportedTotal = null;
        failWith = null;
        queryFnMock.mockReset();
    });

    it("shows placeholder when no value selected", () => {
        renderWithClient(<RmPicker value="" onChange={vi.fn()} />);
        expect(screen.getByText("Pilih material RM")).toBeDefined();
    });

    it("does not execute the inventory query while disabled", async () => {
        renderWithClient(<RmPicker value="rm-a" onChange={vi.fn()} disabled />);
        await new Promise((resolve) => setTimeout(resolve, 0));
        expect(queryFnMock).not.toHaveBeenCalled();
    });

    it("uses the injected query without executing the inventory query", async () => {
        const injectedQuery = {
            queryKey: ["forecast.recipe.materials", { page: 1 }] as const,
            queryFn: async () => ({ items: DEFAULT_ITEMS, total: DEFAULT_ITEMS.length }),
        };
        renderWithClient(
            <RmPicker value="" onChange={vi.fn()} queryOptions={() => injectedQuery} />,
        );
        fireEvent.click(screen.getByRole("button"));
        await waitFor(() => expect(screen.getByText(/BC-A — RM A/)).toBeDefined());
        expect(queryFnMock).not.toHaveBeenCalled();
    });

    it("opens popover and lists options, excluding excludeSlugs", async () => {
        renderWithClient(<RmPicker value="" onChange={vi.fn()} excludeSlugs={["rm-b"]} />);
        fireEvent.click(screen.getByRole("button"));
        await waitFor(() => expect(screen.getByText(/BC-A — RM A/)).toBeDefined());
        expect(screen.queryByText(/BC-B — RM B/)).toBeNull();
    });

    it("calls onChange and closes on select", async () => {
        const onChange = vi.fn();
        renderWithClient(<RmPicker value="" onChange={onChange} />);
        fireEvent.click(screen.getByRole("button"));
        await waitFor(() => screen.getByText(/BC-A — RM A/));
        fireEvent.click(screen.getByText(/BC-A — RM A/));
        expect(onChange).toHaveBeenCalledWith("rm-a", expect.objectContaining({ slug: "rm-a", name: "RM A" }));
    });

    it("paired={false} asks only for RM without a paired FG (FG paired RM link)", () => {
        renderWithClient(<RmPicker value="" onChange={vi.fn()} paired={false} />);
        expect(listMock).toHaveBeenCalledWith(expect.objectContaining({ paired: false }));
    });

    it("defaults to is_others: false (exclude the Others bucket)", () => {
        renderWithClient(<RmPicker value="" onChange={vi.fn()} />);
        expect(listMock).toHaveBeenCalledWith(expect.objectContaining({ is_others: false }));
    });

    it("isOthers passes is_others: true (only the Others bucket)", () => {
        renderWithClient(<RmPicker value="" onChange={vi.fn()} isOthers />);
        expect(listMock).toHaveBeenCalledWith(expect.objectContaining({ is_others: true }));
    });

    it("shows selectedLabel when the value is not in the loaded page", async () => {
        renderWithClient(<RmPicker value="rm-far" onChange={vi.fn()} selectedLabel="BC-Z — RM Jauh" />);
        await waitFor(() => expect(listMock).toHaveBeenCalled());
        expect(screen.getByText("BC-Z — RM Jauh")).toBeDefined();
        expect(screen.queryByText("rm-far")).toBeNull();
    });

    it("keeps the picked label after searching for something that excludes it", async () => {
        pageItems = (params) =>
            params.search ? [{ slug: "rm-c", name: "RM C", barcode: "BC-C" }] : DEFAULT_ITEMS;
        renderWithClient(<ControlledPicker />);

        fireEvent.click(screen.getByRole("button"));
        await waitFor(() => screen.getByText(/BC-A — RM A/));
        fireEvent.click(screen.getByText(/BC-A — RM A/));

        fireEvent.click(screen.getByRole("button"));
        fireEvent.change(screen.getByPlaceholderText("Cari barcode atau nama..."), { target: { value: "zzz" } });
        await waitFor(() => expect(screen.getByText(/BC-C — RM C/)).toBeDefined());

        expect(screen.getByText("BC-A — RM A")).toBeDefined();
        expect(screen.queryByText("rm-a")).toBeNull();
    });

    it("shows an empty message when no RM matches", async () => {
        pageItems = () => [];
        renderWithClient(<RmPicker value="" onChange={vi.fn()} />);
        fireEvent.click(screen.getByRole("button"));
        await waitFor(() => expect(screen.getByText("RM tidak ditemukan.")).toBeDefined());
    });

    it("shows an error message when the RM query fails", async () => {
        failWith = new Error("boom");
        renderWithClient(<RmPicker value="" onChange={vi.fn()} />);
        fireEvent.click(screen.getByRole("button"));
        await waitFor(() => expect(screen.getByText("Gagal memuat data RM.")).toBeDefined());
        expect(screen.queryByText("RM tidak ditemukan.")).toBeNull();
    });

    it("hints that more RM exist when total exceeds the loaded page", async () => {
        reportedTotal = 295;
        renderWithClient(<RmPicker value="" onChange={vi.fn()} />);
        fireEvent.click(screen.getByRole("button"));
        await waitFor(() =>
            expect(screen.getByText("Menampilkan 2 dari 295 — ketik untuk mencari")).toBeDefined(),
        );
    });
});
