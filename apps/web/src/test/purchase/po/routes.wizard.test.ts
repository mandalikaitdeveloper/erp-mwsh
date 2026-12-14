// @vitest-environment jsdom
import { createStore } from "jotai";
import { isRedirect } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";
import { Route as NewRoute } from "@/app/(application)/purchase/po/new/index";
import { Route as EditRoute } from "@/app/(application)/purchase/po/$slug/edit";
import { currentUserAtom } from "@/features/auth/auth.store";
import type { AuthUser } from "@/features/auth/auth.schema";
import { PERMISSIONS } from "@/shared/permissions";
import { ApiClientError } from "@/lib/api";

const user = (permissions: string[]): AuthUser => ({
    id: "u1", email: "a@b.com", status: "ACTIVE", role: "STAFF", permissions,
    profile: { first_name: "Mika", last_name: null, photo: null },
});
const context = (permissions: string[]) => {
    const store = createStore();
    store.set(currentUserAtom, user(permissions));
    return { context: { store } };
};
const LOCAL_DRAFT = [PERMISSIONS.purchase.localRead, PERMISSIONS.purchase.localWrite, PERMISSIONS.supplier.read, PERMISSIONS.inventory.rmRead, PERMISSIONS.master.chargeCategoryRead];

const validate = (route: typeof NewRoute | typeof EditRoute, search: unknown) =>
    (route.options.validateSearch as (search: unknown) => Record<string, unknown>)(search);

describe("manual draft route /purchase/po/new", () => {
    it("reads the category and the step from the URL", () => {
        expect(validate(NewRoute, { category: "LOCAL", step: "material" })).toEqual({ category: "LOCAL", step: "material" });
        expect(validate(NewRoute, { category: "NOPE", step: "material" })).toEqual({ step: "material" });
    });

    it("lets a user with the draft capability of the category in", () => {
        expect(() => NewRoute.options.beforeLoad?.({ ...context(LOCAL_DRAFT), search: { category: "LOCAL" } } as never)).not.toThrow();
    });

    it("refuses a reader without the draft capability of the category (403)", () => {
        try {
            NewRoute.options.beforeLoad?.({ ...context([PERMISSIONS.purchase.localRead]), search: { category: "LOCAL" } } as never);
            expect.fail("Expected 403");
        } catch (error) {
            expect(error).toBeInstanceOf(ApiClientError);
            expect(error).toMatchObject({ status: 403 });
        }
    });

    it("without a category, goes to the first category the user can draft", () => {
        try {
            NewRoute.options.beforeLoad?.({ ...context(LOCAL_DRAFT), search: {} } as never);
            expect.fail("Expected a redirect");
        } catch (error) {
            expect(isRedirect(error)).toBe(true);
            expect(error).toMatchObject({ options: { to: "/purchase/po/new", search: { category: "LOCAL" } } });
        }
    });

    it("refuses a user who can draft in no category", () => {
        try {
            NewRoute.options.beforeLoad?.({ ...context([PERMISSIONS.purchase.localRead]), search: {} } as never);
            expect.fail("Expected 403");
        } catch (error) {
            expect(error).toMatchObject({ status: 403 });
        }
    });
});

describe("route guards during auth bootstrap and across permissions (B)", () => {
    const emptyContext = { context: { store: createStore() } };
    const denied = (run: () => unknown) => {
        try {
            run();
            expect.fail("Expected 403");
        } catch (error) {
            expect(error).toBeInstanceOf(ApiClientError);
            expect(error).toMatchObject({ status: 403 });
        }
    };

    it("does not decide before the user is loaded, for /new with and without a category, and for /edit", () => {
        expect(() => NewRoute.options.beforeLoad?.({ ...emptyContext, search: { category: "LOCAL" } } as never)).not.toThrow();
        expect(() => NewRoute.options.beforeLoad?.({ ...emptyContext, search: {} } as never)).not.toThrow();
        expect(() => EditRoute.options.beforeLoad?.(emptyContext as never)).not.toThrow();
    });

    it.each([
        ["supplier:read", PERMISSIONS.supplier.read],
        ["inventory:rm:read", PERMISSIONS.inventory.rmRead],
        ["master:charge_category:read", PERMISSIONS.master.chargeCategoryRead],
    ])("refuses a writer who lacks the lookup permission %s", (_, missing) => {
        denied(() => NewRoute.options.beforeLoad?.({ ...context(LOCAL_DRAFT.filter((key) => key !== missing)), search: { category: "LOCAL" } } as never));
    });

    it("lets a writer without warehouse:read open the draft form (BR17: Purchasing needs no Warehouse key)", () => {
        expect(LOCAL_DRAFT).not.toContain(PERMISSIONS.warehouse.read);
        expect(() => NewRoute.options.beforeLoad?.({ ...context(LOCAL_DRAFT), search: { category: "LOCAL" } } as never)).not.toThrow();
    });

    it("refuses a user whose draft capability belongs to another category", () => {
        const importDraft = [PERMISSIONS.purchase.importRead, PERMISSIONS.purchase.importWrite, PERMISSIONS.supplier.read, PERMISSIONS.inventory.rmRead, PERMISSIONS.master.chargeCategoryRead];
        denied(() => NewRoute.options.beforeLoad?.({ ...context(importDraft), search: { category: "LOCAL" } } as never));
        expect(() => NewRoute.options.beforeLoad?.({ ...context(importDraft), search: { category: "IMPORT" } } as never)).not.toThrow();
    });
});

describe("draft edit route /purchase/po/$slug/edit", () => {
    it("reads an optional step", () => {
        expect(validate(EditRoute, { step: "material" })).toEqual({ step: "material" });
        expect(validate(EditRoute, {})).toEqual({});
    });

    it("maps an old step=charges link to the first step instead of failing (BR1)", () => {
        expect(validate(EditRoute, { step: "charges" })).toEqual({ step: "supplier" });
    });

    it("needs a PO read, and the page checks the draft capability of the real category", () => {
        expect(EditRoute.options.beforeLoad?.(context([PERMISSIONS.purchase.localRead]) as never)).toBe(true);
        try {
            EditRoute.options.beforeLoad?.(context([PERMISSIONS.supplier.read]) as never);
            expect.fail("Expected 403");
        } catch (error) {
            expect(error).toBeInstanceOf(ApiClientError);
            expect(error).toMatchObject({ status: 403 });
        }
    });
});
