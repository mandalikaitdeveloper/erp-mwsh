// @vitest-environment jsdom
import { createStore } from "jotai";
import { describe, expect, it } from "vitest";
import { requirePermission } from "@/features/auth/require-permission";
import { currentUserAtom } from "@/features/auth/auth.store";
import { PERMISSIONS } from "@/shared/permissions";
import { WAREHOUSE_READ_BASE, buildWarehouseReadKey } from "@erp/shared/rbac/scoped-keys";
import type { AuthUser } from "@/features/auth/auth.schema";

function makeUser(overrides: Partial<AuthUser> = {}): AuthUser {
  return {
    id: "u1",
    email: "a@b.com",
    status: "ACTIVE",
    role: "STAFF",
    permissions: [],
    profile: { first_name: "Mika", last_name: null, photo: null },
    ...overrides,
  };
}

describe("requirePermission", () => {
  it("does nothing when no user is loaded yet (bootstrap race)", () => {
    const store = createStore();
    expect(() => requirePermission(store, PERMISSIONS.warehouse.read)).not.toThrow();
  });

  it("passes when the user holds the required permission", () => {
    const store = createStore();
    store.set(currentUserAtom, makeUser({ permissions: [PERMISSIONS.warehouse.read] }));
    expect(() => requirePermission(store, PERMISSIONS.warehouse.read)).not.toThrow();
  });

  it("passes when the user holds at least one of an array of required permissions", () => {
    const store = createStore();
    store.set(currentUserAtom, makeUser({ permissions: [PERMISSIONS.supplier.fragranceRead] }));
    expect(() =>
      requirePermission(store, [PERMISSIONS.supplier.read, PERMISSIONS.supplier.fragranceRead]),
    ).not.toThrow();
  });

  it("redirects when the user lacks the required permission", () => {
    const store = createStore();
    store.set(currentUserAtom, makeUser({ permissions: [] }));
    expect(() => requirePermission(store, PERMISSIONS.warehouse.read)).toThrow();
  });

  describe("orScoped (ADR 0008)", () => {
    const options = { orScoped: WAREHOUSE_READ_BASE };

    it("passes with one scoped key of the base (AC19)", () => {
      const store = createStore();
      store.set(currentUserAtom, makeUser({ permissions: [buildWarehouseReadKey("pusat-sby")] }));
      expect(() => requirePermission(store, PERMISSIONS.warehouse.read, options)).not.toThrow();
    });

    it("passes with the static key", () => {
      const store = createStore();
      store.set(currentUserAtom, makeUser({ permissions: [PERMISSIONS.warehouse.read] }));
      expect(() => requirePermission(store, PERMISSIONS.warehouse.read, options)).not.toThrow();
    });

    it("redirects with no warehouse key at all", () => {
      const store = createStore();
      store.set(currentUserAtom, makeUser({ permissions: [PERMISSIONS.warehouse.create] }));
      expect(() => requirePermission(store, PERMISSIONS.warehouse.read, options)).toThrow();
    });

    it("does not accept a malformed scoped key", () => {
      const store = createStore();
      store.set(currentUserAtom, makeUser({ permissions: ["warehouse:read:", "warehouse:read:*"] }));
      expect(() => requirePermission(store, PERMISSIONS.warehouse.read, options)).toThrow();
    });

    it("ignores a scoped key when orScoped is not set", () => {
      const store = createStore();
      store.set(currentUserAtom, makeUser({ permissions: [buildWarehouseReadKey("pusat-sby")] }));
      expect(() => requirePermission(store, PERMISSIONS.warehouse.read)).toThrow();
    });
  });

  describe("orScopedKey: the key of this record only (FS01)", () => {
    const options = (slug: string) => ({ orScopedKey: () => buildWarehouseReadKey(slug) });
    const guard = (permissions: string[], slug: string, isSystemRole = false) => {
      const store = createStore();
      store.set(currentUserAtom, makeUser({ role: isSystemRole ? "developer" : "STAFF", permissions }));
      return () => requirePermission(store, PERMISSIONS.warehouse.read, options(slug));
    };

    it("passes for the key of this Warehouse", () => {
      expect(guard([buildWarehouseReadKey("pusat-sby")], "pusat-sby")).not.toThrow();
    });

    it("redirects for the key of another Warehouse", () => {
      expect(guard([buildWarehouseReadKey("grm-prd")], "pusat-sby")).toThrow();
    });

    it("passes for warehouse:read", () => {
      expect(guard([PERMISSIONS.warehouse.read], "pusat-sby")).not.toThrow();
    });

    it("passes for a super admin", () => {
      expect(guard([], "pusat-sby", true)).not.toThrow();
      expect(guard(["*"], "pusat-sby")).not.toThrow();
    });

    it("redirects, and does not throw the builder error, for a slug the builder refuses", () => {
      const run = guard([buildWarehouseReadKey("pusat-sby")], "a:b*");
      let thrown: unknown;
      try {
        run();
      } catch (error) {
        thrown = error;
      }
      expect(thrown).toBeInstanceOf(Response);
      expect(thrown).not.toBeInstanceOf(Error);
    });

    it("does not widen to every Warehouse: orScopedKey alone ignores a different scoped key", () => {
      expect(guard([buildWarehouseReadKey("pusat-sby-2")], "pusat-sby")).toThrow();
    });
  });

  it("bypasses the check for a wildcard-permission super-admin", () => {
    const store = createStore();
    store.set(currentUserAtom, makeUser({ permissions: ["*"] }));
    expect(() => requirePermission(store, PERMISSIONS.warehouse.read)).not.toThrow();
  });

  it("bypasses the check for the developer super-admin role", () => {
    const store = createStore();
    store.set(currentUserAtom, makeUser({ role: "developer", permissions: [] }));
    expect(() => requirePermission(store, PERMISSIONS.warehouse.read)).not.toThrow();
  });
});
