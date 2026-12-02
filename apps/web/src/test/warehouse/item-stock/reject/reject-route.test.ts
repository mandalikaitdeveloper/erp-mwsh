/** @vitest-environment jsdom */
import { expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { createStore } from "jotai";
import { currentUserAtom } from "@/features/auth/auth.store";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";

it("guards both reject routes with both permissions", () => {
    for (const file of ["index.tsx", "$slug.tsx"]) {
        const source = readFileSync(`src/app/(application)/warehouse/item-stock/fg/reject/${file}`, "utf8");
        expect(source.match(/requirePermission\(context\.store/g)).toHaveLength(2);
        expect(source).toContain("itemStockFgRead");
        expect(source).toContain("itemStockFgReject");
    }
});

it("requires both keys for a signed-in user", () => {
    const store = createStore();
    const read = PERMISSIONS.warehouse.itemStockFgRead;
    const reject = PERMISSIONS.warehouse.itemStockFgReject;
    const guard = () => { requirePermission(store, read); requirePermission(store, reject); };
    expect(guard).not.toThrow();
    const user = { id: "u1", email: "a@b.com", status: "ACTIVE" as const, role: "STAFF", permissions: [read], profile: { first_name: "Mika", last_name: null, photo: null } };
    store.set(currentUserAtom, user);
    expect(guard).toThrow();
    store.set(currentUserAtom, { ...user, permissions: [read, reject] });
    expect(guard).not.toThrow();
});
