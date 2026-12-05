/** @vitest-environment jsdom */
import { createStore } from "jotai";
import { expect, it } from "vitest";
import { currentUserAtom } from "@/features/auth/auth.store";
import { PERMISSIONS } from "@/shared/permissions";
import { Route } from "@/app/(application)/qc/sampling-standard/$slug/index";

function runGuard(permissions: string[] | null) {
    const store = createStore();
    if (permissions) store.set(currentUserAtom, {
        id: "reader", email: "reader@example.com", role: "STAFF", status: "ACTIVE", permissions,
        profile: { first_name: "Reader", last_name: null, photo: null },
    });
    const guard = Route.options.beforeLoad;
    if (typeof guard !== "function") throw new Error("Missing route guard");
    // The guard reads only the store from the router context.
    guard({ context: { store } } as never);
}

it("T38.2 denies a user without Incoming read", () => {
    expect(() => runGuard([])).toThrow(expect.objectContaining({ status: 403 }));
});
it("T38.2 allows a user with Incoming read", () => {
    expect(() => runGuard([PERMISSIONS.qc.incomingRead])).not.toThrow();
});
it("T38.2 allows the session to finish loading", () => {
    expect(() => runGuard(null)).not.toThrow();
});
