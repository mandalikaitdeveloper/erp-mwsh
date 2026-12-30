// @vitest-environment jsdom
import { afterEach, describe, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { ResponsePurchasePaymentSummarySchema } from "@erp/shared/purchase/payment/payment.schema";
import { PaymentCards } from "@/features/purchase/payment/components/payment-cards";

const amount = (lines: { currency: string; amount: number }[], amountIdr: number) => ({ lines, amount_idr: amountIdr });
const summary = (overrides: Record<string, unknown> = {}) =>
    ResponsePurchasePaymentSummarySchema.parse({
        total_value: amount([{ currency: "IDR", amount: 50_000_000 }, { currency: "USD", amount: 1000 }], 66_000_000),
        total_paid: amount([{ currency: "IDR", amount: 10_000_000 }], 10_000_000),
        outstanding: amount([{ currency: "IDR", amount: 40_000_000 }, { currency: "USD", amount: 1000 }], 56_000_000),
        due_today: { ...amount([{ currency: "IDR", amount: 40_000_000 }], 40_000_000), term_count: 1 },
        upcoming: { ...amount([], 0), term_count: 0 },
        overdue: { ...amount([{ currency: "USD", amount: 1000 }], 16_000_000), term_count: 2 },
        as_of: "2027-01-15",
        ...overrides,
    });

const cardOf = (title: string): HTMLElement => {
    const heading = screen.getByText(title);
    const card = heading.closest("[data-card]");
    if (!(card instanceof HTMLElement)) throw new Error(`No card for ${title}`);
    return card;
};

afterEach(cleanup);

describe("PaymentCards (BR5, BR6)", () => {
    test("shows the six cards in the order of ui.md", () => {
        render(<PaymentCards summary={summary()} isLoading={false} isError={false} onRetry={vi.fn()} onSelectStatus={vi.fn()} />);
        const titles = Array.from(document.querySelectorAll("[data-card] [data-card-title]")).map((node) => node.textContent);
        expect(titles).toEqual(["Total Purchase Value", "Total Dibayar", "Outstanding", "Jatuh Tempo Hari Ini", "Segera Jatuh Tempo", "Lewat Jatuh Tempo"]);
    });

    test("BR6: one line per currency, never added, then one muted Ekuivalen IDR line", () => {
        render(<PaymentCards summary={summary()} isLoading={false} isError={false} onRetry={vi.fn()} onSelectStatus={vi.fn()} />);
        const value = cardOf("Total Purchase Value");
        expect(within(value).getByText("Rp50.000.000")).toBeTruthy();
        expect(within(value).getByText("$1.000,00")).toBeTruthy();
        expect(within(value).getByText("Ekuivalen IDR Rp66.000.000")).toBeTruthy();
    });

    test("a card with no value shows Rp0 and the status cards show the term count", () => {
        render(<PaymentCards summary={summary()} isLoading={false} isError={false} onRetry={vi.fn()} onSelectStatus={vi.fn()} />);
        const upcoming = cardOf("Segera Jatuh Tempo");
        expect(within(upcoming).getByText("Rp0")).toBeTruthy();
        expect(within(upcoming).getByText("0 termin")).toBeTruthy();
        expect(within(cardOf("Lewat Jatuh Tempo")).getByText("2 termin")).toBeTruthy();
        expect(within(cardOf("Total Dibayar")).queryByText(/termin/)).toBeNull();
    });

    test("the status cards and Outstanding open the tab Termin with their status; the totals do not click", () => {
        const onSelectStatus = vi.fn();
        render(<PaymentCards summary={summary()} isLoading={false} isError={false} onRetry={vi.fn()} onSelectStatus={onSelectStatus} />);
        fireEvent.click(within(cardOf("Lewat Jatuh Tempo")).getByRole("button"));
        fireEvent.click(within(cardOf("Segera Jatuh Tempo")).getByRole("button"));
        fireEvent.click(within(cardOf("Jatuh Tempo Hari Ini")).getByRole("button"));
        fireEvent.click(within(cardOf("Outstanding")).getByRole("button"));
        expect(onSelectStatus.mock.calls).toEqual([["OVERDUE"], ["UPCOMING"], ["DUE_TODAY"], [undefined]]);
        expect(within(cardOf("Total Purchase Value")).queryByRole("button")).toBeNull();
        expect(within(cardOf("Total Dibayar")).queryByRole("button")).toBeNull();
    });

    test("the phone disclosure controls the summary and keeps currency rows aligned without inventing values", () => {
        render(<PaymentCards summary={summary()} isLoading={false} isError={false} onRetry={vi.fn()} onSelectStatus={vi.fn()} />);
        const toggle = screen.getByRole("button", { name: "Ringkasan pembayaran" });
        expect(toggle.getAttribute("aria-expanded")).toBe("false");
        fireEvent.click(toggle);
        expect(toggle.getAttribute("aria-expanded")).toBe("true");
        const panel = document.getElementById(toggle.getAttribute("aria-controls") ?? "");
        const overdue = cardOf("Lewat Jatuh Tempo");
        expect(panel?.contains(overdue)).toBe(true);
        expect(within(overdue).getByText("$1.000,00")).toBeTruthy();
        expect(within(overdue).queryByText("Rp0")).toBeNull();
        fireEvent.click(toggle);
        expect(toggle.getAttribute("aria-expanded")).toBe("false");
    });

    test("busy state: card skeletons only, no values", () => {
        render(<PaymentCards summary={undefined} isLoading isError={false} onRetry={vi.fn()} onSelectStatus={vi.fn()} />);
        expect(screen.getByRole("status", { name: "Memuat ringkasan pembayaran" })).toBeTruthy();
        expect(screen.queryByText("Rp0")).toBeNull();
    });

    test("a failed read shows an Alert with Muat Ulang", () => {
        const onRetry = vi.fn();
        render(<PaymentCards summary={undefined} isLoading={false} isError onRetry={onRetry} onSelectStatus={vi.fn()} />);
        expect(screen.getByRole("alert").textContent).toContain("Ringkasan pembayaran gagal dimuat.");
        fireEvent.click(screen.getByRole("button", { name: "Muat Ulang" }));
        expect(onRetry).toHaveBeenCalledTimes(1);
    });

    test("values keep their place when the same summary renders again (the cards ignore loaded rows, BR23)", () => {
        const data = summary();
        const { rerender } = render(<PaymentCards summary={data} isLoading={false} isError={false} onRetry={vi.fn()} onSelectStatus={vi.fn()} />);
        const before = document.body.textContent;
        rerender(<PaymentCards summary={data} isLoading={false} isError={false} onRetry={vi.fn()} onSelectStatus={vi.fn()} />);
        expect(document.body.textContent).toBe(before);
    });
});
