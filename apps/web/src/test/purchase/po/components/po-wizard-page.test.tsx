// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState, type ReactNode } from "react";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { buildPurchaseOrder } from "../fixtures";

const navigateMock = vi.fn();
const refetchMock = vi.fn();
const guard = { blocked: false, proceed: vi.fn(), stay: vi.fn(), allowLeave: vi.fn() };
let detailState: { data?: ResponsePurchaseOrderDTO; isLoading: boolean; isError: boolean };
let editorProps: { initial?: ResponsePurchaseOrderDTO; category?: string; wizard: { step: string; onStepChange: (s: string) => void; onLeave: () => void; onDirtyChange?: (d: boolean) => void }; onSaved: (po: unknown) => void };

vi.mock("@tanstack/react-router", () => ({
    Link: ({ children, to }: { children: ReactNode; to?: string }) => <a data-to={to}>{children}</a>,
    useNavigate: () => navigateMock,
}));
vi.mock("@/components/providers/page-title", () => ({ usePageTitle: () => undefined }));
vi.mock("@/features/purchase/po/use.po", () => ({ usePurchaseOrderDetail: () => ({ ...detailState, refetch: refetchMock }) }));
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
                <button onClick={() => setTyped("x")}>type</button>
                <output aria-label="step">{props.wizard.step}</output>
                <button onClick={props.wizard.onLeave}>leave</button>
                <button onClick={() => props.wizard.onDirtyChange?.(true)}>make dirty</button>
                <button onClick={() => props.onSaved({ slug: "po-9", category: "LOCAL" })}>save</button>
            </div>
        );
    },
}));

import { PurchaseOrderWizardPage } from "@/features/purchase/po/components/po-wizard-page";

const draft = (over: Partial<ResponsePurchaseOrderDTO> = {}) => ({ ...buildPurchaseOrder(), slug: "po-a", ...over }) as ResponsePurchaseOrderDTO;

beforeEach(() => {
    for (const mock of [navigateMock, refetchMock, guard.proceed, guard.stay, guard.allowLeave]) mock.mockReset();
    guard.blocked = false;
    guardCalls.length = 0;
    detailState = { data: draft(), isLoading: false, isError: false };
});
afterEach(cleanup);

describe("persisted draft hand-off (AC1)", () => {
    test("opens the saved draft with its current version in the wizard, from the first step", () => {
        render(<PurchaseOrderWizardPage slug="po-a" />);
        expect(editorProps.initial?.slug).toBe("po-a");
        expect(editorProps.initial?.version).toBe(1);
        expect(screen.getByLabelText("step").textContent).toBe("supplier");
        expect(screen.getByText("Manual")).toBeDefined();
    });

    test("a draft that came from a WO says so", () => {
        detailState = { data: draft({ source: "FORECAST_WORK_ORDER" }), isLoading: false, isError: false };
        render(<PurchaseOrderWizardPage slug="po-a" />);
        expect(screen.getByText("Dari WO")).toBeDefined();
    });

    test("loading and failure show their own state; failure offers retry", () => {
        detailState = { isLoading: true, isError: false };
        render(<PurchaseOrderWizardPage slug="po-a" />);
        expect(screen.getByText("Memuat draf PO...")).toBeDefined();
        cleanup();
        detailState = { isLoading: false, isError: true };
        render(<PurchaseOrderWizardPage slug="po-a" />);
        fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }));
        expect(refetchMock).toHaveBeenCalledTimes(1);
    });

    test("a PO that is no longer a draft cannot be edited here", () => {
        detailState = { data: draft({ status: "ORDERED" }), isLoading: false, isError: false };
        render(<PurchaseOrderWizardPage slug="po-a" />);
        expect(screen.getByText("Hanya draf yang dapat diubah.")).toBeDefined();
        expect(screen.queryByLabelText("step")).toBeNull();
    });
});

describe("manual entry", () => {
    test("starts with no draft, in the chosen category", () => {
        render(<PurchaseOrderWizardPage category="LOCAL" />);
        expect(editorProps.initial).toBeUndefined();
        expect(editorProps.category).toBe("LOCAL");
        expect(screen.getByText("Manual")).toBeDefined();
        expect(screen.getByText("Kategori: Lokal")).toBeDefined();
    });

    test("names the category of a saved draft too", () => {
        detailState = { data: draft({ category: "IMPORT" }), isLoading: false, isError: false };
        render(<PurchaseOrderWizardPage slug="po-a" />);
        expect(screen.getByText("Kategori: Impor")).toBeDefined();
    });
});

describe("opening step", () => {
    test("a step in the URL wins", () => {
        render(<PurchaseOrderWizardPage slug="po-a" step="material" />);
        expect(screen.getByLabelText("step").textContent).toBe("material");
    });

    test("an old link with step=charges opens the first step, since the wizard has no charges step (BR1)", () => {
        render(<PurchaseOrderWizardPage slug="po-a" step="charges" />);
        expect(screen.getByLabelText("step").textContent).toBe("supplier");
    });

    test("without a step, opens the step that owns the first completeness gap (AC27)", () => {
        detailState = { data: draft({ completeness_missing: ["expected_delivery_date"] }), isLoading: false, isError: false };
        render(<PurchaseOrderWizardPage slug="po-a" />);
        expect(screen.getByLabelText("step").textContent).toBe("supplier");
        cleanup();
        detailState = { data: draft({ completeness_missing: ["payment_terms"] }), isLoading: false, isError: false };
        render(<PurchaseOrderWizardPage slug="po-a" />);
        // A gap in charges or terms has no wizard step (the financials sheet answers it), so the summary opens.
        expect(screen.getByLabelText("step").textContent).toBe("summary");
    });
});

describe("saving and leaving", () => {
    test("after a save, lifts the guard and opens the saved PO detail", () => {
        render(<PurchaseOrderWizardPage slug="po-a" />);
        fireEvent.click(screen.getByRole("button", { name: "save" }));
        expect(guard.allowLeave).toHaveBeenCalledTimes(1);
        expect(navigateMock).toHaveBeenCalledWith({ to: "/purchase/po/$slug", params: { slug: "po-9" } });
    });

    test("Kembali on the first step leaves at once when nothing changed", () => {
        render(<PurchaseOrderWizardPage slug="po-a" />);
        fireEvent.click(screen.getByRole("button", { name: "leave" }));
        expect(screen.queryByRole("dialog")).toBeNull();
        expect(navigateMock).toHaveBeenCalledWith({ to: "/purchase/po/$slug", params: { slug: "po-a" } });
    });

    test("manual entry leaves to the Draf tab of its category (bugfix 2026-12-02)", () => {
        render(<PurchaseOrderWizardPage category="LOCAL" />);
        fireEvent.click(screen.getByRole("button", { name: "leave" }));
        expect(navigateMock).toHaveBeenCalledWith({ to: "/purchase/po", search: { category: "LOCAL", status: "DRAFT" } });
    });

    test("with unsaved edits, Kembali asks before leaving, and Batal keeps the buyer here", () => {
        render(<PurchaseOrderWizardPage slug="po-a" />);
        fireEvent.click(screen.getByRole("button", { name: "make dirty" }));
        fireEvent.click(screen.getByRole("button", { name: "leave" }));
        expect(screen.getByText("Tinggalkan formulir?")).toBeDefined();
        expect(navigateMock).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole("button", { name: "Batal" }));
        expect(navigateMock).not.toHaveBeenCalled();
        expect(screen.queryByText("Tinggalkan formulir?")).toBeNull();
    });

    test("confirming the warning lifts the guard and leaves", () => {
        render(<PurchaseOrderWizardPage slug="po-a" />);
        fireEvent.click(screen.getByRole("button", { name: "make dirty" }));
        fireEvent.click(screen.getByRole("button", { name: "leave" }));
        fireEvent.click(screen.getByRole("button", { name: "Tinggalkan" }));
        expect(guard.allowLeave).toHaveBeenCalled();
        expect(navigateMock).toHaveBeenCalledWith({ to: "/purchase/po/$slug", params: { slug: "po-a" } });
    });

    test("a blocked route change shows the same warning; Tinggalkan proceeds and Batal stays", () => {
        guard.blocked = true;
        render(<PurchaseOrderWizardPage slug="po-a" />);
        expect(screen.getByText("Tinggalkan formulir?")).toBeDefined();
        fireEvent.click(screen.getByRole("button", { name: "Batal" }));
        expect(guard.stay).toHaveBeenCalledTimes(1);
        expect(guard.proceed).not.toHaveBeenCalled();
        cleanup();
        guard.stay.mockReset();
        render(<PurchaseOrderWizardPage slug="po-a" />);
        fireEvent.click(screen.getByRole("button", { name: "Tinggalkan" }));
        expect(guard.proceed).toHaveBeenCalledTimes(1);
        expect(guard.stay).not.toHaveBeenCalled();
    });
});

describe("capability guard gets the category of the resource (B)", () => {
    test("a saved draft is guarded with its own stored category, for the draft capability", () => {
        detailState = { data: draft({ category: "IMPORT" }), isLoading: false, isError: false };
        render(<PurchaseOrderWizardPage slug="po-a" />);
        expect(guardCalls).toContainEqual({ category: "IMPORT", capability: "draft" });
        expect(guardCalls.every((call) => call.category === "IMPORT")).toBe(true);
    });

    test("manual entry is guarded with its chosen category before the editor mounts", () => {
        render(<PurchaseOrderWizardPage category="FRAGRANCE" />);
        expect(guardCalls).toContainEqual({ category: "FRAGRANCE", capability: "draft" });
        expect(editorProps.category).toBe("FRAGRANCE");
    });
});

describe("old values never cross a resource change (C)", () => {
    test("another draft starts clean: typed values, step and dirty state do not carry over", () => {
        const view = render(<PurchaseOrderWizardPage slug="po-a" step="charges" />);
        fireEvent.click(screen.getByRole("button", { name: "type" }));
        fireEvent.click(screen.getByRole("button", { name: "make dirty" }));
        expect(screen.getByLabelText("typed").textContent).toBe("x");
        detailState = { data: draft({ slug: "po-b" }), isLoading: false, isError: false };
        view.rerender(<PurchaseOrderWizardPage slug="po-b" />);
        expect(screen.getByLabelText("typed").textContent).toBe("");
        expect(screen.getByLabelText("step").textContent).toBe("supplier");
        expect(editorProps.initial?.slug).toBe("po-b");
        fireEvent.click(screen.getByRole("button", { name: "leave" }));
        expect(screen.queryByText("Tinggalkan formulir?")).toBeNull();
    });

    test("another manual category starts clean", () => {
        const view = render(<PurchaseOrderWizardPage category="LOCAL" />);
        fireEvent.click(screen.getByRole("button", { name: "type" }));
        view.rerender(<PurchaseOrderWizardPage category="IMPORT" />);
        expect(screen.getByLabelText("typed").textContent).toBe("");
        expect(editorProps.category).toBe("IMPORT");
    });

    test("an explicit step change in the URL moves the step and keeps what was typed", () => {
        const view = render(<PurchaseOrderWizardPage slug="po-a" step="supplier" />);
        fireEvent.click(screen.getByRole("button", { name: "type" }));
        view.rerender(<PurchaseOrderWizardPage slug="po-a" step="material" />);
        expect(screen.getByLabelText("step").textContent).toBe("material");
        expect(screen.getByLabelText("typed").textContent).toBe("x");
    });

    test("the dirty warning still guards a leave on the same resource", () => {
        render(<PurchaseOrderWizardPage slug="po-a" />);
        fireEvent.click(screen.getByRole("button", { name: "make dirty" }));
        fireEvent.click(screen.getByRole("button", { name: "leave" }));
        expect(screen.getByText("Tinggalkan formulir?")).toBeDefined();
    });
});

describe("a failed background refresh of the same draft keeps the editor and its inputs (data preservation)", () => {
    test("with cached data the editor stays mounted, typed values survive, and a note offers a retry", () => {
        const view = render(<PurchaseOrderWizardPage slug="po-a" />);
        fireEvent.click(screen.getByRole("button", { name: "type" }));
        fireEvent.click(screen.getByRole("button", { name: "make dirty" }));
        detailState = { data: draft(), isLoading: false, isError: true };
        view.rerender(<PurchaseOrderWizardPage slug="po-a" />);
        expect(screen.getByLabelText("typed").textContent).toBe("x");
        expect(screen.getByText(/Data terbaru gagal dimuat/)).toBeDefined();
        fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }));
        expect(refetchMock).toHaveBeenCalledTimes(1);
        // The refresh recovers: the note goes, the inputs are still there.
        detailState = { data: draft(), isLoading: false, isError: false };
        view.rerender(<PurchaseOrderWizardPage slug="po-a" />);
        expect(screen.queryByText(/Data terbaru gagal dimuat/)).toBeNull();
        expect(screen.getByLabelText("typed").textContent).toBe("x");
    });

    test("with no usable data the full-page error stays", () => {
        detailState = { isLoading: false, isError: true };
        render(<PurchaseOrderWizardPage slug="po-a" />);
        expect(screen.getByText("Gagal memuat PO.")).toBeDefined();
        expect(screen.queryByLabelText("step")).toBeNull();
    });

    test("the status and category guards still apply to the cached data", () => {
        detailState = { data: draft({ status: "ORDERED" }), isLoading: false, isError: true };
        const { unmount } = render(<PurchaseOrderWizardPage slug="po-a" />);
        expect(screen.getByText("Hanya draf yang dapat diubah.")).toBeDefined();
        expect(screen.queryByLabelText("step")).toBeNull();
        unmount();
        guardCalls.length = 0;
        detailState = { data: draft({ category: "IMPORT" }), isLoading: false, isError: true };
        render(<PurchaseOrderWizardPage slug="po-a" />);
        expect(guardCalls).toContainEqual({ category: "IMPORT", capability: "draft" });
    });
});

describe("wizard page layout (DS-L01, DS-F06)", () => {
    test("the page root is full width with one h1, and no max-width class", () => {
        const { container } = render(<PurchaseOrderWizardPage slug="po-a" />);
        const root = container.firstElementChild as HTMLElement;
        expect(root.className).toContain("w-full");
        expect(root.className).not.toMatch(/max-w-/);
        expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    });
});
