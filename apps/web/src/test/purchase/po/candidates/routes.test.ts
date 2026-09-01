// @vitest-environment jsdom
import { isRedirect } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";
import { Route as FragranceRoute } from "@/app/(application)/purchase/candidates/fragrance/index";
import { Route as LocalRoute } from "@/app/(application)/purchase/candidates/general-local/index";
import { Route as ImportRoute } from "@/app/(application)/purchase/candidates/general-import/index";

function expectRedirect(callback: () => unknown): void {
    try {
        callback();
        expect.fail("expected redirect");
    } catch (error) {
        expect(isRedirect(error)).toBe(true);
    }
}

describe("removed standalone RM candidate pages", () => {
    it("redirects every legacy candidate URL to its Purchase Draft category page", () => {
        expectRedirect(() => FragranceRoute.options.beforeLoad?.({} as never));
        expectRedirect(() => LocalRoute.options.beforeLoad?.({} as never));
        expectRedirect(() => ImportRoute.options.beforeLoad?.({} as never));
    });

    it("does not retain standalone candidate loaders", () => {
        expect(FragranceRoute.options.loader).toBeUndefined();
        expect(LocalRoute.options.loader).toBeUndefined();
        expect(ImportRoute.options.loader).toBeUndefined();
    });
});
