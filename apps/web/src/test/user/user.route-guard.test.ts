// @vitest-environment jsdom
import { QueryClient } from "@tanstack/react-query";
import { createStore } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/features/me/act-as/act-as.service", () => ({
  status: vi.fn(),
  listTargets: vi.fn(),
  startSession: vi.fn(),
  resumeSession: vi.fn(),
  endSession: vi.fn(),
}));
vi.mock("@/features/user/user.service", () => ({ list: vi.fn() }));

import * as actAsService from "@/features/me/act-as/act-as.service";
import * as userService from "@/features/user/user.service";
import {
  actAsCanStartAtom,
  beginActAsAtom,
  currentUserAtom,
} from "@/features/auth/auth.store";
import type { AuthUser } from "@/features/auth/auth.schema";
import { prefetchUserManagement, requireUserManagementAccess } from "@/features/user/user-access";
import { PERMISSIONS } from "@/shared/permissions";

function makeUser(overrides: Partial<AuthUser> = {}): AuthUser {
  return {
    id: "u1",
    email: "a@b.com",
    status: "ACTIVE",
    role: "staff",
    permissions: [],
    profile: { first_name: "Mika", last_name: null, photo: null },
    ...overrides,
  };
}

function setup(user: AuthUser | null) {
  const store = createStore();
  if (user) store.set(currentUserAtom, user);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return { store, queryClient, context: { store, queryClient } };
}

const STATUS_CAN_START = { can_start: true, session: null };
const STATUS_CANNOT_START = { can_start: false, session: null };

beforeEach(() => {
  vi.mocked(actAsService.status).mockResolvedValue(STATUS_CANNOT_START);
});

afterEach(() => vi.clearAllMocks());

describe("requireUserManagementAccess (UX only, AC25, AC27)", () => {
  it("passes with user:read and reads no act-as status", async () => {
    const { context } = setup(makeUser({ permissions: [PERMISSIONS.user.read] }));

    await expect(requireUserManagementAccess(context)).resolves.toBeUndefined();
    expect(actAsService.status).not.toHaveBeenCalled();
  });

  it("passes for a system account", async () => {
    const { context } = setup(makeUser({ is_system: true }));

    await expect(requireUserManagementAccess(context)).resolves.toBeUndefined();
    expect(actAsService.status).not.toHaveBeenCalled();
  });

  it("passes without user:read when can_start is true (target view)", async () => {
    vi.mocked(actAsService.status).mockResolvedValue(STATUS_CAN_START);
    const { context } = setup(makeUser());

    await expect(requireUserManagementAccess(context)).resolves.toBeUndefined();
    expect(actAsService.status).toHaveBeenCalledTimes(1);
  });

  it("redirects without user:read and without can_start", async () => {
    const { context } = setup(makeUser());

    await expect(requireUserManagementAccess(context)).rejects.toMatchObject({ options: { to: "/" } });
  });

  it("uses the known can_start of the store and reads no status", async () => {
    const { context, store } = setup(makeUser());
    store.set(actAsCanStartAtom, true);

    await expect(requireUserManagementAccess(context)).resolves.toBeUndefined();
    expect(actAsService.status).not.toHaveBeenCalled();
  });

  it("does nothing before the user loads (bootstrap race)", async () => {
    const { context } = setup(null);

    await expect(requireUserManagementAccess(context)).resolves.toBeUndefined();
  });

  it("redirects during act-as when the target lacks user:read, without reading the status", async () => {
    const { context, store } = setup(makeUser({ permissions: [PERMISSIONS.user.read] }));
    store.set(beginActAsAtom, {
      user: makeUser({ id: "t1", email: "sari@example.test" }),
      token: "ACT-TOKEN",
      session: {
        target: { id: "t1", email: "sari@example.test", name: "Sari" },
        started_at: new Date("2026-11-17T09:00:00.000Z"),
        expires_at: new Date("2026-11-17T10:00:00.000Z"),
      },
    });
    store.set(actAsCanStartAtom, true);

    await expect(requireUserManagementAccess(context)).rejects.toMatchObject({ options: { to: "/" } });
    expect(actAsService.status).not.toHaveBeenCalled();
  });
});

describe("prefetchUserManagement", () => {
  it("loads the full list with user:read", async () => {
    vi.mocked(userService.list).mockResolvedValue({ items: [], total: 0, page: 1, take: 20, query: {} });
    const { context } = setup(makeUser({ permissions: [PERMISSIONS.user.read] }));

    await prefetchUserManagement(context, { search: "sari", page: 2, take: 20 });

    expect(userService.list).toHaveBeenCalledWith({ search: "sari", page: 2, take: 20 });
    expect(actAsService.listTargets).not.toHaveBeenCalled();
  });

  it("loads the target list without user:read, with the search, page, and take", async () => {
    vi.mocked(actAsService.listTargets).mockResolvedValue({ items: [], total: 0, page: 1, take: 20, query: { page: 1, take: 20 } });
    const { context } = setup(makeUser());

    await prefetchUserManagement(context, { search: "sari" });

    expect(actAsService.listTargets).toHaveBeenCalledWith({ search: "sari", page: 1, take: 20 });
    expect(userService.list).not.toHaveBeenCalled();
  });
});
