// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState, type ReactNode } from "react";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { ApiClientError } from "@/lib/api";
import { buildPurchaseOrder } from "../fixtures";

// The page shell around the editor (the editor itself is covered by po-form-page.test.tsx and po-editor.test.tsx). It carries the
// page rules of the removed wizard page (N10): hand-off of the saved draft, guards, leaving, and the data kept across a failed refresh.

const navigateMock = vi.fn();
const refetchMock = vi.fn();
const guard = { blocked: false, proceed: vi.fn(), stay: vi.fn(), allowLeave: vi.fn() };
let detailState: { error?: ApiClientError; data?: ResponsePurchaseOrderDTO; isLoading: boolean; isError: boolean };
let editorProps: {
    initial?: ResponsePurchaseOrderDTO;
    category?: string;
    onBusyChange: (busy: boolean) => void;
    onDirtyChange?: (dirty: boolean) => void;
    onCancel: () => void;
    onSaved: (po: unknown, created: boolean) => void;
    onSubmitted: (po: unknown) => void;
};

vi.mock("@tanstack/react-router", () => ({
    Link: ({ children, to }: { children: ReactNode; to?: string }) => <a data-to={to}>{children}</a>,
    useNavigate: () => navigateMock,
}));
vi.mock("@/components/providers/page-title", () => ({ usePageTitle: () => undefined }));
vi.mock("@/features/purchase/po/use.po", () => ({ usePurchaseApprovalPolicy: () => ({ isReady: true }), usePurchaseOrderDetail: () => ({ ...detailState, refetch: refetchMock }) }));
vi.mock("@/features/purchase/po/use.po-unsaved-guard", () => ({ useUnsavedChangesGuard: () => guard }));
const guardCalls: { category: string; capability: string }[] = [];
vi.mock("@/features/purchase/po/po-capability-guard", () => ({
    PurchaseOrderCapabilityGuard: ({ children, category, capability }: { children: ReactNode; category: string; capability: string }) => {
        guardCalls.push({ category, capability });
        return <>{children}</>;
    },
}));
vi.mock("@/features/purchase/po/components/form/po-editor", () => ({
    PurchaseOrderEditor: (props: typeof editorProps) => {
        editorProps = props;
        const [typed, setTyped] = useState("");
        return (
            <div>
                <output aria-label="typed">{typed}</output>
                <button onClick={() => props.onBusyChange(true)}>start saving</button>
                <button onClick={() => setTyped("x")}>type</button>
                <button onClick={props.onCancel}>cancel</button>
                <button onClick={() => props.onDirtyChange?.(true)}>make dirty</button>
                <button onClick={() => props.onSaved({ ...buildPurchaseOrder(), slug: "po-9", category: "LOCAL", source: "MANUAL" }, true)}>first save</button>
                <button onClick={() => props.onSaved({ ...buildPurchaseOrder(), slug: "po-a", category: "LOCAL", source: "MANUAL" }, false)}>next save</button>
                <button onClick={() => props.onSubmitted({ slug: "po-a", category: "LOCAL" })}>submitted</button>
            </div>
        );
    },
}));

import { PurchaseOrderFormPage } from "@/features/purchase/po/components/po-form-page";

const draft = (over: Partial<ResponsePurchaseOrderDTO> = {}) => ({ ...buildPurchaseOrder(), slug: "po-a", ...over }) as ResponsePurchaseOrderDTO;

beforeEach(() => {
    for (const mock of [navigateMock, refetchMock, guard.proceed, guard.stay, guard.allowLeave]) mock.mockReset();
    guard.blocked = false;
    guardCalls.length = 0;
    detailState = { data: draft(), isLoading: false, isError: false };
});
afterEach(cleanup);

describe("persisted draft hand-off (AC1)", () => {
    test("opens the saved draft with its current version in the editor", () => {
        render(<PurchaseOrderFormPage slug="po-a" />);
        expect(editorProps.initial?.slug).toBe("po-a");
        expect(editorProps.initial?.version).toBe(1);
        expect(screen.getByText("Manual")).toBeDefined();
    });

    test("a draft that came from a WO says so", () => {
        detailState = { data: draft({ source: "FORECAST_WORK_ORDER" }), isLoading: false, isError: false };
        render(<PurchaseOrderFormPage slug="po-a" />);
        expect(screen.getByText("Work Order")).toBeDefined();
    });

    test("loading and failure show their own state; failure offers retry", () => {
        detailState = { isLoading: true, isError: false };
        render(<PurchaseOrderFormPage slug="po-a" />);
        expect(screen.getByText("Memuat draf PO...")).toBeDefined();
        cleanup();
        detailState = { isLoading: false, isError: true };
        render(<PurchaseOrderFormPage slug="po-a" />);
        fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }));
        expect(refetchMock).toHaveBeenCalledTimes(1);
    });

    test("a PO that is no longer a draft cannot be edited here", () => {
        detailState = { data: draft({ status: "ORDERED" }), isLoading: false, isError: false };
        render(<PurchaseOrderFormPage slug="po-a" />);
        expect(screen.getByText("Hanya draf yang dapat diubah.")).toBeDefined();
        expect(screen.queryByLabelText("typed")).toBeNull();
    });
});

describe("manual entry", () => {
    test("starts with no draft, in the chosen category, as a new PO", () => {
        render(<PurchaseOrderFormPage category="LOCAL" />);
        expect(editorProps.initial).toBeUndefined();
        expect(editorProps.category).toBe("LOCAL");
        expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Buat PO");
        expect(screen.getByText("Kategori: Lokal")).toBeDefined();
    });

    test("names the category of a saved draft too", () => {
        detailState = { data: draft({ category: "IMPORT" }), isLoading: false, isError: false };
        render(<PurchaseOrderFormPage slug="po-a" />);
        expect(screen.getByText("Kategori: Impor")).toBeDefined();
    });
});

describe("saving and leaving", () => {
    test("BR7: the first save lifts the guard and replaces the URL with the edit route", () => {
        render(<PurchaseOrderFormPage category="LOCAL" />);
        fireEvent.click(screen.getByRole("button", { name: "first save" }));
        expect(guard.allowLeave).toHaveBeenCalledTimes(1);
        expect(navigateMock).toHaveBeenCalledWith({ to: "/purchase/po/$slug/edit", params: { slug: "po-9" }, replace: true });
    });

    test.each(["cancel", "next save"])("%s from detail returns to the original terms section", (action) => {
        render(<PurchaseOrderFormPage slug="po-a" returnSection="po-charges" />);
        fireEvent.click(screen.getByRole("button", { name: action }));
        expect(guard.allowLeave).toHaveBeenCalledTimes(1);
        expect(navigateMock).toHaveBeenCalledWith({
            to: "/purchase/po/$slug", params: { slug: "po-a" }, hash: "po-charges", replace: true,
        });
    });

    test("a later save keeps the buyer on the page", () => {
        render(<PurchaseOrderFormPage slug="po-a" />);
        fireEvent.click(screen.getByRole("button", { name: "next save" }));
        expect(navigateMock).not.toHaveBeenCalled();
    });

    test("a submitted PO opens its detail", () => {
        render(<PurchaseOrderFormPage slug="po-a" />);
        fireEvent.click(screen.getByRole("button", { name: "submitted" }));
        expect(guard.allowLeave).toHaveBeenCalledTimes(1);
        expect(navigateMock).toHaveBeenCalledWith({ to: "/purchase/po/$slug", params: { slug: "po-a" } });
    });

    test("Batal leaves at once when nothing changed", () => {
        render(<PurchaseOrderFormPage slug="po-a" />);
        fireEvent.click(screen.getByRole("button", { name: "cancel" }));
        expect(screen.queryByRole("dialog")).toBeNull();
        expect(navigateMock).toHaveBeenCalledWith({ to: "/purchase/po/$slug", params: { slug: "po-a" } });
    });

    test("manual entry leaves to the Draf tab of its category (bugfix 2026-12-02)", () => {
        render(<PurchaseOrderFormPage category="LOCAL" />);
        fireEvent.click(screen.getByRole("button", { name: "cancel" }));
        expect(navigateMock).toHaveBeenCalledWith({ to: "/purchase/po", search: { category: "LOCAL", status: "DRAFT" } });
    });

    test("with unsaved edits, Batal asks before leaving, and the dialog Batal keeps the buyer here", () => {
        render(<PurchaseOrderFormPage slug="po-a" />);
        fireEvent.click(screen.getByRole("button", { name: "make dirty" }));
        fireEvent.click(screen.getByRole("button", { name: "cancel" }));
        expect(screen.getByText("Buang perubahan?")).toBeDefined();
        expect(navigateMock).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole("button", { name: "Batal" }));
        expect(navigateMock).not.toHaveBeenCalled();
        expect(screen.queryByText("Buang perubahan?")).toBeNull();
    });

    test("the header back action shares the discard guard and preserves the edited value", () => {
        render(<PurchaseOrderFormPage slug="po-a" />);
        fireEvent.click(screen.getByRole("button", { name: "type" }));
        fireEvent.click(screen.getByRole("button", { name: "make dirty" }));
        fireEvent.click(screen.getByRole("button", { name: "Kembali ke detail PO" }));
        expect(screen.getByText("Buang perubahan?")).toBeDefined();
        fireEvent.click(screen.getByRole("button", { name: "Batal" }));
        expect(screen.getByLabelText("typed").textContent).toBe("x");
        expect(navigateMock).not.toHaveBeenCalled();
    });

    test("confirming the warning lifts the guard and leaves", () => {
        render(<PurchaseOrderFormPage slug="po-a" />);
        fireEvent.click(screen.getByRole("button", { name: "make dirty" }));
        fireEvent.click(screen.getByRole("button", { name: "cancel" }));
        fireEvent.click(screen.getByRole("button", { name: "Buang" }));
        expect(guard.allowLeave).toHaveBeenCalled();
        expect(navigateMock).toHaveBeenCalledWith({ to: "/purchase/po/$slug", params: { slug: "po-a" } });
    });

    test("a blocked route change shows the same warning; Buang proceeds and Batal stays", () => {
        guard.blocked = true;
        render(<PurchaseOrderFormPage slug="po-a" />);
        expect(screen.getByText("Buang perubahan?")).toBeDefined();
        fireEvent.click(screen.getByRole("button", { name: "Batal" }));
        expect(guard.stay).toHaveBeenCalledTimes(1);
        expect(guard.proceed).not.toHaveBeenCalled();
        cleanup();
        guard.stay.mockReset();
        render(<PurchaseOrderFormPage slug="po-a" />);
        fireEvent.click(screen.getByRole("button", { name: "Buang" }));
        expect(guard.proceed).toHaveBeenCalledTimes(1);
        expect(guard.stay).not.toHaveBeenCalled();
    });
});

describe("capability guard gets the category of the resource (B)", () => {
    test("a saved draft is guarded with its own stored category, for the draft capability", () => {
        detailState = { data: draft({ category: "IMPORT" }), isLoading: false, isError: false };
        render(<PurchaseOrderFormPage slug="po-a" />);
        expect(guardCalls).toContainEqual({ category: "IMPORT", capability: "draft" });
        expect(guardCalls.every((call) => call.category === "IMPORT")).toBe(true);
    });

    test("manual entry is guarded with its chosen category before the editor mounts", () => {
        render(<PurchaseOrderFormPage category="FRAGRANCE" />);
        expect(guardCalls).toContainEqual({ category: "FRAGRANCE", capability: "draft" });
        expect(editorProps.category).toBe("FRAGRANCE");
    });
});

describe("old values never cross a resource change (C)", () => {
    test("another draft starts clean: typed values and dirty state do not carry over", () => {
        const view = render(<PurchaseOrderFormPage slug="po-a" />);
        fireEvent.click(screen.getByRole("button", { name: "type" }));
        fireEvent.click(screen.getByRole("button", { name: "make dirty" }));
        expect(screen.getByLabelText("typed").textContent).toBe("x");
        detailState = { data: draft({ slug: "po-b" }), isLoading: false, isError: false };
        view.rerender(<PurchaseOrderFormPage slug="po-b" />);
        expect(screen.getByLabelText("typed").textContent).toBe("");
        expect(editorProps.initial?.slug).toBe("po-b");
        fireEvent.click(screen.getByRole("button", { name: "cancel" }));
        expect(screen.queryByText("Buang perubahan?")).toBeNull();
    });

    test("another manual category starts clean", () => {
        const view = render(<PurchaseOrderFormPage category="LOCAL" />);
        fireEvent.click(screen.getByRole("button", { name: "type" }));
        view.rerender(<PurchaseOrderFormPage category="IMPORT" />);
        expect(screen.getByLabelText("typed").textContent).toBe("");
        expect(editorProps.category).toBe("IMPORT");
    });

    test("the dirty warning still guards a leave on the same resource", () => {
        render(<PurchaseOrderFormPage slug="po-a" />);
        fireEvent.click(screen.getByRole("button", { name: "make dirty" }));
        fireEvent.click(screen.getByRole("button", { name: "cancel" }));
        expect(screen.getByText("Buang perubahan?")).toBeDefined();
    });
});

describe("a failed background refresh of the same draft keeps the editor and its inputs (data preservation)", () => {
    test.each([401, 403, 404])("a refused read (%i) hides the cached draft in detail edit mode", (status) => {
        detailState = { data: draft(), isLoading: false, isError: true, error: new ApiClientError(status, "Access lost") };
        render(<PurchaseOrderFormPage slug="po-a" returnSection="po-charges" />);
        expect(screen.queryByLabelText("typed")).toBeNull();
        expect(screen.getByText("Gagal memuat PO.")).toBeDefined();
    });

    test("with cached data the editor stays mounted, typed values survive, and a note offers a retry", () => {
        const view = render(<PurchaseOrderFormPage slug="po-a" />);
        fireEvent.click(screen.getByRole("button", { name: "type" }));
        fireEvent.click(screen.getByRole("button", { name: "make dirty" }));
        detailState = { data: draft(), isLoading: false, isError: true };
        view.rerender(<PurchaseOrderFormPage slug="po-a" />);
        expect(screen.getByLabelText("typed").textContent).toBe("x");
        expect(screen.getByText(/Data terbaru gagal dimuat/).previousElementSibling?.tagName).toBe("HEADER");
        fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }));
        expect(refetchMock).toHaveBeenCalledTimes(1);
        // The refresh recovers: the note goes, the inputs are still there.
        detailState = { data: draft(), isLoading: false, isError: false };
        view.rerender(<PurchaseOrderFormPage slug="po-a" />);
        expect(screen.queryByText(/Data terbaru gagal dimuat/)).toBeNull();
        expect(screen.getByLabelText("typed").textContent).toBe("x");
    });

    test("with no usable data the full-page error stays", () => {
        detailState = { isLoading: false, isError: true };
        render(<PurchaseOrderFormPage slug="po-a" />);
        expect(screen.getByText("Gagal memuat PO.")).toBeDefined();
        expect(screen.queryByLabelText("typed")).toBeNull();
    });

    test("the status and category guards still apply to the cached data", () => {
        detailState = { data: draft({ status: "ORDERED" }), isLoading: false, isError: true };
        const { unmount } = render(<PurchaseOrderFormPage slug="po-a" />);
        expect(screen.getByText("Hanya draf yang dapat diubah.")).toBeDefined();
        expect(screen.queryByLabelText("typed")).toBeNull();
        unmount();
        guardCalls.length = 0;
        detailState = { data: draft({ category: "IMPORT" }), isLoading: false, isError: true };
        render(<PurchaseOrderFormPage slug="po-a" />);
        expect(guardCalls).toContainEqual({ category: "IMPORT", capability: "draft" });
    });
});

describe("form page layout (DS-L01, DS-F06)", () => {
    test("the page root is full width with one h1, and no max-width class", () => {
        const { container } = render(<PurchaseOrderFormPage slug="po-a" />);
        const root = container.firstElementChild as HTMLElement;
        expect(root.className).toContain("w-full");
        expect(root.className).not.toMatch(/max-w-/);
        expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    });
});

test("browser navigation while saving stays on the form without offering to discard a pending write", () => {
    detailState = { data: draft(), isLoading: false, isError: false };
    const page = render(<PurchaseOrderFormPage slug="po-a" />);
    fireEvent.click(screen.getByText("start saving"));
    guard.blocked = true;
    page.rerender(<PurchaseOrderFormPage slug="po-a" />);
    expect(screen.queryByText("Buang perubahan?")).toBeNull();
    expect(guard.stay).toHaveBeenCalled();
});
