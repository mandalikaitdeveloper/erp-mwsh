/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { StockLoadError } from "@/features/warehouse/item-stock/stock/components/stock-empty-state";
import { ApiClientError } from "@/lib/api";

afterEach(() => {
    cleanup();
});

describe("StockLoadError (FQ02)", () => {
    it("shows the rate-limit text for a 429", () => {
        render(<StockLoadError error={new ApiClientError(429, "Too many requests")} disabled={false} onRetry={vi.fn()} />);

        expect(screen.getByText("Terlalu banyak permintaan stok. Tunggu sebentar, lalu coba lagi.")).toBeDefined();
    });

    it("shows the connection text for any other error, even a 429 that is not an API error", () => {
        render(<StockLoadError error={new ApiClientError(500, "Internal")} disabled={false} onRetry={vi.fn()} />);
        expect(screen.getByText("Periksa koneksi, lalu coba lagi.")).toBeDefined();
        cleanup();

        render(<StockLoadError error={new Error("429")} disabled={false} onRetry={vi.fn()} />);
        expect(screen.getByText("Periksa koneksi, lalu coba lagi.")).toBeDefined();
    });

    it("disables the retry button while a fetch runs", () => {
        render(<StockLoadError error={new Error("x")} disabled onRetry={vi.fn()} />);

        expect((screen.getByRole("button", { name: "Coba Lagi" }) as HTMLButtonElement).disabled).toBe(true);
    });

    it("calls onRetry once when the retry button is clicked", () => {
        const onRetry = vi.fn();
        render(<StockLoadError error={new Error("x")} disabled={false} onRetry={onRetry} />);

        fireEvent.click(screen.getByRole("button", { name: "Coba Lagi" }));

        expect(onRetry).toHaveBeenCalledTimes(1);
    });
});
