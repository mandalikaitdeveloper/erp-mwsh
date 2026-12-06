/** @vitest-environment jsdom */
import type { SearchSchemaInput } from "@tanstack/react-router";
import { isRedirect } from "@tanstack/react-router";
import { QueryClient } from "@tanstack/react-query";
import { createStore } from "jotai";
import { describe, expect, it } from "vitest";
import { currentUserAtom } from "@/features/auth/auth.store";
import type { AuthUser } from "@/features/auth/auth.schema";
import { PERMISSIONS, type PermissionKey } from "@/shared/permissions";
import { Route } from "@/app/(application)/outlet/item-stock/sales-import/new";
import { IMPORT_ID } from "./outlet-sales-fixtures";

const { itemStockRead, itemStockSalesImport, itemStockTransfer, itemStockWrite } = PERMISSIONS.outlet;

function storeOf(permissions: PermissionKey[]) {
    const store = createStore();
    const user: AuthUser = { id: "u1", email: "a@b.com", status: "ACTIVE", role: "STAFF", permissions, profile: { first_name: "Mika", last_name: null, photo: null } };
    store.set(currentUserAtom, user);
    return store;
}

// The router passes a full context; the guard reads only the store, so the other fields are left out.
function runBeforeLoad(store: ReturnType<typeof createStore>): { to?: string } | null {
    const beforeLoad = Route.options.beforeLoad;
    if (typeof beforeLoad !== "function") throw new Error("Expected the beforeLoad function");
    try {
        beforeLoad({ context: { store, queryClient: new QueryClient() } } as never);
    } catch (error) {
        if (isRedirect(error)) return error.options;
        throw error;
    }
    return null;
}

describe("wizard route guard (FS01, ui.md S7g Permission matrix)", () => {
    it("does not redirect while no user is loaded, so the bootstrap race stays safe", () => {
        expect(runBeforeLoad(createStore())).toBeNull();
    });

    it("passes a user with the import key", () => {
        expect(runBeforeLoad(storeOf([itemStockRead, itemStockSalesImport]))).toBeNull();
    });

    it("redirects a reader of outlet item stock without the import key", () => {
        expect(runBeforeLoad(storeOf([itemStockRead]))).toMatchObject({ to: "/" });
    });

    it("redirects a writer of outlet item stock without the import key (Permission matrix: Pengubah stok outlet)", () => {
        expect(runBeforeLoad(storeOf([itemStockRead, itemStockWrite]))).toMatchObject({ to: "/" });
    });

    it("redirects a user with the import key but without the read key (Screens: read and the import key)", () => {
        expect(runBeforeLoad(storeOf([itemStockSalesImport]))).toMatchObject({ to: "/" });
    });

    it("redirects a user with another outlet key and a user with no key", () => {
        expect(runBeforeLoad(storeOf([itemStockTransfer]))).toMatchObject({ to: "/" });
        expect(runBeforeLoad(storeOf([]))).toMatchObject({ to: "/" });
    });
});

describe("wizard route validateSearch (AC174)", () => {
    const validate = (raw: Record<string, unknown>) => {
        const fn = Route.options.validateSearch;
        if (typeof fn !== "function") throw new Error("Expected the validateSearch function");
        return fn(raw as Record<string, unknown> & SearchSchemaInput) as Record<string, unknown>;
    };

    it("keeps an import_id that is a UUID and drops the rest", () => {
        expect(validate({ import_id: IMPORT_ID, foo: 1 })).toEqual({ import_id: IMPORT_ID });
        expect(validate({ import_id: "abc" })).toStrictEqual({ import_id: undefined });
    });
});
