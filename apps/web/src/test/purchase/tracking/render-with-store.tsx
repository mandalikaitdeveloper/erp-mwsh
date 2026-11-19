import { render as baseRender, type RenderOptions } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import type { ReactElement, ReactNode } from "react";
import { currentUserAtom } from "@/features/auth/auth.store";
import type { AuthUser } from "@/features/auth/auth.schema";
import { PERMISSIONS } from "@/shared/permissions";

// Component tests run against the real permission store: `<Can>` and `usePermissions` read the user from a jotai store,
// so a control that asks for the wrong permission key fails the test instead of passing on a blanket "allowed" mock.

export const READER_PERMISSIONS: string[] = [PERMISSIONS.purchase.trackingRead, PERMISSIONS.purchase.importRead];
export const WRITER_PERMISSIONS: string[] = [...READER_PERMISSIONS, PERMISSIONS.purchase.trackingWrite];

export const testUser = (permissions: string[], overrides: Partial<AuthUser> = {}): AuthUser => ({
    id: "u1",
    email: "tester@test.local",
    status: "ACTIVE",
    role: "STAFF",
    permissions,
    profile: { first_name: "Mika", last_name: null, photo: null },
    ...overrides,
});

export const testStore = createStore();

/** Signs in a user with exactly these permissions. A system account is `is_system: true` with no grants. */
export function signInWith(permissions: string[], overrides: Partial<AuthUser> = {}): void {
    testStore.set(currentUserAtom, testUser(permissions, overrides));
}

function StoreProvider({ children }: { children: ReactNode }) {
    return <Provider store={testStore}>{children}</Provider>;
}

/** `render` with the permission store. Re-renders keep the provider. */
export function render(ui: ReactElement, options: Omit<RenderOptions, "wrapper"> = {}) {
    return baseRender(ui, { ...options, wrapper: StoreProvider });
}
