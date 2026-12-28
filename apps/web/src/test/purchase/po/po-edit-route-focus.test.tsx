// @vitest-environment jsdom
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";

type FormPageProps = { slug: string; focus?: { action: string; line?: string }; onFocusHandled?: () => void };
const formPage = vi.hoisted(() => ({ props: undefined as unknown }));

// Only the page and the guard are faked: the route component under test wires `focus`, `line`, and `navigate`.
vi.mock("@/features/purchase/po/components/po-form-page", () => ({
    PurchaseOrderFormPage: (props: FormPageProps) => { formPage.props = props; return null; },
}));
vi.mock("@/features/purchase/po/po-capability-guard", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/features/purchase/po/po-capability-guard")>()),
    PurchaseOrderAuthReadyGuard: ({ children }: { children: ReactNode }) => children,
}));

import { Route } from "@/app/(application)/purchase/po/$slug/edit";

const navigate = vi.fn();
const search = { focus: "FILL_ETA", line: "poi-rm-a", extra: "kept" } as Record<string, unknown>;
const renderRoute = () => {
    const Component = Route.options.component as () => ReactNode;
    render(<Component />);
    return formPage.props as FormPageProps;
};

beforeEach(() => {
    navigate.mockReset();
    vi.spyOn(Route, "useParams").mockReturnValue({ slug: "po-draft-1" } as never);
    vi.spyOn(Route, "useSearch").mockReturnValue(search as never);
    vi.spyOn(Route, "useNavigate").mockReturnValue(navigate as never);
});
afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
});

describe("edit route: blocker link focus (BB70)", () => {
    test("BB70: after focus handling the navigate call clears focus and line from the search with replace: true", () => {
        const props = renderRoute();
        expect(props.focus).toEqual({ action: "FILL_ETA", line: "poi-rm-a" });

        props.onFocusHandled?.();

        expect(navigate).toHaveBeenCalledTimes(1);
        const call = navigate.mock.calls[0]?.[0] as { search: (previous: Record<string, unknown>) => Record<string, unknown>; replace: boolean };
        expect(call.replace).toBe(true);
        const next = call.search(search);
        expect(next.focus).toBeUndefined();
        expect(next.line).toBeUndefined();
        expect(next.extra).toBe("kept");
    });
});
