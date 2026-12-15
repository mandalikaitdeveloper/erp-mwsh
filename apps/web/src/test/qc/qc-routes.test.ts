// @vitest-environment jsdom
import { createStore } from "jotai";
import { isRedirect } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";
import { Route as IncomingListRoute } from "@/app/(application)/qc/incoming/index";
import { Route as IncomingDetailRoute } from "@/app/(application)/qc/incoming/$slug/index";
import { Route as IssueListRoute } from "@/app/(application)/qc/issue/index";
import { Route as IssueDetailRoute } from "@/app/(application)/qc/issue/$slug/index";
import { currentUserAtom } from "@/features/auth/auth.store";
import { PERMISSIONS } from "@/shared/permissions";
import { testUser } from "../purchase/tracking/render-with-store";

// ui.md → Permission matrix: "read QC incoming" needs qc:incoming:read; "read goods issue" needs qc:issue:read.
// Each guard is the real route `beforeLoad`; the context holds only the store (the guard reads nothing else).
type Guard = (context: never) => unknown;
const guard = (before: unknown): Guard => {
    if (typeof before !== "function") throw new Error("The route has no beforeLoad function");
    return before as Guard;
};
const contextFor = (permissions: string[]) => {
    const store = createStore();
    store.set(currentUserAtom, testUser(permissions));
    return { context: { store } } as never;
};

const routes: ReadonlyArray<readonly [string, Guard, string]> = [
    ["/qc/incoming", guard(IncomingListRoute.options.beforeLoad), PERMISSIONS.qc.incomingRead],
    ["/qc/incoming/$slug", guard(IncomingDetailRoute.options.beforeLoad), PERMISSIONS.qc.incomingRead],
    ["/qc/issue", guard(IssueListRoute.options.beforeLoad), PERMISSIONS.qc.issueRead],
    ["/qc/issue/$slug", guard(IssueDetailRoute.options.beforeLoad), PERMISSIONS.qc.issueRead],
];

describe.each(routes)("%s route guard", (_path, run, key) => {
    it(`allows a holder of ${key}`, () => {
        expect(() => run(contextFor([key]))).not.toThrow();
    });

    it(`redirects a user without ${key}`, () => {
        // Another QC read key does not open the screen.
        const other = key === PERMISSIONS.qc.incomingRead ? PERMISSIONS.qc.issueRead : PERMISSIONS.qc.incomingRead;
        try {
            run(contextFor([other, PERMISSIONS.qc.penyerahanRead]));
            expect.fail("Expected the guard to throw a redirect");
        } catch (error) {
            expect(isRedirect(error)).toBe(true);
            if (isRedirect(error)) expect(error.options.to).toBe("/");
        }
    });
});
