// @vitest-environment jsdom
import { createStore } from "jotai";
import { describe, expect, it } from "vitest";
import type { AuthUser } from "@/features/auth/auth.schema";
import { currentUserAtom } from "@/features/auth/auth.store";
import { ApiClientError } from "@/lib/api";
import { PERMISSIONS, type PermissionKey } from "@/shared/permissions";
import { resolveIssuanceLanding } from "@/app/(application)/inventory/issuance";
import { guardFGIssuanceRoute } from "@/app/(application)/inventory/issuance/fg";
import { guardRMIssuanceRoute } from "@/app/(application)/inventory/issuance/rm";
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
