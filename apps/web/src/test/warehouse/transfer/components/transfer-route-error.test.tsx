/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const router = vi.hoisted(() => ({ invalidate: vi.fn(() => Promise.resolve()) }));
const queryClient = vi.hoisted(() => ({ resetQueries: vi.fn(() => Promise.resolve()) }));
vi.mock("@tanstack/react-router", () => ({
    useRouter: () => router,
    Link: ({ children }: { children: React.ReactNode }) => <a href="/">{children}</a>,
}));
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => queryClient }));

import { TransferRouteError } from "@/features/warehouse/transfer/components/transfer-route-error";
import { ApiClientError } from "@/lib/api";

afterEach(() => {
    cleanup();
    router.invalidate.mockClear();
    queryClient.resetQueries.mockClear();
});

describe("TransferRouteError", () => {
    it("reruns the failed loader through router.invalidate when a 404 page retries (L250)", async () => {
        render(<TransferRouteError error={new ApiClientError(404, "Not found")} reset={vi.fn()} />);

        fireEvent.click(screen.getByRole("button", { name: "Coba Lagi" }));

        await waitFor(() => expect(router.invalidate).toHaveBeenCalledTimes(1));
    });

    it("shows no retry for a 403", () => {
        render(<TransferRouteError error={new ApiClientError(403, "Forbidden")} reset={vi.fn()} />);

        expect(screen.getByText("Akses Ditolak")).toBeTruthy();
        expect(screen.queryByRole("button", { name: "Coba Lagi" })).toBeNull();
    });
});
