/** @vitest-environment jsdom */
import { fireEvent, render, screen } from "@testing-library/react";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
    canWrite: true,
    count: { data: { unread_count: 0 } as { unread_count: number } | undefined },
    list: {} as Record<string, unknown>,
    markRead: vi.fn(),
    navigate: vi.fn(),
    fetchNextPage: vi.fn(),
    refetch: vi.fn(),
}));

vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({ has: () => state.canWrite }),
}));
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => state.navigate }));
vi.mock("@/features/me/notification/use.notification", () => ({
    useNotificationCount: () => state.count,
    useNotificationList: () => state.list,
    useActionNotificationRead: () => ({ mutate: state.markRead }),
}));

import { actAsTokenAtom } from "@/features/auth/auth.store";
import { NotificationBell } from "@/features/me/notification/components/notification-bell";

const MESSAGE = "Pembayaran tercatat, cek PO Tracking produksi";
const row = (slug: string, read_at: Date | null) => ({
    slug,
    type: "PO_PAYMENT_RECORDED" as const,
    message: MESSAGE,
    po: { slug: `po-${slug}`, po_number: `PO-${slug}` },
    payment: { amount: 600000, currency: "IDR" as const },
    created_at: new Date("2026-03-04T08:40:00.000Z"),
    read_at,
});
const listOf = (items: ReturnType<typeof row>[], extra: Record<string, unknown> = {}) => ({
    data: { pages: [{ items, total: items.length, page: 1, take: 50 }] },
    isLoading: false,
    isError: false,
    hasNextPage: false,
    isFetchingNextPage: false,
    fetchNextPage: state.fetchNextPage,
    refetch: state.refetch,
    ...extra,
});

function renderBell(actAs = false) {
    const store = createStore();
    if (actAs) store.set(actAsTokenAtom, "act-token");
    return render(
        <JotaiProvider store={store}>
            <NotificationBell />
        </JotaiProvider>,
    );
}

beforeEach(() => {
    state.canWrite = true;
    state.count = { data: { unread_count: 0 } };
    state.list = listOf([]);
});
afterEach(() => vi.clearAllMocks());

describe("NotificationBell button", () => {
    it("renders nothing without purchase:tracking:write", () => {
        state.canWrite = false;
        const { container } = renderBell();
        expect(container.textContent).toBe("");
        expect(screen.queryByRole("button", { name: /Notifikasi/ })).toBeNull();
    });

    it("has an aria-label and hides the badge at 0", () => {
        renderBell();
        const button = screen.getByRole("button", { name: "Notifikasi" });
        expect(button).toBeTruthy();
        expect(screen.queryByTestId("notification-badge")).toBeNull();
    });

    it("shows the count, and 99+ above 99", () => {
        state.count = { data: { unread_count: 3 } };
        const { unmount } = renderBell();
        expect(screen.getByTestId("notification-badge").textContent).toBe("3");
        unmount();
        state.count = { data: { unread_count: 100 } };
        renderBell();
        expect(screen.getByTestId("notification-badge").textContent).toBe("99+");
    });

    it("keeps the badge hidden while the count has not loaded", () => {
        state.count = { data: undefined };
        renderBell();
        expect(screen.queryByTestId("notification-badge")).toBeNull();
    });
});

describe("NotificationBell popover", () => {
    it("shows the empty state", () => {
        renderBell();
        fireEvent.click(screen.getByRole("button", { name: "Notifikasi" }));
        expect(screen.getByText("Belum ada notifikasi.")).toBeTruthy();
    });

    it("shows a skeleton while loading", () => {
        state.list = listOf([], { isLoading: true, data: undefined });
        renderBell();
        fireEvent.click(screen.getByRole("button", { name: "Notifikasi" }));
        expect(screen.getByTestId("notification-skeleton")).toBeTruthy();
    });

    it("shows the load error and retries with Coba lagi", () => {
        state.list = listOf([], { isError: true, data: undefined });
        renderBell();
        fireEvent.click(screen.getByRole("button", { name: "Notifikasi" }));
        expect(screen.getByText("Notifikasi gagal dimuat.")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }));
        expect(state.refetch).toHaveBeenCalledTimes(1);
    });

    it("marks unread rows and shows po number, amount and message", () => {
        state.list = listOf([row("a", null), row("b", new Date("2026-03-05T00:00:00.000Z"))]);
        renderBell();
        fireEvent.click(screen.getByRole("button", { name: "Notifikasi" }));
        expect(screen.getAllByText(MESSAGE)).toHaveLength(2);
        expect(screen.getByText(/PO-a/)).toBeTruthy();
        expect(screen.getAllByText(/Rp\s?600\.000/)).toHaveLength(2);
        const unread = screen.getAllByTestId("notification-unread-dot");
        expect(unread).toHaveLength(1);
        // DS-A05: the unread state is text in the accessible name, not a label on a generic span.
        expect(unread[0]?.getAttribute("aria-hidden")).toBe("true");
        expect(screen.getAllByRole("button", { name: /Belum dibaca/ })).toHaveLength(1);
        expect(screen.getAllByRole("button", { name: new RegExp(MESSAGE) })).toHaveLength(2);
    });

    it("AC38: a click marks read, navigates to the tracking detail, and closes the popover", () => {
        state.list = listOf([row("a", null)]);
        renderBell();
        fireEvent.click(screen.getByRole("button", { name: "Notifikasi" }));
        fireEvent.click(screen.getByText(MESSAGE));
        expect(state.markRead).toHaveBeenCalledWith("a");
        expect(state.navigate).toHaveBeenCalledTimes(1);
        expect(state.navigate.mock.calls[0]?.[0]).toMatchObject({
            to: "/purchase/tracking/$poSlug",
            params: { poSlug: "po-a" },
        });
        expect(screen.queryByText("Notifikasi gagal dimuat.")).toBeNull();
        expect(screen.queryByText(MESSAGE)).toBeNull();
    });

    it("a click on a read row navigates without a mark read call", () => {
        state.list = listOf([row("b", new Date("2026-03-05T00:00:00.000Z"))]);
        renderBell();
        fireEvent.click(screen.getByRole("button", { name: "Notifikasi" }));
        fireEvent.click(screen.getByText(MESSAGE));
        expect(state.markRead).not.toHaveBeenCalled();
        expect(state.navigate).toHaveBeenCalledTimes(1);
    });

    it("AC45: in act-as a click navigates and sends no mark read request", () => {
        state.list = listOf([row("a", null)]);
        renderBell(true);
        fireEvent.click(screen.getByRole("button", { name: "Notifikasi" }));
        fireEvent.click(screen.getByText(MESSAGE));
        expect(state.markRead).not.toHaveBeenCalled();
        expect(state.navigate).toHaveBeenCalledTimes(1);
        expect(state.navigate.mock.calls[0]?.[0]).toMatchObject({ params: { poSlug: "po-a" } });
    });

    it("offers Muat lagi when a next page exists and loads page 2 on click", () => {
        state.list = listOf([row("a", null)], { hasNextPage: true });
        renderBell();
        fireEvent.click(screen.getByRole("button", { name: "Notifikasi" }));
        fireEvent.click(screen.getByRole("button", { name: "Muat lagi" }));
        expect(state.fetchNextPage).toHaveBeenCalledTimes(1);
    });

    it("loads page 2 when the sentinel intersects", () => {
        const observers: { cb: IntersectionObserverCallback }[] = [];
        vi.stubGlobal(
            "IntersectionObserver",
            class {
                constructor(cb: IntersectionObserverCallback) {
                    observers.push({ cb });
                }
                observe() {}
                disconnect() {}
            },
        );
        state.list = listOf([row("a", null)], { hasNextPage: true });
        renderBell();
        fireEvent.click(screen.getByRole("button", { name: "Notifikasi" }));
        expect(observers.length).toBeGreaterThan(0);
        observers[0]!.cb([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver);
        expect(state.fetchNextPage).toHaveBeenCalledTimes(1);
        vi.unstubAllGlobals();
    });
});
