import { render as baseRender, type RenderOptions } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import type { ReactElement, ReactNode } from "react";
import { currentUserAtom } from "@/features/auth/auth.store";
import type { AuthUser } from "@/features/auth/auth.schema";
import { PurchaseOrderCategory } from "@erp/shared/enums";
import { poPermission } from "@/features/purchase/po/po-permissions";
import { PERMISSIONS } from "@/shared/permissions";

type Store = ReturnType<typeof createStore>;

// Component tests run against the real permission store: `<Can>` and `usePermissions` read the user from a jotai store,
// so a control that asks for the wrong permission key fails the test instead of passing on a blanket "allowed" mock.

export const READER_PERMISSIONS: string[] = [PERMISSIONS.purchase.trackingRead, PERMISSIONS.purchase.importRead];
/** A tracking reader of every PO category: the category radio then offers Fragrance, Impor and Lokal, and Fragrance is the default. */
export const ALL_CATEGORIES_READER_PERMISSIONS: string[] = [PERMISSIONS.purchase.trackingRead, ...PurchaseOrderCategory.map((category) => poPermission(category, "read"))];
export const WRITER_PERMISSIONS: string[] = [...READER_PERMISSIONS, PERMISSIONS.purchase.trackingWrite];
export const ALL_CATEGORIES_WRITER_PERMISSIONS: string[] = [...WRITER_PERMISSIONS, ...ALL_CATEGORIES_READER_PERMISSIONS];

export const testUser = (permissions: string[], overrides: Partial<AuthUser> = {}): AuthUser => ({
    id: "u1",
    email: "tester@test.local",
    status: "ACTIVE",
    role: "STAFF",
    permissions,
    profile: { first_name: "Mika", last_name: null, photo: null },
    ...overrides,
});

/** Signs in a user with exactly these permissions in a new store. A system account is `is_system: true` with no grants. */
export function signInWith(permissions: string[], overrides: Partial<AuthUser> = {}): Store {
    const store = createStore();
    store.set(currentUserAtom, testUser(permissions, overrides));
    return store;
}

/** `render` with a permission store of its own: the one from `signInWith`, or a new signed-out one. Re-renders keep the provider. */
export function render(ui: ReactElement, { store, ...options }: Omit<RenderOptions, "wrapper"> & { store?: Store } = {}) {
    const own = store ?? createStore();
    const StoreProvider = ({ children }: { children: ReactNode }) => <Provider store={own}>{children}</Provider>;
    return baseRender(ui, { ...options, wrapper: StoreProvider });
}
