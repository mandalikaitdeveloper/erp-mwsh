/** @vitest-environment jsdom */
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";

const permissionState = vi.hoisted(() => ({ permissions: new Set<string>() }));
const refreshState = vi.hoisted(() => ({ mutate: vi.fn(), isPending: false }));

vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({
        has: (permission: string) => permissionState.permissions.has(permission),
        hasAny: (permissions: string[]) => permissions.some((p) => permissionState.permissions.has(p)),
        hasAll: (permissions: string[]) => permissions.every((p) => permissionState.permissions.has(p)),
    }),
}));
vi.mock("@/features/master/exchange-rate/use.exchange-rate", () => ({
    useActionRefreshExchangeRates: () => refreshState,
}));

import { ExchangeRateUnavailable } from "@/features/master/exchange-rate/components/exchange-rate-unavailable";

describe("ExchangeRateUnavailable (empty state when no rates are stored)", () => {
    beforeEach(() => {
        permissionState.permissions = new Set();
        refreshState.mutate = vi.fn();
        refreshState.isPending = false;
    });

    test("says that no rates exist yet and when they load", () => {
        render(<ExchangeRateUnavailable />);
        expect(screen.getByRole("alert")).toBeTruthy();
        expect(screen.getByText("Data kurs belum tersedia")).toBeTruthy();
        expect(screen.getByText(/08:15 WIB/)).toBeTruthy();
    });

    test("hides the refresh action without master:exchange_rate:refresh", () => {
        render(<ExchangeRateUnavailable />);
        expect(screen.queryByRole("button", { name: "Perbarui kurs" })).toBeNull();
    });

    test("shows the refresh action with master:exchange_rate:refresh and calls it once per click", () => {
        permissionState.permissions = new Set(["master:exchange_rate:refresh"]);
        render(<ExchangeRateUnavailable />);
        fireEvent.click(screen.getByRole("button", { name: "Perbarui kurs" }));
        expect(refreshState.mutate).toHaveBeenCalledTimes(1);
    });

    test("disables the refresh action while it runs", () => {
        permissionState.permissions = new Set(["master:exchange_rate:refresh"]);
        refreshState.isPending = true;
        render(<ExchangeRateUnavailable />);
        expect((screen.getByRole("button", { name: /Perbarui kurs/ }) as HTMLButtonElement).disabled).toBe(true);
    });
});
