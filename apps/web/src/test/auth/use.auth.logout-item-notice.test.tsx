/** @vitest-environment jsdom */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-router")>()),
  useNavigate: () => vi.fn(),
}));
vi.mock("@/features/me/act-as/act-as.service", () => ({
  status: vi.fn(),
  listTargets: vi.fn(),
  startSession: vi.fn(),
  resumeSession: vi.fn(),
  endSession: vi.fn(),
}));

import * as authService from "@/features/auth/auth.service";
import { useActionAuth } from "@/features/auth/use.auth";
import { accessTokenAtom, currentUserAtom } from "@/features/auth/auth.store";
import type { AuthUser } from "@/features/auth/auth.schema";
import { itemRefreshFailureAtom } from "@/features/item/item-refresh-notice";

const USER: AuthUser = {
  id: "u1",
  email: "a@example.test",
  status: "ACTIVE",
  role: "manager",
  permissions: [],
  profile: { first_name: "A", last_name: null, photo: null },
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe("logout clears the item refresh notice (F-4)", () => {
  it("removes a notice that names the previous user's saved item", async () => {
    const store = createStore();
    store.set(accessTokenAtom, "OWN-TOKEN");
    store.set(currentUserAtom, USER);
    store.set(itemRefreshFailureAtom, { type: "fg", message: "Produk GOR-30 tersimpan. Data terbaru gagal dimuat." });
    vi.spyOn(authService, "logout").mockResolvedValue({ ok: true });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={qc}>
        <JotaiProvider store={store}>{children}</JotaiProvider>
      </QueryClientProvider>
    );
    const { result } = renderHook(() => useActionAuth(), { wrapper });

    await act(async () => {
      await result.current.logout.mutateAsync().catch(() => undefined);
    });

    expect(store.get(itemRefreshFailureAtom)).toBeNull();
  });
});
