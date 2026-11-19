// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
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
vi.mock("@/features/purchase/po/po-capability-guard", () => ({ PurchaseOrderCapabilityGuard: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock("@/features/purchase/po/components/form/po-editor", () => ({
    PurchaseOrderEditor: (props: typeof editorProps) => {
        editorProps = props;
        return (
            <div>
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
        render(<PurchaseOrderWizardPage slug="po-a" step="charges" />);
        expect(screen.getByLabelText("step").textContent).toBe("charges");
    });

    test("without a step, opens the step that owns the first completeness gap (AC27)", () => {
        detailState = { data: draft({ completeness_missing: ["destination_warehouse"] }), isLoading: false, isError: false };
        render(<PurchaseOrderWizardPage slug="po-a" />);
        expect(screen.getByLabelText("step").textContent).toBe("supplier");
        cleanup();
        detailState = { data: draft({ completeness_missing: ["payment_terms"] }), isLoading: false, isError: false };
        render(<PurchaseOrderWizardPage slug="po-a" />);
        expect(screen.getByLabelText("step").textContent).toBe("charges");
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

    test("manual entry leaves to the PO list of its category", () => {
        render(<PurchaseOrderWizardPage category="LOCAL" />);
        fireEvent.click(screen.getByRole("button", { name: "leave" }));
        expect(navigateMock).toHaveBeenCalledWith({ to: "/purchase/po", search: { category: "LOCAL" } });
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
