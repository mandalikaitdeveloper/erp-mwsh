/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import type { ResponseDiscontinueLossDTO } from "@erp/shared/forecast/discontinue/discontinue.schema";
import { ALKOHOL_ITEM_ID, FG_ITEM_ID, PERIOD } from "./discontinue.fixtures";

const mocks = vi.hoisted(() => ({
    useDiscontinueLoss: vi.fn(),
}));
vi.mock("@/features/forecast/discontinue/use.discontinue", () => ({
    useDiscontinueLoss: mocks.useDiscontinueLoss,
}));

import { LossDialog } from "@/features/forecast/discontinue/components/loss-dialog";

type LossRow = ResponseDiscontinueLossDTO["rows"][number];

// Stock is the live GOOD total with QC (ID2): one Stok column, no Di QC column. The server sends the buy and remaining values.
const materialRow = (overrides: Partial<LossRow> = {}): LossRow => ({
    item_id: ALKOHOL_ITEM_ID,
    sku: "RM-1",
    name: "Alkohol",
    item_type: "RM",
    uom: "KG",
    stock: 108,
    open_po: 42,
    need: 200,
    need_to_buy: 50,
    remaining: 0,
    unit_price: null,
    remaining_value: null,
    purchase_value: null,
    ...overrides,
});

const loss = (rows: LossRow[]): ResponseDiscontinueLossDTO => ({
    rows,
    remaining_value: 0,
    purchase_value: 0,
    missing_prices: 0,
    anchor_valid: true,
});

const TARGET = { item_id: FG_ITEM_ID, sku: "FG-1", name: "Aurora" };

function renderWith(rows: LossRow[]) {
    mocks.useDiscontinueLoss.mockReturnValue({ data: loss(rows), isLoading: false, isError: false, error: null });
    render(<LossDialog target={TARGET} period={PERIOD} onClose={vi.fn()} />);
}

const headers = (): string[] => screen.getAllByRole("columnheader").map((cell) => cell.textContent?.trim() ?? "");

/** The text of the cell under a column header, read from the loss table row of the first material. */
function valueOf(label: string): string | undefined {
    const index = headers().findIndex((header) => header.toLowerCase() === label.toLowerCase());
    const cells = screen.getByText("Alkohol").closest("tr")?.querySelectorAll("td") ?? [];
    return cells[index]?.textContent?.trim();
}

afterEach(() => {
    vi.resetAllMocks();
});

describe("LossDialog (AC7, AC16)", () => {
    it("loads the loss of the FG item id and the period", () => {
        renderWith([materialRow()]);

        expect(mocks.useDiscontinueLoss.mock.calls[0]).toEqual([FG_ITEM_ID, PERIOD]);
    });

    it("separates the FG name and the period with a spaced dash in the description", () => {
        renderWith([materialRow()]);

        expect(screen.getByText("FG-1 · Aurora — Nov 2026")).toBeTruthy();
    });

    it("shows the columns SKU, Nama, Satuan, Stok, Open PO, Kebutuhan and no Di QC column", () => {
        renderWith([materialRow()]);

        expect(headers().slice(0, 6)).toEqual(["SKU", "Nama", "Satuan", "Stok", "Open PO", "Kebutuhan"]);
        expect(headers()).not.toContain("Di QC");
        expect(screen.queryByText("Di QC")).toBeNull();
    });

    it("AC7: with need 200, stock 108, and Open PO 42, shows need to buy 50 and remaining 0", () => {
        renderWith([materialRow({ need: 200, need_to_buy: 50, remaining: 0 })]);

        expect(valueOf("SKU")).toBe("RM-1");
        expect(valueOf("Stok")).toBe("108");
        expect(valueOf("Perlu Beli")).toBe("50");
        expect(valueOf("Sisa Stok")).toBe("0");
    });

    it("AC7: with need 80, shows need to buy 0 and remaining 28", () => {
        renderWith([materialRow({ stock: 108, need: 80, need_to_buy: 0, remaining: 28 })]);

        expect(valueOf("Perlu Beli")).toBe("0");
        expect(valueOf("Sisa Stok")).toBe("28");
    });
});
