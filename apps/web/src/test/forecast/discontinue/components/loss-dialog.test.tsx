/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import type { ResponseDiscontinueLossDTO } from "@erp/shared/forecast/discontinue/discontinue.schema";
import { PERIOD } from "./discontinue.fixtures";

const mocks = vi.hoisted(() => ({
    useDiscontinueLoss: vi.fn(),
}));
vi.mock("@/features/forecast/discontinue/use.discontinue", () => ({
    useDiscontinueLoss: mocks.useDiscontinueLoss,
}));

import { LossDialog } from "@/features/forecast/discontinue/components/loss-dialog";

type LossRow = ResponseDiscontinueLossDTO["rows"][number];

// RM-1 of AC16 and AC27: stock 50 kg, Di QC 58 kg, Open PO 42 kg. The server sends the buy and remaining values.
const rmRow = (overrides: Partial<LossRow> = {}): LossRow => ({
    rm_slug: "rm-alkohol",
    rm_code: "RM-1",
    rm_name: "Alkohol",
    uom: "KG",
    stock: 50,
    in_qc: 58,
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

const TARGET = { fg_slug: "fg-aurora", fg_code: "FG-1", fg_name: "Aurora" };

function renderWith(rows: LossRow[]) {
    mocks.useDiscontinueLoss.mockReturnValue({ data: loss(rows), isLoading: false, isError: false, error: null });
    render(<LossDialog target={TARGET} period={PERIOD} onClose={vi.fn()} />);
}

/** The text of the cell under a column header, read from the loss table row of RM-1. */
function valueOf(label: string): string | undefined {
    const headers = screen.getAllByRole("columnheader").map((cell) => cell.textContent?.trim().toLowerCase());
    const cells = screen.getByText("Alkohol").closest("tr")?.querySelectorAll("td") ?? [];
    return cells[headers.indexOf(label.toLowerCase())]?.textContent?.trim();
}

afterEach(() => {
    vi.resetAllMocks();
});

describe("LossDialog (AC27)", () => {
    it("AC27: with need 200 kg, shows need to buy 50 kg and remaining 0 kg, with Di QC 58 kg in its column", () => {
        renderWith([rmRow({ need: 200, need_to_buy: 50, remaining: 0 })]);

        expect(valueOf("Di QC")).toBe("58");
        expect(valueOf("Perlu Beli")).toBe("50");
        expect(valueOf("Sisa Stok")).toBe("0");
    });

    it("AC27: with need 80 kg, shows need to buy 0 kg and remaining 28 kg", () => {
        renderWith([rmRow({ need: 80, need_to_buy: 0, remaining: 28 })]);

        expect(valueOf("Di QC")).toBe("58");
        expect(valueOf("Perlu Beli")).toBe("0");
        expect(valueOf("Sisa Stok")).toBe("28");
    });

    it("AC27: shows a dash in the Di QC cell when the server sends no in_qc", () => {
        renderWith([rmRow({ in_qc: undefined })]);

        expect(valueOf("Di QC")).toBe("—");
    });
});
