/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { ResponseRecommendationPurchaseEstimateOptionDTO } from "@erp/shared/forecast/recommendation/recommendation.schema";

// jsdom has no ResizeObserver or scrollIntoView; the Radix select needs both.
class ResizeObserverMock { observe() {} unobserve() {} disconnect() {} }
vi.stubGlobal("ResizeObserver", ResizeObserverMock);
Element.prototype.scrollIntoView = vi.fn();
Element.prototype.hasPointerCapture = vi.fn(() => false);

import {
    fallbackUnitOptions,
    PurchaseEstimateFilters,
} from "@/features/forecast/recommendation/purchase-estimate/components/purchase-estimate-filters";

const SEARCH = { kind: "RM_GROUP", key: "FP_IMPORT", month: 11, year: 2026 } as const;
const unitOf = (kind: "RM_GROUP" | "DISCONTINUE", key: string) => ({ kind, key, month: 11, year: 2026 }) as const;

const API_OPTIONS: ResponseRecommendationPurchaseEstimateOptionDTO[] = [
    { unit: unitOf("RM_GROUP", "FFO"), label: "FFO November 2026", kind_group: "RM_GROUP" },
    { unit: unitOf("RM_GROUP", "FP_IMPORT"), label: "FP Import November 2026", kind_group: "RM_GROUP" },
    { unit: unitOf("RM_GROUP", "FP_LOCAL"), label: "FP Local November 2026", kind_group: "RM_GROUP" },
    { unit: unitOf("RM_GROUP", "TESTER"), label: "Kertas Tester November 2026", kind_group: "RM_GROUP" },
    { unit: unitOf("DISCONTINUE", "DISCONTINUE"), label: "Discontinue November 2026", kind_group: "DISCONTINUE" },
];

afterEach(() => vi.restoreAllMocks());

describe("PurchaseEstimateFilters Unit trigger", () => {
    it("shows only the label of the selected unit after the options change from the fallback to the API list", () => {
        const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
        const onChange = vi.fn();
        const { rerender } = render(<PurchaseEstimateFilters search={SEARCH} options={fallbackUnitOptions(SEARCH)} onChange={onChange} />);
        expect(screen.getByRole("combobox", { name: "Unit" }).textContent).toBe("FP Import");

        rerender(<PurchaseEstimateFilters search={SEARCH} options={API_OPTIONS} onChange={onChange} />);
        expect(screen.getByRole("combobox", { name: "Unit" }).textContent).toBe("FP Import November 2026");

        const next = { ...SEARCH, key: "FFO" };
        rerender(<PurchaseEstimateFilters search={next} options={fallbackUnitOptions(next)} onChange={onChange} />);
        rerender(<PurchaseEstimateFilters search={next} options={API_OPTIONS} onChange={onChange} />);
        expect(screen.getByRole("combobox", { name: "Unit" }).textContent).toBe("FFO November 2026");

        const sameKey = errors.mock.calls.filter((call) => String(call[0]).includes("same key"));
        expect(sameKey).toEqual([]);
    });

    it("shows the placeholder when no option matches the search", () => {
        render(<PurchaseEstimateFilters search={{ ...SEARCH, key: "UNKNOWN" }} options={API_OPTIONS} onChange={vi.fn()} />);
        expect(screen.getByRole("combobox", { name: "Unit" }).textContent).toBe("Pilih Unit");
    });

    it("calls onChange once when the user picks another unit", () => {
        const onChange = vi.fn();
        render(<PurchaseEstimateFilters search={SEARCH} options={API_OPTIONS} onChange={onChange} />);
        fireEvent.keyDown(screen.getByRole("combobox", { name: "Unit" }), { key: "ArrowDown" });
        fireEvent.click(screen.getByRole("option", { name: "FFO November 2026" }));
        expect(onChange).toHaveBeenCalledTimes(1);
        expect(onChange).toHaveBeenCalledWith({ ...SEARCH, key: "FFO" });
    });
});
