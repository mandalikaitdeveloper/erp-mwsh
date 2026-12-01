/** @vitest-environment jsdom */
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useMonthRangeDraft } from "@/features/warehouse/item-stock/stock/use.month-range";

const RANGE_ERROR = "Rentang bulan maksimal 12 bulan.";

beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-10T03:00:00.000Z"));
});

afterEach(() => {
    cleanup();
    vi.useRealTimers();
});

describe("useMonthRangeDraft (Ringkasan and Kartu Stok range picker, DS-M02)", () => {
    it("shows the applied range of the URL and no error", () => {
        const { result } = renderHook(() => useMonthRangeDraft({ period_month: "2026-10", period_month_to: "2026-11" }, vi.fn()));

        expect(result.current.range).toEqual({ from: "2026-10", to: "2026-11" });
        expect(result.current.error).toBeUndefined();
    });

    it("defaults to the current month when the URL holds no range", () => {
        const { result } = renderHook(() => useMonthRangeDraft({}, vi.fn()));

        expect(result.current.range).toEqual({ from: "2026-12", to: "2026-12" });
    });

    it("applies a valid pick at once and keeps no error", () => {
        const onApply = vi.fn();
        const { result } = renderHook(() => useMonthRangeDraft({}, onApply));

        act(() => result.current.pick({ from: "2026-09", to: "2026-11" }));

        expect(onApply.mock.calls).toEqual([[{ period_month: "2026-09", period_month_to: "2026-11" }]]);
        expect(result.current.error).toBeUndefined();
    });

    it("refuses a range over 12 months: it shows the pick and the error, and applies nothing", () => {
        const onApply = vi.fn();
        const { result } = renderHook(() => useMonthRangeDraft({ period_month: "2026-10", period_month_to: "2026-11" }, onApply));

        act(() => result.current.pick({ from: "2025-01", to: "2026-12" }));

        expect(onApply).not.toHaveBeenCalled();
        expect(result.current.error).toBe(RANGE_ERROR);
        expect(result.current.range).toEqual({ from: "2025-01", to: "2026-12" });
    });

    it("clears the error and the draft when the next pick is valid", () => {
        const onApply = vi.fn();
        const { result } = renderHook(() => useMonthRangeDraft({ period_month: "2026-10", period_month_to: "2026-11" }, onApply));

        act(() => result.current.pick({ from: "2025-01", to: "2026-12" }));
        act(() => result.current.pick({ from: "2026-02", to: "2026-12" }));

        expect(onApply.mock.calls).toEqual([[{ period_month: "2026-02", period_month_to: "2026-12" }]]);
        expect(result.current.error).toBeUndefined();
        expect(result.current.range).toEqual({ from: "2026-10", to: "2026-11" });
    });

    it("resets to the default month: it clears the draft and the error and applies an empty range", () => {
        const onApply = vi.fn();
        const { result } = renderHook(() => useMonthRangeDraft({ period_month: "2026-10", period_month_to: "2026-11" }, onApply));

        act(() => result.current.pick({ from: "2025-01", to: "2026-12" }));
        act(() => result.current.pick({}));

        expect(onApply.mock.calls).toEqual([[{ period_month: undefined, period_month_to: undefined }]]);
        expect(result.current.error).toBeUndefined();
        expect(result.current.range).toEqual({ from: "2026-10", to: "2026-11" });
    });
});
