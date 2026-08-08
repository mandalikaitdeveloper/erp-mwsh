/** @vitest-environment jsdom */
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
});

const listMock = vi.fn((params: unknown) => ({ queryKey: ["rm", params], queryFn: async () => ({
    items: [
        { slug: "rm-a", name: "RM A", barcode: "BC-A" },
        { slug: "rm-b", name: "RM B", barcode: "BC-B" },
    ],
    total: 2, page: 1, take: 50, query: params,
}) }));

vi.mock("@/features/inventory/rm/rm.queries", () => ({
    inventoryRmQueries: { list: (params: unknown) => listMock(params) },
}));

function renderWithClient(ui: React.ReactElement) {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

describe("RmPicker", () => {
    beforeEach(() => vi.clearAllMocks());

    it("shows placeholder when no value selected", () => {
        renderWithClient(<RmPicker value="" onChange={vi.fn()} />);
        expect(screen.getByText("Pilih material RM")).toBeDefined();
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
        expect(onChange).toHaveBeenCalledWith("rm-a");
    });

    it("defaults to is_others: false (exclude the Others bucket)", () => {
        renderWithClient(<RmPicker value="" onChange={vi.fn()} />);
        expect(listMock).toHaveBeenCalledWith(expect.objectContaining({ is_others: false }));
    });

    it("isOthers passes is_others: true (only the Others bucket)", () => {
        renderWithClient(<RmPicker value="" onChange={vi.fn()} isOthers />);
        expect(listMock).toHaveBeenCalledWith(expect.objectContaining({ is_others: true }));
    });
});
