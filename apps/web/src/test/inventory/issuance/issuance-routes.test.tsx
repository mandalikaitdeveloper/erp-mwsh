// @vitest-environment jsdom
import { QueryClient } from "@tanstack/react-query";
import { createStore } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthUser } from "@/features/auth/auth.schema";
import { currentUserAtom } from "@/features/auth/auth.store";
import { ApiClientError } from "@/lib/api";
import { PERMISSIONS, type PermissionKey } from "@/shared/permissions";
import { seedRmIssuance } from "./rm/rm-issuance-flag";

vi.mock("@/features/inventory/issuance/rm/issuance.service", () => ({ list: vi.fn(), rekap: vi.fn() }));

import * as rmIssuanceService from "@/features/inventory/issuance/rm/issuance.service";
import { resolveIssuanceLanding } from "@/app/(application)/inventory/issuance";
import { guardFGIssuanceRoute } from "@/app/(application)/inventory/issuance/fg";
import { guardRMIssuanceRoute, loadRMIssuanceList } from "@/app/(application)/inventory/issuance/rm";
import { guardRMIssuanceRekapRoute, loadRMIssuanceRekap } from "@/app/(application)/inventory/issuance/rm/rekap";
import { guardRMIssuanceImportRoute } from "@/app/(application)/inventory/issuance/rm/import";
import { guardIssuanceChannelsRoute } from "@/app/(application)/inventory/issuance/channels";

function makeUser(permissions: PermissionKey[]): AuthUser {
  return {
    id: "issuance-user",
    email: "issuance@example.com",
    status: "ACTIVE",
    role: "STAFF",
    permissions,
    profile: { first_name: "Issuance", last_name: null, photo: null },
  };
}

function storeWith(permissions: PermissionKey[]) {
  const store = createStore();
  store.set(currentUserAtom, makeUser(permissions));
  return store;
}

describe("issuance index route", () => {
  it("redirects to FG first when both read permissions exist", () => {
    const store = storeWith([
      PERMISSIONS.inventory.fgIssuanceRead,
      PERMISSIONS.inventory.rmIssuanceRead,
    ]);

    expect(() => resolveIssuanceLanding(store)).toThrowError(
      expect.objectContaining({ options: expect.objectContaining({ to: "/inventory/issuance/fg" }) }),
    );
  });

  it("falls back to RM when only RM read exists", () => {
    const store = storeWith([PERMISSIONS.inventory.rmIssuanceRead]);

    expect(() => resolveIssuanceLanding(store)).toThrowError(
      expect.objectContaining({ options: expect.objectContaining({ to: "/inventory/issuance/rm" }) }),
    );
  });

  it("throws a 403 without redirect when neither data read permission exists", () => {
    const store = storeWith([PERMISSIONS.inventory.issuanceChannelManage]);

    expect(() => resolveIssuanceLanding(store)).toThrowError(
      new ApiClientError(403, "Permission required: inventory issuance read"),
    );
  });
});

describe("issuance direct route guards", () => {
  it("requires FG issuance read on the FG route", () => {
    expect(() => guardFGIssuanceRoute(storeWith([]))).toThrow();
    expect(() => guardFGIssuanceRoute(storeWith([PERMISSIONS.inventory.fgIssuanceRead]))).not.toThrow();
  });

  it("requires RM issuance read on the RM route", () => {
    expect(() => guardRMIssuanceRoute(storeWith([]))).toThrow();
    expect(() => guardRMIssuanceRoute(storeWith([PERMISSIONS.inventory.rmIssuanceRead]))).not.toThrow();
  });

  it("requires neutral channel manage on the Channel route", () => {
    expect(() => guardIssuanceChannelsRoute(storeWith([PERMISSIONS.inventory.fgIssuanceRead]))).toThrow();
    expect(() => guardIssuanceChannelsRoute(storeWith([PERMISSIONS.inventory.issuanceChannelManage]))).not.toThrow();
  });
});

describe("RM issuance routes while FG Forecast is active (BR4, AC12)", () => {
  const rmUser = (flag: boolean | undefined, permissions: PermissionKey[]) => {
    const store = createStore();
    seedRmIssuance(store, flag, permissions);
    return store;
  };
  const newClient = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const listSearch = { page: 1, take: 10, sortBy: "total_qty", sortOrder: "desc" } as const;
  const rekapSearch = { year: 2026, month: 10, page: 1, take: 25, sortBy: "total_qty", sortOrder: "desc" } as const;

  beforeEach(() => {
    vi.mocked(rmIssuanceService.list).mockResolvedValue({ items: [], total: 0, page: 1, take: 10 });
    vi.mocked(rmIssuanceService.rekap).mockResolvedValue({ items: [], total: 0, year: 2026, month: 10 });
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("the route guard comes first: without the read key, the user gets the 403, not the info page", () => {
    expect(() => guardRMIssuanceRoute(rmUser(false, []))).toThrow();
    expect(() => guardRMIssuanceRekapRoute(rmUser(false, []))).toThrow();
    expect(() => guardRMIssuanceImportRoute(rmUser(false, [PERMISSIONS.inventory.rmIssuanceRead]))).toThrow();
  });

  it("with the key, the guards pass while the flag is false, so the page can show the info page", () => {
    expect(() => guardRMIssuanceRoute(rmUser(false, [PERMISSIONS.inventory.rmIssuanceRead]))).not.toThrow();
    expect(() => guardRMIssuanceRekapRoute(rmUser(false, [PERMISSIONS.inventory.rmIssuanceRead]))).not.toThrow();
    expect(() => guardRMIssuanceImportRoute(rmUser(false, [PERMISSIONS.inventory.rmIssuanceImport]))).not.toThrow();
  });

  it("flag false or missing: the list and rekap loaders run no query", async () => {
    for (const flag of [false, undefined]) {
      const context = { store: rmUser(flag, [PERMISSIONS.inventory.rmIssuanceRead]), queryClient: newClient() };

      await loadRMIssuanceList(context, listSearch);
      await loadRMIssuanceRekap(context, rekapSearch);
    }

    expect(rmIssuanceService.list).not.toHaveBeenCalled();
    expect(rmIssuanceService.rekap).not.toHaveBeenCalled();
  });

  it("flag true: the loaders prefetch the list and the rekap", async () => {
    const context = { store: rmUser(true, [PERMISSIONS.inventory.rmIssuanceRead]), queryClient: newClient() };

    await loadRMIssuanceList(context, listSearch);
    await loadRMIssuanceRekap(context, rekapSearch);

    expect(rmIssuanceService.list).toHaveBeenCalledWith(listSearch);
    expect(rmIssuanceService.rekap).toHaveBeenCalledWith(rekapSearch);
  });
});
