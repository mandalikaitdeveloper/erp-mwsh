// @vitest-environment jsdom
import { describe, test, expect, vi, beforeEach, beforeAll, afterEach } from "vitest";
import { act, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { useRef, useState, type ComponentProps, type ReactElement, type ReactNode } from "react";
import {
    ResponsePurchaseTrackingDetailSchema,
    ResponsePurchaseTrackingShipmentSchema,
} from "@erp/shared/purchase/tracking/tracking.schema";
import { ApiClientError, ApiOutcomeUnknownError, apiErrorCode } from "@/lib/api";
import { notificationAtom } from "@/shared/store";
import { classifyMutationOutcome } from "@/lib/mutation-outcome";
import type { TrackingShipmentAttemptSlot, TrackingShipmentCommandAttempt } from "@/features/purchase/tracking/use.tracking";
import { useCommandAttemptSlot } from "@/hooks/use-command-attempt-slot";
import { UNAVAILABLE } from "@/features/purchase/tracking/tracking-format";
import { todayInJakarta } from "@/features/purchase/po/payment-form.schema";
import { detail, lineItem, production, shipment, trackingItem as baseTrackingItem } from "./fixtures";

// BR37: a shipment carries finished items only, so the items of these tests have a finished production unless a test says otherwise.
const trackingItem = (overrides: Record<string, unknown> = {}) =>
    baseTrackingItem({ production: production({ actual_finish_date: "2026-11-10T00:00:00.000Z" }), ...overrides });
import { quietWindow } from "./quiet-window";
import { PERMISSIONS } from "@/shared/permissions";
import { READER_PERMISSIONS, WRITER_PERMISSIONS, render as renderWithStore, signInWith } from "./render-with-store";

const QC_WRITER_PERMISSIONS = [...WRITER_PERMISSIONS, PERMISSIONS.qc.incomingCreate, PERMISSIONS.purchase.importReceive];

type Query = { data?: unknown; isPending: boolean; isError: boolean; error?: unknown; refetch: ReturnType<typeof vi.fn> };
type MutateOptions = { onSuccess?: () => void; onError?: (error: unknown) => void; onSettled?: () => void };
type OutcomeStatus = "idle" | "saving" | "success" | "failure" | "uncertain" | "refresh-failed";
const createMutate = vi.fn<(variables: unknown, options: MutateOptions) => void>();
const updateMutate = vi.fn<(variables: unknown, options: MutateOptions) => void>();
const detailRefetch = vi.fn();
const shipmentRefetch = vi.fn();
let detailState: Query;
let shipmentState: Query;
let pending = false;
let writeGrant = true;
// The account also holds the QC create key and the category receive key: it may send documents to QC (BR4).
let qcGrant = false;
let saveResponse: unknown = { slug: "ship-a" };
let createStatus: OutcomeStatus = "idle";
let updateStatus: OutcomeStatus = "idle";
let createError: unknown = null;
let updateError: unknown = null;
let createReloadError: unknown = null;
let updateReloadError: unknown = null;
let updateCanResendOverride: boolean | undefined;
let preAttemptFailure: unknown = null;
// A send the outcome layer refused (a blocked submit, or a resend after an identity change): nothing went out.
let refusedSend: { sent: false; reason: "blocked" | "identity-changed" } | null = null;
// Called when the mocked outcome layer really answers with the refused result.
const refusedBranch = vi.fn();
let lastStore: ReturnType<typeof signInWith>;
let createLastVariables: unknown;
let updateLastVariables: unknown;
let checkDataResult = true;
// A listed post-replay rejection the mocked outcome hook holds until the sheet acknowledges it (like the page slot does).
type Rejection = { key: string; error: ApiClientError; attempt: HeldAttempt };
let heldRejection: Rejection | null = null;
// A first send rejected for sure: the mocked hook holds it until the sheet acknowledges it, like the slot does.
let heldFailure: Rejection | null = null;

beforeAll(() => {
    Element.prototype.scrollIntoView = vi.fn();
    vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
});
const onOpenChangeMock = vi.fn();

const submitLikeOutcome = (
    mutate: typeof createMutate,
    variables: unknown,
    command: "create" | "update",
    rerender: () => void,
    replay = false,
) => new Promise<unknown>((resolve, reject) => {
    const setStatus = (status: OutcomeStatus, error: unknown = null) => {
        if (command === "create") { createStatus = status; createError = error; }
        else { updateStatus = status; updateError = error; }
        rerender();
    };
    setStatus("saving");
    let finished = false;
    const finish = (status: OutcomeStatus, error: unknown = null) => {
        if (finished) return;
        finished = true;
        setStatus(status, error);
        if (status === "failure" || status === "uncertain") reject(error);
        else resolve({ sent: true as const, response: saveResponse });
    };
    const options: MutateOptions = {
        onSuccess: () => finish("success"),
        onError: (error) => {
            const codes = command === "create" ? ["PO_NOT_EDITABLE"] : ["STALE_VERSION", "PO_NOT_EDITABLE", "REASON_REQUIRED"];
            const unlock = replay && error instanceof ApiClientError && codes.includes(apiErrorCode(error) ?? "");
            if (unlock) heldRejection = { key: "K", error, attempt: makePendingShipmentAttempt() };
            const outcome = replay ? "uncertain" : classifyMutationOutcome(error);
            if (outcome === "failure" && error instanceof ApiClientError) {
                heldFailure = { key: "K", error, attempt: { ...makePendingShipmentAttempt(), payload: { kind: command, variables } as HeldAttempt["payload"] } };
            }
            finish(outcome, error);
        },
        onSettled: () => { if (!finished) finish("success"); },
    };
    mutate(variables, options);
    if (!mutate.getMockImplementation() && !finished) options.onSuccess?.();
});

function useShipmentOutcomeMock(options: { slot?: TrackingShipmentAttemptSlot } = {}) {
    const [, setRender] = useState(0);
    const rerender = () => setRender((value) => value + 1);
    const canResend = (status: OutcomeStatus) => status === "uncertain" || (status === "saving" && options.slot?.attempt != null);
    const submitCreate = (variables: unknown) => {
        if (refusedSend !== null) { refusedBranch(); return Promise.resolve(refusedSend); }
        if (preAttemptFailure !== null) {
            const error = preAttemptFailure;
            createStatus = "failure";
            createError = error;
            rerender();
            return Promise.reject(error);
        }
        createLastVariables = variables;
        return submitLikeOutcome(createMutate, variables, "create", rerender);
    };
    const submitUpdate = (variables: unknown) => {
        if (refusedSend !== null) { refusedBranch(); return Promise.resolve(refusedSend); }
        if (preAttemptFailure !== null) {
            const error = preAttemptFailure;
            updateStatus = "failure";
            updateError = error;
            rerender();
            return Promise.reject(error);
        }
        updateLastVariables = variables;
        return submitLikeOutcome(updateMutate, variables, "update", rerender);
    };
    return {
        create: {
            status: createStatus,
            attempt: options.slot?.attempt ?? null,
            resending: false,
            postReplayRejection: heldRejection,
            firstSendFailure: heldFailure,
            acknowledge: () => { heldRejection = null; heldFailure = null; updateStatus = "failure"; createStatus = "failure"; rerender(); return true; },
            isSaving: pending || createStatus === "saving",
            canResend: canResend(createStatus),
            error: createError,
            reloadError: createReloadError,
            submit: submitCreate,
            resend: () => (refusedSend !== null ? (refusedBranch(), Promise.resolve(refusedSend)) : submitLikeOutcome(createMutate, createLastVariables, "create", rerender, true)),
            checkData: async () => { createReloadError = checkDataResult ? null : new Error("Data terbaru gagal dimuat. Coba lagi."); rerender(); return checkDataResult; },
            discard: () => { createStatus = "idle"; createError = null; rerender(); return true; },
        },
        update: {
            status: updateStatus,
            attempt: options.slot?.attempt ?? null,
            resending: false,
            postReplayRejection: heldRejection,
            firstSendFailure: heldFailure,
            acknowledge: () => { heldRejection = null; heldFailure = null; updateStatus = "failure"; createStatus = "failure"; rerender(); return true; },
            isSaving: pending || updateStatus === "saving",
            canResend: updateCanResendOverride ?? canResend(updateStatus),
            error: updateError,
            reloadError: updateReloadError,
            submit: submitUpdate,
            resend: () => (refusedSend !== null ? (refusedBranch(), Promise.resolve(refusedSend)) : submitLikeOutcome(updateMutate, updateLastVariables, "update", rerender, true)),
            checkData: async () => { updateReloadError = checkDataResult ? null : new Error("Data terbaru gagal dimuat. Coba lagi."); rerender(); return checkDataResult; },
            discard: () => { updateStatus = "idle"; updateError = null; rerender(); return true; },
        },
    };
}

vi.mock("@/features/purchase/tracking/use.tracking", () => ({
    TRACKING_SHIPMENT_CREATE_POST_REPLAY_CODES: ["PO_NOT_EDITABLE"],
    TRACKING_SHIPMENT_UPDATE_POST_REPLAY_CODES: ["STALE_VERSION", "PO_NOT_EDITABLE", "REASON_REQUIRED"],
    useTrackingDetail: () => detailState,
    useTrackingShipment: () => shipmentState,
    useFormTrackingShipment: useShipmentOutcomeMock,
    useActionTrackingDocumentDelete: () => ({ ready: false, isPending: false, remove: vi.fn() }),
}));
// S4-2a (AC46): the destination lookup lists the main Warehouses only: at most one RM holder and one FG holder.
const MAIN_RM = [{ value: "gudang-rm-a", label: "Gudang RM A" }];
const MAIN_FG = [{ value: "gudang-fg-a", label: "Gudang FG A" }];
let destinationLookup: { options: Array<{ value: string; label: string }>; finishGoodsOptions: Array<{ value: string; label: string }> } = { options: MAIN_RM, finishGoodsOptions: MAIN_FG };
vi.mock("@/features/qc/incoming/use.incoming", () => ({
    useDestinationWarehouseOptions: () => ({
        ...destinationLookup,
        isLoading: false,
        emptyMessage: null,
        isError: false,
        retry: vi.fn(),
    }),
}));
vi.mock("@tanstack/react-router", () => ({
    Link: ({ children, to, params }: { children: ReactNode; to?: string; params?: Record<string, string> }) => <a href="#" data-to={to} data-params={JSON.stringify(params)}>{children}</a>,
}));
vi.mock("@/components/ui/form/date-picker", () => import("./date-picker.stub"));

// The permission store is the real one. `writeGrant` decides whether the account holds tracking write; the API
// capability is writable in both cases, so only the right permission key opens the controls.
const render = (ui: ReactElement) => {
    lastStore = signInWith(writeGrant ? (qcGrant ? QC_WRITER_PERMISSIONS : WRITER_PERMISSIONS) : READER_PERMISSIONS);
    return renderWithStore(ui, { store: lastStore });
};

import { TrackingShipmentSheet } from "@/features/purchase/tracking/components/tracking-shipment-sheet";

const parseDetail = (overrides: Record<string, unknown> = {}) => ResponsePurchaseTrackingDetailSchema.parse(detail({ items: [trackingItem()], ...overrides }));
// BR36: a saved shipment holds a document and a destination, so an edit of these tests needs neither again.
const parseShipment = (overrides: Record<string, unknown> = {}) =>
    ResponsePurchaseTrackingShipmentSchema.parse(shipment({ documents: [STORED], destination: { slug: "gudang-rm-a", name: "Gudang RM A" }, ...overrides }));
const query = (data: unknown, refetch: ReturnType<typeof vi.fn>): Query => ({ data, isPending: false, isError: false, refetch });
const idle = (): Query => ({ isPending: false, isError: false, refetch: shipmentRefetch });
const STALE = new ApiClientError(409, "Stale", { success: false, code: "STALE_VERSION" });
const STALE_TEXT = "Data sudah berubah. Muat ulang sebelum menyimpan lagi.";
const itemB = (overrides: Record<string, unknown> = {}) => trackingItem({ slug: "item-b", ...lineItem("rm-b", "RM-B", "Bahan B"), ...overrides });

const fill = (label: string | RegExp, value: string) => {
    if (label === "Metode" || (label instanceof RegExp && label.test("Metode"))) {
        const choice = ({ SEA: "Laut (SEA)", AIR: "Udara (AIR)", ROAD: "Darat (Truk ekspedisi)", COURIER: "Kurir", PICKUP: "Diambil sendiri", OTHER: "Lainnya" } as Record<string, string>)[value] ?? value;
        fireEvent.click(screen.getByRole("combobox", { name: /Metode/ }));
        fireEvent.click(screen.getByRole("option", { name: choice }));
        return;
    }
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
};
// BR12: changed transit days move an existing ETA and need a note, so every change of these tests carries one.
// The fixture ships on 2026-11-12 with 13 days (ETA 2026-11-25); 19 days give 2026-12-01.
const NOTE = "Jadwal supplier berubah";
const DAYS = "Lama Pengiriman (hari)";
const changeEta = (value = "19") => {
    fill(DAYS, value);
    fill(/Catatan/, NOTE);
};
const input = (label: string | RegExp) => screen.getByLabelText(label) as HTMLInputElement;
const submit = () => fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
/**
 * BR36: every save holds a document and a destination. A test that is about something else starts from a form that has both:
 * this adds a file and picks the destination when the form lacks them. The tests of the rule itself press `submit`.
 */
const readyForQc = () => {
    if (document.querySelector('input[type="file"]') !== null) {
        const stored = (shipmentState as { data?: { documents?: unknown[] } }).data?.documents?.length ?? 0;
        if (stored === 0 && screen.queryByText("sj-auto.pdf") === null) {
            fireEvent.change(document.querySelector('input[type="file"]') as HTMLInputElement, { target: { files: [new File(["x"], "sj-auto.pdf", { type: "application/pdf" })] } });
        }
        // S4-2a: the destination is the main RM Warehouse, filled in by the sheet. Nothing to pick.
    }
};
const save = () => {
    readyForQc();
    submit();
};
const form = () => screen.getByRole("dialog").querySelector("form") as HTMLFormElement | null;

function setDetail(overrides: Record<string, unknown> = {}) {
    detailState = query(parseDetail(overrides), detailRefetch);
}
function setShipment(overrides: Record<string, unknown> = {}) {
    shipmentState = query(parseShipment(overrides), shipmentRefetch);
}

type HeldAttempt = Pick<TrackingShipmentCommandAttempt, "key" | "payload" | "identity" | "target" | "postReplayCodes">;

function makePendingShipmentAttempt(): HeldAttempt {
    return {
        payload: { kind: "update", variables: { poSlug: "po-a", shipmentSlug: "ship-a", body: { expected_revision: 1, transit_days: 19 } } },
        key: "7b0c3f5e-2a1d-4c8b-9e6f-1a2b3c4d5e6f",
        identity: "test-identity",
        target: { shipmentSlug: "ship-a" },
        postReplayCodes: ["STALE_VERSION", "PO_NOT_EDITABLE", "REASON_REQUIRED"],
    };
}

/** The sheet on a page slot that holds an uncertain attempt (claimed once per key, as the outcome hook would). */
function SheetWithAttempt({ attempt, ...props }: ComponentProps<typeof TrackingShipmentSheet> & { attempt: HeldAttempt }) {
    const slot = useCommandAttemptSlot<TrackingShipmentCommandAttempt["payload"], string, TrackingShipmentCommandAttempt["target"]>();
    const claimedKey = useRef<string | null>(null);
    if (claimedKey.current !== attempt.key) {
        claimedKey.current = attempt.key;
        slot.claim(attempt);
        slot.markUncertain(attempt.key, new ApiOutcomeUnknownError("network", new TypeError("offline")));
    }
    return <TrackingShipmentSheet {...props} slot={slot} />;
}

function renderUncertainShipment(
    error: unknown,
    canWrite = true,
    attempt: HeldAttempt = makePendingShipmentAttempt(),
    shipmentSlug: string | null = "ship-a",
) {
    setShipment();
    writeGrant = canWrite;
    if (attempt.payload.kind === "create") {
        createStatus = "uncertain";
        createError = error;
    } else {
        updateStatus = "uncertain";
        updateError = error;
    }
    return render(
        <SheetWithAttempt
            open
            onOpenChange={onOpenChangeMock}
            poSlug="po-a"
            shipmentSlug={shipmentSlug ?? undefined}
            attempt={attempt}
        />,
    );
}

beforeEach(() => {
    for (const mock of [createMutate, updateMutate, detailRefetch, shipmentRefetch, onOpenChangeMock]) mock.mockReset();
    pending = false;
    writeGrant = true;
    // BR36: a shipment is saved with documents, so the account holds the QC create keys unless a test removes them.
    qcGrant = true;
    saveResponse = { slug: "ship-a" };
    createStatus = "idle";
    updateStatus = "idle";
    createError = null;
    updateError = null;
    createReloadError = null;
    updateReloadError = null;
    updateCanResendOverride = undefined;
    preAttemptFailure = null;
    refusedSend = null;
    heldRejection = null;
    heldFailure = null;
    refusedBranch.mockReset();
    createLastVariables = undefined;
    updateLastVariables = undefined;
    checkDataResult = true;
    destinationLookup = { options: MAIN_RM, finishGoodsOptions: MAIN_FG };
    setDetail();
    shipmentState = idle();
});

describe("new shipment", () => {
    test("lists the PO items with server-provided Sisa dapat dikirim (BR31)", () => {
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" />);
        expect(screen.getByRole("heading", { name: /Tambah Pengiriman · PO-202611-0001/ })).toBeTruthy();
        expect(screen.getByText("Bahan A")).toBeTruthy();
        expect(screen.getByText("Sisa dapat dikirim")).toBeTruthy();
        expect(screen.getByText("60 KG")).toBeTruthy();
        // The note is always there; it is required only for a changed date or a correction (BR12).
        expect(screen.getByRole("textbox", { name: /Catatan/ })).toBeTruthy();
        expect(screen.getByText("Catatan").parentElement?.textContent).not.toContain("*");
    });

    test("AC12: an item row shows SKU, name, the item type chip, and the line unit", () => {
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" />);
        const row = screen.getByText("Bahan A").closest("tr") as HTMLElement;
        expect(within(row).getByText("RM-A")).toBeTruthy();
        expect(within(row).getByText("RM")).toBeTruthy();
        // The line unit shows with the shippable quantity.
        expect(within(row).getByText("60 KG")).toBeTruthy();
    });

    test("AC12: an FG item row shows the FG chip", () => {
        setDetail({ items: [trackingItem({ ...lineItem("fg-a", "FG-A", "Produk A", { type: "FG" }) })] });
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" />);
        const row = screen.getByText("Produk A").closest("tr") as HTMLElement;
        expect(within(row).getByText("FG-A")).toBeTruthy();
        expect(within(row).getByText("FG")).toBeTruthy();
    });

    test("AC8: Sisa dapat dikirim is 40 KG when 60 of 100 KG already sit in another shipment", () => {
        setDetail({ items: [trackingItem({ net_ordered_qty: 100, shippable_qty: 40 })] });
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" />);
        const row = screen.getByText("Bahan A").closest("tr") as HTMLElement;
        expect(within(row).getByText("40 KG")).toBeTruthy();
        expect(within(row).queryByText("100 KG")).toBeNull();
    });

    test("saves method, reference and quantity and leaves an unknown ETA out (AC2, AC22, AC33, AC42)", async () => {
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" />);
        fill(/Metode/, "AIR");
        fill("No. Referensi / BL","BL-9");
        fill("Kuantitas Bahan A", "20,5");
        save();
        await waitFor(() => expect(createMutate).toHaveBeenCalledTimes(1));
        const variables = createMutate.mock.calls[0]?.[0] as { poSlug: string; body: unknown };
        expect(variables.poSlug).toBe("po-a");
        // BR36: the save holds the destination (and the document, in its own part).
        // BR39: the ship date goes with every create (today by default).
        expect(variables.body).toEqual({ transport_method: "Udara (AIR)", reference: "BL-9", shipped_on: todayInJakarta(), destination_warehouse_slug: "gudang-rm-a", items: [{ po_item_slug: "item-a", quantity: 20.5 }] });
    });

    test("needs a method and at least one quantity", async () => {
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" />);
        fill("Metode", "OTHER");
        save();
        expect(await screen.findByText("Isi metode pengiriman")).toBeTruthy();
        expect(screen.getByText("Isi kuantitas minimal satu item PO")).toBeTruthy();
        expect(createMutate).not.toHaveBeenCalled();
    });

    test("rejects an ambiguous quantity such as 1.000 or 0x10 instead of saving another number", async () => {
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" />);
        fill(/Metode/, "AIR");
        fill("Kuantitas Bahan A", "1.000");
        save();
        expect(await screen.findByText(/Format kuantitas tidak valid/)).toBeTruthy();
        expect(createMutate).not.toHaveBeenCalled();
    });

    test("has no Tanggal Tiba field: the arrival date comes only from Tandai Tiba (Q3)", () => {
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" />);
        expect(screen.queryByLabelText(/Tanggal Tiba/)).toBeNull();
        // BR39: the ship date is a date field (a DatePickerForm), not text.
        expect(screen.getByLabelText("Tanggal Kirim")).toBeTruthy();
        expect(screen.queryByTestId("shipment-ship-date")).toBeNull();
    });

    test("sends several items of one PO in one shipment (AC11)", async () => {
        setDetail({ items: [trackingItem(), itemB()] });
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" />);
        fill(/Metode/, "AIR");
        fill("Kuantitas Bahan A", "5");
        fill("Kuantitas Bahan B", "7");
        save();
        await waitFor(() => expect(createMutate).toHaveBeenCalledTimes(1));
        expect(createMutate.mock.calls[0]?.[0]).toMatchObject({ body: { items: [{ po_item_slug: "item-a", quantity: 5 }, { po_item_slug: "item-b", quantity: 7 }] } });
    });

    test("replaces this page with the PO detail, carrying the list search, after saving", async () => {
        createMutate.mockImplementation((_variables, options) => options.onSuccess?.());
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" />);
        fill(/Metode/, "AIR");
        fill("Kuantitas Bahan A", "5");
        save();
        await waitFor(() => expect(onOpenChangeMock).toHaveBeenCalledWith(false));
    });

    test("Batal closes the sheet when the draft is unchanged", () => {
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" />);
        fireEvent.click(screen.getByRole("button", { name: "Batal" }));
        expect(onOpenChangeMock).toHaveBeenCalledWith(false);
        expect(createMutate).not.toHaveBeenCalled();
    });
});

describe("a temporary failure of a background read", () => {
    test("keeps the open draft, shows a retry notice, and retries the failed read without resetting the form", () => {
        setShipment();
        const view = render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" />);
        fill("No. Referensi / BL","BL-DRAFT");
        detailState = { ...detailState, isError: true, error: new ApiClientError(503, "x") };
        view.rerender(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" />);
        const notice = screen.getByRole("status");
        expect(notice.textContent).toContain("Data terbaru gagal dimuat");
        fireEvent.click(within(notice).getByRole("button", { name: "Coba lagi" }));
        expect(detailRefetch).toHaveBeenCalledTimes(1);
        expect(input("No. Referensi / BL").value).toBe("BL-DRAFT");
    });

    test("retries only the failed reads, each with the running request reused, and disables the action while one runs", () => {
        setShipment();
        const view = render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" />);
        // Only the shipment read failed; the detail read is healthy and keeps its data.
        shipmentState = { ...shipmentState, isError: true, error: new ApiClientError(503, "x") };
        view.rerender(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" />);
        fireEvent.click(within(screen.getByRole("status")).getByRole("button", { name: "Coba lagi" }));
        expect(shipmentRefetch.mock.calls).toEqual([[{ cancelRefetch: false }]]);
        expect(detailRefetch).not.toHaveBeenCalled();

        shipmentState = { ...shipmentState, isFetching: true } as typeof shipmentState;
        view.rerender(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" />);
        expect((within(screen.getByRole("status")).getByRole("button", { name: "Coba lagi" }) as HTMLButtonElement).disabled).toBe(true);
    });

    test("a pending shipment read does not block the retry of the failed PO read", () => {
        setShipment();
        const view = render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" />);
        detailState = { ...detailState, isError: true, error: new ApiClientError(503, "x") };
        // The shipment read is failed too and already being retried; the PO read is failed and idle.
        shipmentState = { ...shipmentState, isError: true, isFetching: true, error: new ApiClientError(503, "x") } as typeof shipmentState;
        view.rerender(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" />);
        const button = within(screen.getByRole("status")).getByRole("button", { name: "Coba lagi" }) as HTMLButtonElement;
        expect(button.disabled).toBe(false);
        fireEvent.click(button);
        expect(detailRefetch.mock.calls).toEqual([[{ cancelRefetch: false }]]);
        expect(shipmentRefetch).not.toHaveBeenCalled();
    });

    test("shows no notice while the reads are healthy", () => {
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" />);
        expect(screen.queryByText("Data terbaru gagal dimuat. Data yang tampil bisa sudah berubah.")).toBeNull();
    });
});

describe("leaving with a changed draft", () => {
    test("an unchanged draft closes without a discard question", () => {
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" />);
        expect(screen.queryByText("Buang perubahan?")).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: "Batal" }));
        expect(onOpenChangeMock).toHaveBeenCalledWith(false);
    });

    test("Batal asks to discard after a field changes", () => {
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" />);
        fill(/Metode/, "AIR");
        fireEvent.click(screen.getByRole("button", { name: "Batal" }));
        expect(screen.getByText("Buang perubahan?")).toBeTruthy();
        expect(onOpenChangeMock).not.toHaveBeenCalled();
    });

    test("keeps the draft when the user cancels the discard question", () => {
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" />);
        fill("No. Referensi / BL","BL-DRAFT");
        fill("Kuantitas Bahan A", "12");
        fireEvent.click(screen.getByRole("button", { name: "Batal" }));
        expect(screen.getByText("Buang perubahan?")).toBeTruthy();
        fireEvent.click(screen.getAllByRole("button", { name: "Batal" }).at(-1) as HTMLElement);
        expect(onOpenChangeMock).not.toHaveBeenCalled();
        expect(input("No. Referensi / BL").value).toBe("BL-DRAFT");
        expect(input("Kuantitas Bahan A").value).toBe("12");
    });

    test("confirming the discard closes the sheet", async () => {
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" />);
        fill(/Metode/, "AIR");
        fireEvent.click(screen.getByRole("button", { name: "Batal" }));
        fireEvent.click(screen.getByRole("button", { name: "Buang perubahan" }));
        await waitFor(() => expect(onOpenChangeMock).toHaveBeenCalledWith(false));
    });

    test("a successful save leaves without a question", async () => {
        createMutate.mockImplementation((_variables, options) => options.onSuccess?.());
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" />);
        fill(/Metode/, "SEA");
        fill("Kuantitas Bahan A", "5");
        save();
        await waitFor(() => expect(onOpenChangeMock).toHaveBeenCalledWith(false));
        expect(screen.queryByText("Buang perubahan?")).toBeNull();
    });

    test("a read-only form never blocks", () => {
        setDetail({ status: "CANCELLED", capabilities: { mode: "READ_ONLY", can_write: false } });
        setShipment();
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" />);
        expect(screen.queryByText("Buang perubahan?")).toBeNull();
    });
});

describe("item rows are bound by slug", () => {
    test("a refetch that reorders the items keeps each typed quantity on its own item", async () => {
        setDetail({ items: [trackingItem(), itemB()] });
        const view = render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" />);
        fill(/Metode/, "SEA");
        fill("Kuantitas Bahan B", "7");
        setDetail({ items: [itemB(), trackingItem()] });
        view.rerender(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" />);
        expect(input("Kuantitas Bahan B").value).toBe("7");
        expect(input("Kuantitas Bahan A").value).toBe("");
        save();
        await waitFor(() => expect(createMutate).toHaveBeenCalledTimes(1));
        expect(createMutate.mock.calls[0]?.[0]).toMatchObject({ body: { items: [{ po_item_slug: "item-b", quantity: 7 }] } });
    });

    test("opening another shipment starts a new form", () => {
        setShipment();
        const view = render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" />);
        fill("No. Referensi / BL","Ketikan lama");
        setShipment({ slug: "ship-b", reference: "BL-B" });
        view.rerender(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-b" />);
        expect(input("No. Referensi / BL").value).toBe("BL-B");
    });
});

describe("API errors", () => {
    const validation = (details: Array<{ path: Array<string | number>; message: string }>) =>
        new ApiClientError(422, "Validasi gagal", { success: false, details });
    const badRequest = (details: Array<{ path: Array<string | number>; message: string }>) =>
        new ApiClientError(400, "Permintaan tidak valid", { success: false, details });

    test("an item error is shown on the item that was sent, not on the first form row", async () => {
        setDetail({ items: [trackingItem(), itemB()] });
        createMutate.mockImplementation((_variables, options) => options.onError?.(validation([{ path: ["items", 0, "quantity"], message: "Melebihi batas supplier" }])));
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" />);
        fill(/Metode/, "SEA");
        fill("Kuantitas Bahan B", "7");
        save();
        const message = await screen.findByText("Melebihi batas supplier");
        expect(message.closest("tr")?.textContent).toContain("Bahan B");
        expect(screen.getByText("Bahan A").closest("tr")?.textContent).not.toContain("Melebihi batas supplier");
    });

    test("a path without a control is shown as a form message", async () => {
        updateMutate.mockImplementation((_variables, options) => options.onError?.(validation([{ path: ["expected_revision"], message: "Revisi tidak valid" }])));
        setShipment();
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" />);
        changeEta();
        save();
        expect((await screen.findByRole("alert")).textContent).toBe("Revisi tidak valid");
    });

    test("a server field error is shown at its field", async () => {
        createMutate.mockImplementation((_variables, options) => options.onError?.(validation([{ path: ["reference"], message: "Referensi sudah dipakai" }])));
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" />);
        fill(/Metode/, "SEA");
        fill("Kuantitas Bahan A", "5");
        save();
        expect(await screen.findByText("Referensi sudah dipakai")).toBeTruthy();
    });

    test("a transport method server error is shown at Metode", async () => {
        createMutate.mockImplementation((_variables, options) => options.onError?.(badRequest([{ path: ["transport_method"], message: "Metode tidak didukung" }])));
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" />);
        fill("Kuantitas Bahan A", "5");
        save();
        const message = await screen.findByText("Metode tidak didukung");
        expect(message.closest("form")?.textContent).toContain("Metode");
        expect(screen.queryByText("Permintaan tidak valid")).toBeNull();
    });

    test("a client transport method error from the wire schema is shown at Metode", async () => {
        shipmentState = query({ ...parseShipment(), transport_method: "x".repeat(31) }, shipmentRefetch);
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" />);
        fill("Metode", "SEA");
        fill("Kuantitas Bahan A", "5");
        save();
        expect(await screen.findByText("Metode transportasi maksimal 30 karakter")).toBeTruthy();
        expect(updateMutate).not.toHaveBeenCalled();
    });
});

describe("transit days and the computed ETA (BR26, AC30, AC31, AC43, AC32)", () => {
    const etaText = () => screen.getByTestId("shipment-eta").textContent;

    // The ship date of a new shipment is today (Asia/Jakarta): the clock is frozen so the dates are fixed. 2027-02-28T17:30Z is
    // 2027-03-01 in Jakarta (UTC+7): the Jakarta day, not the UTC day, counts.
    const freezeAt = (iso: string) => {
        vi.useFakeTimers({ toFake: ["Date"] });
        vi.setSystemTime(new Date(iso));
    };
    afterEach(() => { vi.useRealTimers(); });

    test("AC59: Tanggal Kirim is a date field that defaults to today (Asia/Jakarta) and 35 days give the ETA 05/04/2027", () => {
        freezeAt("2027-02-28T17:30:00.000Z");
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" />);
        expect(input("Tanggal Kirim").value).toBe("2027-03-01");
        expect(screen.queryByTestId("shipment-ship-date")).toBeNull();
        fill(DAYS, "35");
        expect(etaText()).toBe("05/04/2027");
        expect(screen.queryByLabelText("ETA")).toBeNull();
        expect(screen.queryByRole("button", { name: "Hapus ETA" })).toBeNull();
    });

    test("AC59: a new shipment sends the ship date (today by default) and transit_days, never eta_date", async () => {
        freezeAt("2027-02-28T17:30:00.000Z");
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" />);
        fill(DAYS, "35");
        fill("Kuantitas Bahan A", "20");
        save();
        await waitFor(() => expect(createMutate).toHaveBeenCalledTimes(1));
        const body = (createMutate.mock.calls[0]?.[0] as { body: Record<string, unknown> }).body;
        expect(body).toMatchObject({ transit_days: 35, shipped_on: "2027-03-01" });
        expect(body).not.toHaveProperty("eta_date");
    });

    test("AC59: a picked earlier ship date is sent and moves the ETA (2027-03-05 + 35 days = 09/04/2027)", async () => {
        freezeAt("2027-03-10T03:00:00.000Z");
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" />);
        fill("Tanggal Kirim", "2027-03-05");
        fill(DAYS, "35");
        expect(etaText()).toBe("09/04/2027");
        fill("Kuantitas Bahan A", "20");
        save();
        await waitFor(() => expect(createMutate).toHaveBeenCalledTimes(1));
        expect((createMutate.mock.calls[0]?.[0] as { body: Record<string, unknown> }).body).toMatchObject({ shipped_on: "2027-03-05", transit_days: 35 });
    });

    test("AC60: a 422 at shipped_on shows on the date field and nothing else changes", async () => {
        const message = "Tanggal kirim tidak boleh sebelum tanggal PO.";
        createMutate.mockImplementationOnce((_variables, options) => {
            options.onError?.(new ApiClientError(422, "Data tidak valid", { code: "VALIDATION_ERROR", details: [{ path: ["shipped_on"], message }] }));
        });
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" />);
        fill("Kuantitas Bahan A", "20");
        save();
        expect(await screen.findByText(message)).toBeTruthy();
        expect(input("Tanggal Kirim").value).not.toBe("");
    });

    test("AC61: editing the ship date shows the stored date, needs the note, moves the ETA, and sends the new date with the note", async () => {
        setShipment({ shipped_on: "2027-03-05T00:00:00.000Z", eta_date: "2027-04-09T00:00:00.000Z", transit_days: 35 });
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" />);
        expect(input("Tanggal Kirim").value).toBe("2027-03-05");
        fill("Tanggal Kirim", "2027-03-07");
        expect(etaText()).toBe("11/04/2027");
        save();
        // Without the note: a field error at Catatan, nothing is sent.
        expect(await screen.findByText("Catatan wajib diisi jika ETA diubah")).toBeTruthy();
        expect(updateMutate).not.toHaveBeenCalled();
        fill(/Catatan/, "Supplier kirim lebih lambat");
        save();
        await waitFor(() => expect(updateMutate).toHaveBeenCalledTimes(1));
        expect(updateMutate.mock.calls[0]?.[0]).toEqual({ poSlug: "po-a", shipmentSlug: "ship-a", body: { expected_revision: 1, shipped_on: "2027-03-07", note: "Supplier kirim lebih lambat" } });
    });

    test("AC61: a 422 at note after a ship date change shows on Catatan", async () => {
        const message = "Catatan wajib diisi jika tanggal kirim atau ETA diubah";
        updateMutate.mockImplementationOnce((_variables, options) => {
            options.onError?.(new ApiClientError(422, "Data tidak valid", { code: "VALIDATION_ERROR", details: [{ path: ["note"], message }] }));
        });
        setShipment({ shipped_on: "2027-03-05T00:00:00.000Z", eta_date: "2027-04-09T00:00:00.000Z", transit_days: 35 });
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" />);
        fill("Tanggal Kirim", "2027-03-07");
        fill(/Catatan/, "x");
        save();
        expect(await screen.findByText(message)).toBeTruthy();
    });

    test("S3-B review: a saved shipment without a ship date has no Lama Pengiriman input, shows the old-data text, and sends no transit_days", async () => {
        setShipment({ shipped_on: null, eta_date: null, transit_days: null });
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" />);
        expect(screen.queryByLabelText(DAYS)).toBeNull();
        expect(screen.getByText("Pengiriman lama tanpa tanggal kirim: lama pengiriman tidak dapat diisi.")).toBeTruthy();
        fill("No. Referensi / BL","BL-7");
        save();
        await waitFor(() => expect(updateMutate).toHaveBeenCalledTimes(1));
        const body = (updateMutate.mock.calls[0]?.[0] as { body: Record<string, unknown> }).body;
        expect(body).toMatchObject({ reference: "BL-7" });
        expect(body).not.toHaveProperty("transit_days");
    });

    test("S3-B review: a normal saved shipment keeps the Lama Pengiriman input and not the old-data text", () => {
        setShipment();
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" />);
        expect(screen.getByLabelText(DAYS)).toBeTruthy();
        expect(screen.queryByText(/Pengiriman lama tanpa tanggal kirim/)).toBeNull();
    });

    test("AC53: editing the days later keeps the ship date: the ETA counts from the stored date, and the update sends the days only", async () => {
        freezeAt("2027-06-01T03:00:00.000Z");
        setShipment({ shipped_on: "2027-03-01T00:00:00.000Z", eta_date: "2027-04-05T00:00:00.000Z", transit_days: 35 });
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" />);
        expect(input("Tanggal Kirim").value).toBe("2027-03-01");
        fill(DAYS, "40");
        expect(etaText()).toBe("10/04/2027");
        fill(/Catatan/, NOTE);
        save();
        await waitFor(() => expect(updateMutate).toHaveBeenCalledTimes(1));
        expect(updateMutate.mock.calls[0]?.[0]).toEqual({ poSlug: "po-a", shipmentSlug: "ship-a", body: { expected_revision: 1, transit_days: 40, note: NOTE } });
    });

    test("the ETA shows a dash while the days are empty", () => {
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" />);
        expect(etaText()).toBe("—");
    });

    test("AC31: -1 and 366 days are refused with the field message and nothing is sent", async () => {
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" />);
        fill("Kuantitas Bahan A", "20");
        for (const days of ["-1", "366"]) {
            fill(DAYS, days);
            save();
            expect(await screen.findByText("Isi bilangan bulat 0 sampai 365.")).toBeTruthy();
            expect(input(DAYS).getAttribute("aria-invalid")).toBe("true");
        }
        expect(createMutate).not.toHaveBeenCalled();
    });

    test("AC43: a server 422 at transit_days shows on the field", async () => {
        const message = "Hari transit harus bilangan bulat";
        createMutate.mockImplementationOnce((_variables, options) => {
            options.onError?.(new ApiClientError(422, "Data tidak valid", { code: "VALIDATION_ERROR", details: [{ path: ["transit_days"], message }] }));
        });
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" />);
        fill(DAYS, "35");
        fill("Kuantitas Bahan A", "20");
        save();
        expect(await screen.findByText(message)).toBeTruthy();
        expect(input(DAYS).getAttribute("aria-invalid")).toBe("true");
    });

    test("AC32: a shipment saved before the release shows its stored ETA with (data lama) and saves untouched as no change", async () => {
        setShipment({ transit_days: null, shipped_on: "2027-01-01T00:00:00.000Z", eta_date: "2027-01-11T00:00:00.000Z" });
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" />);
        expect(input(DAYS).value).toBe("");
        expect(etaText()).toBe("11/01/2027 (data lama)");
        save();
        expect(await screen.findByText("Minimal satu data pengiriman harus diubah")).toBeTruthy();
        expect(updateMutate).not.toHaveBeenCalled();
    });

    test("typing days over a legacy shipment replaces the old data label with the computed ETA", () => {
        setShipment({ transit_days: null, shipped_on: "2027-01-01T00:00:00.000Z", eta_date: "2027-01-11T00:00:00.000Z" });
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" />);
        fill(DAYS, "20");
        expect(etaText()).toBe("21/01/2027");
    });

    test("a read-only sheet shows the transit days and the ETA as text", () => {
        setDetail({ status: "CANCELLED", capabilities: { mode: "READ_ONLY", can_write: false } });
        setShipment();
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" />);
        expect(screen.getByText("Lama Pengiriman")).toBeTruthy();
        expect(screen.getByText("13 hari")).toBeTruthy();
    });
});

describe("server shipment quantity validation (AC48)", () => {
    test("maps a 422 item quantity issue to that row and keeps submit server-authoritative", async () => {
        const message = "Kuantitas melebihi sisa yang dapat dikirim (0)";
        createMutate.mockImplementationOnce((_variables, options) => {
            options.onError?.(new ApiClientError(422, "Data tidak valid", { code: "VALIDATION_ERROR", details: [{ path: ["items", 0, "quantity"], message }] }));
        });
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" />);
        fill(/Metode/, "SEA");
        fill("Kuantitas Bahan A", "75");
        expect(screen.queryByText(message)).toBeNull();
        save();
        expect(await screen.findByText(message)).toBeTruthy();
        expect(input("Kuantitas Bahan A").getAttribute("aria-invalid")).toBe("true");
        expect(createMutate).toHaveBeenCalledTimes(1);
    });

    // Q7: table cells are nowrap by default; a long RM name or message widened the table past the 672 px sheet.
    test("lets a long item name and the quantity message wrap inside the sheet", async () => {
        const longName = "Bahan Baku Dengan Nama Yang Sangat Panjang Sekali Untuk Menguji Lebar Tabel Item Pengiriman";
        const message = "Kuantitas melebihi sisa yang dapat dikirim (0)";
        setDetail({ items: [trackingItem({ ...lineItem("rm-a", "RM-A", longName) })] });
        createMutate.mockImplementationOnce((_variables, options) => {
            options.onError?.(new ApiClientError(422, "Data tidak valid", { code: "VALIDATION_ERROR", details: [{ path: ["items", 0, "quantity"], message }] }));
        });
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" />);
        fill(/Metode/, "SEA");
        fill(`Kuantitas ${longName}`, "75");
        save();

        const nameCell = screen.getByText(longName).closest("td");
        const messageCell = (await screen.findByText(message)).closest("td");
        const wraps = (cell: Element | null) => {
            const classes = cell?.className.split(/\s+/) ?? [];
            return classes.includes("whitespace-normal") && !classes.includes("whitespace-nowrap");
        };
        expect(wraps(nameCell)).toBe(true);
        expect(wraps(messageCell)).toBe(true);
        expect(screen.getByText(longName).className).toContain("break-words");
        expect(screen.getByText(message).className).toContain("break-words");
    });
});

describe("existing shipment", () => {
    beforeEach(() => {
        setShipment();
    });

    test("fills the saved values", () => {
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" />);
        expect(screen.getByRole("combobox", { name: /Metode/ }).textContent).toContain("Laut (SEA)");
        expect(screen.queryByRole("textbox", { name: /Metode lainnya/i })).toBeNull();
        expect(input("No. Referensi / BL").value).toBe("BL-001");
        expect(input("Tanggal Kirim").value).toBe("2026-11-12");
        expect(input("Kuantitas Bahan A").value).toBe("40");
    });

    test("adds the saved allocation back to Sisa dapat dikirim while editing", () => {
        setDetail({ items: [trackingItem({ shippable_qty: 0 })] });
        setShipment({ items: [{ po_item_slug: "item-a", ...lineItem("rm-a", "RM-A", "Bahan A"), unit: "KG", quantity: 40 }] });
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" />);
        expect(screen.getByText("40 KG")).toBeTruthy();
    });

    test("does not add an arrived shipment's quantity back to Sisa dapat dikirim", () => {
        setDetail({ items: [trackingItem({ shippable_qty: 0 })] });
        setShipment({ arrived_on: "2026-11-18T00:00:00.000Z" });
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" />);
        expect(screen.getByText("0 KG")).toBeTruthy();
    });

    test("refuses a save without a change", async () => {
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" />);
        save();
        expect(await screen.findByText("Minimal satu data pengiriman harus diubah")).toBeTruthy();
        expect(updateMutate).not.toHaveBeenCalled();
    });

    test("sends only the changed ETA with the base revision (AC19, AC32)", async () => {
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" />);
        changeEta();
        save();
        await waitFor(() => expect(updateMutate).toHaveBeenCalledTimes(1));
        expect(updateMutate.mock.calls[0]?.[0]).toEqual({ poSlug: "po-a", shipmentSlug: "ship-a", body: { expected_revision: 1, transit_days: 19, note: NOTE } });
    });

    test("AC15: a changed ETA without a note is refused with a field error on Catatan and sends nothing", async () => {
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" />);
        fill(DAYS, "45");
        save();
        expect(await screen.findByText("Catatan wajib diisi jika ETA diubah")).toBeTruthy();
        expect(updateMutate).not.toHaveBeenCalled();
    });

    test("AC15: the note is marked required as soon as an existing date changes", () => {
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" />);
        expect(screen.getByText("Catatan").parentElement?.textContent).not.toContain("*");
        fill(DAYS, "45");
        expect(screen.getByText("Catatan").parentElement?.textContent).toContain("*");
    });

    test("AC16: a changed ETA with the note Kapal ditunda supplier is sent with that note", async () => {
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" />);
        fill(DAYS, "45");
        fill(/Catatan/, "Kapal ditunda supplier");
        save();
        await waitFor(() => expect(updateMutate).toHaveBeenCalledTimes(1));
        expect(updateMutate.mock.calls[0]?.[0]).toMatchObject({ body: { transit_days: 45, note: "Kapal ditunda supplier" } });
    });

    test("AC7: a changed quantity is sent as the new quantity and needs no note", async () => {
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" />);
        fill("Kuantitas Bahan A", "50");
        save();
        await waitFor(() => expect(updateMutate).toHaveBeenCalledTimes(1));
        expect(updateMutate.mock.calls[0]?.[0]).toEqual({ poSlug: "po-a", shipmentSlug: "ship-a", body: { expected_revision: 1, items: [{ po_item_slug: "item-a", quantity: 50 }] } });
    });

    test("resends a bodyless 500 with the identical command and keeps the form read-only", async () => {
        updateMutate.mockImplementationOnce((_variables, options) => options.onError?.(new ApiClientError(500, "Gagal")));
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" />);
        changeEta();
        save();
        expect(await screen.findByText("Status penyimpanan belum pasti")).toBeTruthy();
        expect(input(DAYS).matches(":disabled")).toBe(true);
        expect(screen.queryByRole("button", { name: "Simpan" })).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
        await waitFor(() => expect(updateMutate).toHaveBeenCalledTimes(2));
        expect(updateMutate.mock.calls[1]?.[0]).toEqual(updateMutate.mock.calls[0]?.[0]);
    });

    test("Periksa Data keeps the uncertain form locked when its reads fail", async () => {
        checkDataResult = false;
        updateMutate.mockImplementationOnce((_variables, options) => options.onError?.(new ApiClientError(500, "Gagal")));
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" />);
        changeEta();
        save();
        await screen.findByText("Status penyimpanan belum pasti");
        fireEvent.click(screen.getByRole("button", { name: "Periksa Data" }));
        expect(await screen.findByText("Data terbaru gagal dimuat. Coba lagi.")).toBeTruthy();
        expect(input(DAYS).matches(":disabled")).toBe(true);
        expect(screen.getByRole("button", { name: "Kirim Ulang" })).toBeTruthy();
        expect(updateMutate).toHaveBeenCalledTimes(1);
    });

    test("Batal asks before dropping an uncertain attempt", async () => {
        updateMutate.mockImplementationOnce((_variables, options) => options.onError?.(new ApiClientError(500, "Gagal")));
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" />);
        changeEta();
        save();
        await screen.findByText("Status penyimpanan belum pasti");
        act(() => {
            fireEvent.click(screen.getByRole("button", { name: "Batal" }));
            fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
        });
        expect(await screen.findByText("Tutup tanpa memastikan status?")).toBeTruthy();
        expect(updateMutate).toHaveBeenCalledTimes(1);
        expect(onOpenChangeMock).not.toHaveBeenCalled();
        fireEvent.click(screen.getAllByRole("button", { name: "Batal" }).at(-1) as HTMLElement);
        expect(screen.getByText("Status penyimpanan belum pasti")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Batal" }));
        fireEvent.click(screen.getByRole("button", { name: "Tutup" }));
        await waitFor(() => expect(onOpenChangeMock).toHaveBeenCalledWith(false));
    });

    test("a resend that starts first blocks close in the same event turn", async () => {
        updateMutate.mockImplementation(() => {});
        updateMutate
            .mockImplementationOnce((_variables, options) => options.onError?.(new ApiClientError(500, "Gagal")))
            .mockImplementationOnce(() => {});
        const view = render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" />);
        changeEta();
        save();
        await screen.findByText("Status penyimpanan belum pasti");
        const attempt = makePendingShipmentAttempt();
        view.rerender(<SheetWithAttempt open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" attempt={attempt} />);
        expect(screen.getByRole("button", { name: "Kirim Ulang" })).toBeTruthy();

        act(() => {
            fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
            fireEvent.click(screen.getByRole("button", { name: "Close" }));
        });

        expect(updateMutate).toHaveBeenCalledTimes(2);
        expect(onOpenChangeMock).not.toHaveBeenCalled();
        expect(screen.queryByText("Tutup tanpa memastikan status?")).toBeNull();
        expect(screen.getByRole("button", { name: "Menyimpan..." })).toBeTruthy();
    });
});

describe("stale save and explicit reload", () => {
    beforeEach(() => {
        setShipment();
        updateMutate.mockImplementation((_variables, options) => options.onError?.(STALE));
    });

    const staleSave = async () => {
        const view = render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" />);
        changeEta();
        save();
        await screen.findByText(STALE_TEXT);
        // The query hands the refetched records to the page; the test double does it with a rerender.
        return { propagate: () => view.rerender(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" />) };
    };

    test("keeps the input and blocks Simpan until the user reloads", async () => {
        await staleSave();
        expect(input(DAYS).value).toBe("19");
        expect((screen.getByRole("button", { name: "Simpan" }) as HTMLButtonElement).disabled).toBe(true);
    });

    test("a background refetch with a newer revision neither resets the draft nor clears the conflict", async () => {
        const view = render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" />);
        changeEta();
        save();
        await screen.findByText(STALE_TEXT);
        setShipment({ revision: 5, eta_date: "2026-12-30T00:00:00.000Z", transit_days: 48 });
        view.rerender(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" />);
        expect(input(DAYS).value).toBe("19");
        expect(screen.getByText(STALE_TEXT)).toBeTruthy();
        expect((screen.getByRole("button", { name: "Simpan" }) as HTMLButtonElement).disabled).toBe(true);
    });

    test("a successful reload fetches both records and starts from them directly", async () => {
        detailRefetch.mockResolvedValueOnce({ data: parseDetail() });
        // The refetch also updates the live record that the page receives, as the query does.
        shipmentRefetch.mockImplementationOnce(async () => {
            setShipment({ revision: 4, eta_date: "2026-12-15T00:00:00.000Z", transit_days: 33 });
            return { data: parseShipment({ revision: 4, eta_date: "2026-12-15T00:00:00.000Z", transit_days: 33 }) };
        });
        const { propagate } = await staleSave();
        fireEvent.click(screen.getByRole("button", { name: "Muat ulang" }));
        await waitFor(() => expect(shipmentRefetch).toHaveBeenCalledTimes(1));
        propagate();
        await waitFor(() => expect(input(DAYS).value).toBe("33"));
        expect(detailRefetch.mock.calls).toEqual([[{ throwOnError: true }]]);
        expect(shipmentRefetch.mock.calls).toEqual([[{ throwOnError: true }]]);
        expect(screen.queryByText(STALE_TEXT)).toBeNull();

        updateMutate.mockReset();
        fill("No. Referensi / BL","BL-NEW");
        save();
        await waitFor(() => expect(updateMutate).toHaveBeenCalledTimes(1));
        expect(updateMutate.mock.calls[0]?.[0]).toMatchObject({ body: { expected_revision: 4, reference: "BL-NEW" } });
    });

    test("a failed reload keeps the form, the draft and the retry action instead of an error screen", async () => {
        detailRefetch.mockRejectedValueOnce(new ApiClientError(500, "Gagal"));
        shipmentRefetch.mockResolvedValue({ data: parseShipment() });
        const { propagate } = await staleSave();
        fireEvent.click(screen.getByRole("button", { name: "Muat ulang" }));
        expect(await screen.findByText(/Data terbaru gagal dimuat/)).toBeTruthy();
        expect(input(DAYS).value).toBe("19");
        expect(screen.queryByText("Detail PO gagal dimuat")).toBeNull();
        expect((screen.getByRole("button", { name: "Muat ulang" }) as HTMLButtonElement).disabled).toBe(false);

        detailRefetch.mockResolvedValueOnce({ data: parseDetail() });
        shipmentRefetch.mockImplementationOnce(async () => {
            setShipment({ revision: 2 });
            return { data: parseShipment({ revision: 2 }) };
        });
        fireEvent.click(screen.getByRole("button", { name: "Muat ulang" }));
        await waitFor(() => expect(shipmentRefetch).toHaveBeenCalledTimes(2));
        propagate();
        await waitFor(() => expect(screen.queryByText(STALE_TEXT)).toBeNull());
    });

    test("keeps the form when a background refetch fails while cached data exists", async () => {
        const view = render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" />);
        changeEta();
        detailState = { ...query(parseDetail(), detailRefetch), isError: true, error: new ApiClientError(500, "Gagal") };
        shipmentState = { ...query(parseShipment(), shipmentRefetch), isError: true, error: new ApiClientError(500, "Gagal") };
        view.rerender(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" />);
        expect(screen.queryByText("Detail PO gagal dimuat")).toBeNull();
        expect(input(DAYS).value).toBe("19");
        expect(screen.getByRole("button", { name: "Simpan" })).toBeTruthy();
    });

    test("a first submit after a background refetch (same revision, changed data) still sends the revision the form opened with", async () => {
        updateMutate.mockReset();
        const view = render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" />);
        changeEta();
        setDetail({ items: [trackingItem({ remaining_to_ship_qty: 55 })] });
        view.rerender(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" />);
        save();
        await waitFor(() => expect(updateMutate).toHaveBeenCalledTimes(1));
        expect(updateMutate.mock.calls[0]?.[0]).toMatchObject({ body: { expected_revision: 1, transit_days: 19 } });
    });

    test("a newer live revision is a conflict: notice, blocked Simpan and kept draft", async () => {
        updateMutate.mockReset();
        setDetail({ items: [trackingItem({ shipped_qty: 40, net_ordered_qty: 100 })] });
        const view = render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" />);
        fill("Kuantitas Bahan A", "90");
        // Another user changed the allocation: the live totals no longer match the baseline allocation of this draft.
        setShipment({ revision: 2 });
        setDetail({ items: [trackingItem({ shipped_qty: 95, net_ordered_qty: 100 })] });
        view.rerender(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" />);
        expect(screen.getByText(STALE_TEXT)).toBeTruthy();
        expect(screen.getByText(UNAVAILABLE)).toBeTruthy();
        expect((screen.getByRole("button", { name: "Simpan" }) as HTMLButtonElement).disabled).toBe(true);
        expect(input("Kuantitas Bahan A").value).toBe("90");
        fireEvent.submit(form() as HTMLFormElement);
        await quietWindow(30); // negative proof: a stale form must not send a command
        expect(updateMutate).not.toHaveBeenCalled();
    });

    test("fields are locked while Muat ulang runs and editable again when the reload fails", async () => {
        let rejectReload: (error: Error) => void = () => undefined;
        detailRefetch.mockImplementationOnce(() => new Promise((_resolve, reject) => { rejectReload = reject; }));
        shipmentRefetch.mockResolvedValue({ data: parseShipment() });
        await staleSave();
        fireEvent.click(screen.getByRole("button", { name: "Muat ulang" }));
        await waitFor(() => expect(input(DAYS).matches(":disabled")).toBe(true));
        expect((screen.getByRole("combobox", { name: /Metode/ }) as HTMLButtonElement).disabled).toBe(true);
        expect(input("Kuantitas Bahan A").matches(":disabled")).toBe(true);
        rejectReload(new ApiClientError(500, "Gagal"));
        await waitFor(() => expect(input(DAYS).matches(":disabled")).toBe(false));
        expect(input(DAYS).value).toBe("19");
    });
});

describe("pending save", () => {
    test("locks the fields and Batal while the request runs", () => {
        pending = true;
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" />);
        expect((screen.getByRole("combobox", { name: /Metode/ }) as HTMLButtonElement).disabled).toBe(true);
        expect(input("Kuantitas Bahan A").matches(":disabled")).toBe(true);
        expect((screen.getByRole("button", { name: "Batal" }) as HTMLButtonElement).disabled).toBe(true);
        expect((screen.getByRole("button", { name: "Menyimpan..." }) as HTMLButtonElement).disabled).toBe(true);
    });

    test("does not start a command while one is pending, even with valid data", async () => {
        const { rerender } = render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" />);
        // A valid form while the fields are still active; the pending state starts afterwards (a command is running).
        fill(/Metode/, "SEA");
        fill("Kuantitas Bahan A", "5");
        pending = true;
        // A new element: the same element object would let React skip the render and the pending flag would not show.
        rerender(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" />);
        fireEvent.submit(form() as HTMLFormElement);
        await quietWindow(20); // negative proof: a pending command blocks a second submit
        expect(createMutate).not.toHaveBeenCalled();
    });

    test("two submits of valid data in one render send one create, then a confirmed failure releases the guard", async () => {
        let options: MutateOptions = {};
        createMutate.mockImplementation((_variables, received) => { options = received; });
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" />);
        fill(/Metode/, "SEA");
        fill("Kuantitas Bahan A", "5");
        readyForQc();
        const formElement = form() as HTMLFormElement;
        fireEvent.submit(formElement);
        fill("Kuantitas Bahan A", "6");
        fireEvent.submit(formElement);
        await waitFor(() => expect(createMutate).toHaveBeenCalledTimes(1));
        await quietWindow(30); // negative proof: the second submit of one render must not send a second command
        expect(createMutate).toHaveBeenCalledTimes(1);
        expect(createMutate.mock.calls[0]?.[0]).toMatchObject({ body: { items: [{ po_item_slug: "item-a", quantity: 5 }] } });
        options.onError?.(new ApiClientError(422, "Validation failed", { success: false, code: "VALIDATION_ERROR" }));
        await waitFor(() => expect((screen.getByRole("button", { name: "Simpan" }) as HTMLButtonElement).disabled).toBe(false));
        fireEvent.submit(formElement);
        await waitFor(() => expect(createMutate).toHaveBeenCalledTimes(2));
        expect(createMutate.mock.calls[1]?.[0]).toMatchObject({ body: { items: [{ po_item_slug: "item-a", quantity: 6 }] } });
    });

    test("an invalid submit releases the guard", async () => {
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" />);
        fill("Metode", "OTHER");
        save();
        await screen.findByText("Isi metode pengiriman");
        fill(/Metode/, "SEA");
        fill("Kuantitas Bahan A", "5");
        save();
        await waitFor(() => expect(createMutate).toHaveBeenCalledTimes(1));
    });
});

describe("completed PO correction (AC28, AC29)", () => {
    beforeEach(() => {
        setDetail({ status: "RECEIVED", capabilities: { mode: "CORRECTION", can_write: true } });
        setShipment();
    });

    test("requires a note for any change", async () => {
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" />);
        fill("No. Referensi / BL","BL-2");
        save();
        expect(await screen.findByText("Catatan wajib diisi")).toBeTruthy();
        expect(updateMutate).not.toHaveBeenCalled();
    });

    test("saves the correction with the note and never sends the old reason", async () => {
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" />);
        fill("No. Referensi / BL","BL-2");
        fill(/Catatan/, "Salah input referensi");
        save();
        await waitFor(() => expect(updateMutate).toHaveBeenCalledTimes(1));
        const variables = updateMutate.mock.calls[0]?.[0] as { body: Record<string, unknown> };
        expect(variables.body).toMatchObject({ reference: "BL-2", note: "Salah input referensi" });
        expect(variables.body).not.toHaveProperty("reason");
    });

    test("does not offer a new shipment on a completed PO", () => {
        shipmentState = idle();
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" />);
        expect(screen.queryByRole("button", { name: "Simpan" })).toBeNull();
        expect(screen.getAllByText("Pengiriman baru tidak dapat ditambahkan pada PO ini.").length).toBeGreaterThan(0);
    });
});

describe("read-only shipment (AC8, AC34)", () => {
    test("a cancelled PO shows the saved values as text, with no form, no field and no Simpan", () => {
        setDetail({ status: "CANCELLED", capabilities: { mode: "READ_ONLY", can_write: false } });
        setShipment();
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" />);
        expect(screen.queryByRole("button", { name: "Simpan" })).toBeNull();
        expect(screen.queryByLabelText(/Metode/)).toBeNull();
        expect(screen.queryByLabelText("Kuantitas Bahan A")).toBeNull();
        expect(form()).toBeNull();
        expect(screen.getByText("Hanya baca")).toBeTruthy();
        expect(screen.getByText("SEA")).toBeTruthy();
        expect(screen.getByText("BL-001")).toBeTruthy();
        expect(within(screen.getByRole("region", { name: "Item pengiriman" })).getByText("Bahan A")).toBeTruthy();
        expect(within(screen.getByRole("region", { name: "Item pengiriman" })).getByText("40")).toBeTruthy();
    });

    test("a reader of an active PO has no form and no save, although the PO is ORDERED", () => {
        writeGrant = false;
        setShipment();
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" />);
        expect(screen.queryByRole("button", { name: "Simpan" })).toBeNull();
        expect(form()).toBeNull();
        expect(updateMutate).not.toHaveBeenCalled();
        expect(createMutate).not.toHaveBeenCalled();
    });

    test("a reader gets no edit-conflict warning when the shipment revision changes", () => {
        writeGrant = false;
        setShipment();
        const view = render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" />);
        setShipment({ revision: 5 });
        view.rerender(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" />);
        expect(screen.queryByText(STALE_TEXT)).toBeNull();
        expect(screen.queryByRole("button", { name: "Muat ulang" })).toBeNull();
    });

    test("the form turns read-only when the PO becomes cancelled while it is open", () => {
        setShipment();
        const view = render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" />);
        changeEta();
        setDetail({ status: "CANCELLED", capabilities: { mode: "READ_ONLY", can_write: false } });
        view.rerender(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" />);
        expect(screen.queryByRole("button", { name: "Simpan" })).toBeNull();
        expect(screen.queryByLabelText("ETA")).toBeNull();
        expect(form()).toBeNull();
        expect(updateMutate).not.toHaveBeenCalled();
    });

    test("Kembali leaves a read-only shipment for the originating PO detail", () => {
        setDetail({ status: "CANCELLED", capabilities: { mode: "READ_ONLY", can_write: false } });
        setShipment();
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" />);
        fireEvent.click(screen.getByRole("button", { name: "Tutup" }));
        expect(onOpenChangeMock).toHaveBeenCalledWith(false);
    });
});

describe("form controls", () => {
    test("marks the method as required through the wrapper and keeps the optional fields unmarked", () => {
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" />);
        expect(screen.getByText("Metode").parentElement?.textContent).toContain("*");
        expect(screen.getByText("No. Referensi / BL").parentElement?.textContent).not.toContain("*");
    });

    test("Q4: the reference field shows the ui.md hint under the input", () => {
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" />);
        expect(screen.getByText("Isi nomor BL bila ada. Nomor ini bisa dicari di PO Tracking dan PO Delivery.")).toBeTruthy();
        expect(input("No. Referensi / BL").getAttribute("aria-describedby")).toBeTruthy();
    });

    test("the Simpan button uses the success variant", () => {
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" />);
        expect(screen.getByRole("button", { name: "Simpan" }).className).toContain("bg-success");
    });

    test("cleared transit days are sent as null so the saved ETA is removed", async () => {
        setShipment();
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" />);
        fill(DAYS, "");
        fill(/Catatan/, NOTE);
        save();
        await waitFor(() => expect(updateMutate).toHaveBeenCalledTimes(1));
        expect(updateMutate.mock.calls[0]?.[0]).toEqual({ poSlug: "po-a", shipmentSlug: "ship-a", body: { expected_revision: 1, transit_days: null, note: NOTE } });
    });

    test("requires a reason by marking it and blocking the save without relying on native validation", async () => {
        setDetail({ status: "RECEIVED", capabilities: { mode: "CORRECTION", can_write: true } });
        setShipment();
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" />);
        expect(screen.getByText("PO sudah selesai. Perubahan membutuhkan catatan koreksi.")).toBeTruthy();
        expect(screen.getByText("Catatan").parentElement?.textContent).toContain("*");
        fill("No. Referensi / BL","BL-2");
        save();
        expect(await screen.findByText("Catatan wajib diisi")).toBeTruthy();
        expect(updateMutate).not.toHaveBeenCalled();
    });
});

describe("legacy PO without shipment data", () => {
    test("shows fractional Sisa dapat dikirim without rounding it", () => {
        setDetail({ items: [trackingItem({ shippable_qty: 0.25 }), itemB({ shippable_qty: 0.5 })] });
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" />);
        expect(screen.getByText("0,25 KG")).toBeTruthy();
        expect(screen.getByText("0,5 KG")).toBeTruthy();
    });

    test("shows zero Sisa dapat dikirim when no quantity remains", () => {
        // BR37, BR38: an item with nothing left to ship does not open a shipment: it is not listed in the sheet.
        setDetail({ shipment_data_available: false, items: [trackingItem({ shippable_qty: 0, shipped_qty: null, remaining_to_ship_qty: null, excess_shipped_qty: null })] });
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" />);
        expect(screen.queryByText("Bahan A")).toBeNull();
    });
});

describe("shipment of finished items with a document and a destination (BR36, BR37, BR38)", () => {
    const DOCUMENT_MESSAGE = "Unggah minimal 1 file Packing List.";
    // The server holds back the quantity whose batches are not finished (PB-BR3): its shippable_qty is 0 for an unfinished item.
    const unfinishedB = () => itemB({ production: production({ po_item_slug: "item-b", actual_finish_date: null }), shippable_qty: 0 });

    test("AC54: a save without a document shows the field message before any request, and nothing is sent", async () => {
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" />);
        fill("Kuantitas Bahan A", "5");
        submit();
        expect(await screen.findByText(DOCUMENT_MESSAGE)).toBeTruthy();
        expect(createMutate).not.toHaveBeenCalled();
    });

    test("AC54: the 422 at documents shows at the document area", async () => {
        createMutate.mockImplementationOnce((_variables, options) => {
            options.onError?.(new ApiClientError(422, "Data tidak valid", { code: "VALIDATION_ERROR", details: [{ path: ["documents"], message: DOCUMENT_MESSAGE }] }));
        });
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" />);
        fill("Kuantitas Bahan A", "5");
        save();
        expect(await screen.findByText(DOCUMENT_MESSAGE)).toBeTruthy();
        expect(createMutate).toHaveBeenCalledTimes(1);
    });

    test("AC54: without a main RM Warehouse the destination is asked with a field message, and its 422 path shows there", async () => {
        destinationLookup = { options: [], finishGoodsOptions: [] };
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" />);
        fill("Kuantitas Bahan A", "5");
        choose(pdf("sj.pdf"));
        submit();
        expect(await screen.findByText("Gudang tujuan wajib dipilih")).toBeTruthy();
        expect(createMutate).not.toHaveBeenCalled();
    });

    test("AC56, BR37: an item whose production is not finished is not listed in the sheet", () => {
        setDetail({ items: [trackingItem(), unfinishedB()] });
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" />);
        expect(screen.getByText("Bahan A")).toBeTruthy();
        expect(screen.queryByText("Bahan B")).toBeNull();
    });

    test("AC56: an item without a production row counts as unfinished and is not listed", () => {
        setDetail({ items: [trackingItem(), itemB({ production: null, shippable_qty: 0 })] });
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" />);
        expect(screen.queryByText("Bahan B")).toBeNull();
    });

    test("AC56: the 422 'Produksi item ini belum selesai.' shows at the quantity of that item", async () => {
        const message = "Produksi item ini belum selesai.";
        createMutate.mockImplementationOnce((_variables, options) => {
            options.onError?.(new ApiClientError(422, "Data tidak valid", { code: "VALIDATION_ERROR", details: [{ path: ["items", 0, "quantity"], message }] }));
        });
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" />);
        fill("Kuantitas Bahan A", "5");
        save();
        expect(await screen.findByText(message)).toBeTruthy();
        expect(input("Kuantitas Bahan A").getAttribute("aria-invalid")).toBe("true");
    });

    test("AC57: a saved shipment keeps listing an item whose production is not finished, with its stored quantity", () => {
        setDetail({ items: [trackingItem({ production: production({ actual_finish_date: null }) })] });
        setShipment();
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" />);
        expect(input("Kuantitas Bahan A").value).toBe("40");
    });

    test("AC58: a sheet opened by Kirim fills that item at its shippable quantity and leaves the others empty", () => {
        setDetail({ items: [trackingItem({ shippable_qty: 5000 }), itemB({ shippable_qty: 70 })] });
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" prefillItemSlug="item-a" />);
        expect(input("Kuantitas Bahan A").value).toBe("5000");
        expect(input("Kuantitas Bahan B").value).toBe("");
    });

    test("addendum: after Terima Fisik a legacy shipment without a document still saves a reference change", async () => {
        setShipment({ documents: [], destination: null, arrived_on: "2026-11-20T00:00:00.000Z", is_received: true });
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" />);
        fill("No. Referensi / BL","BL-2");
        submit();
        await waitFor(() => expect(updateMutate).toHaveBeenCalledTimes(1));
        expect(screen.queryByText(DOCUMENT_MESSAGE)).toBeNull();
    });

    test("AC55: a saved legacy shipment without a document is asked for one at its next edit", async () => {
        setShipment({ documents: [], destination: { slug: "gudang-rm-a", name: "Gudang RM A" } });
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" />);
        fill("No. Referensi / BL","BL-2");
        submit();
        expect(await screen.findByText(DOCUMENT_MESSAGE)).toBeTruthy();
        expect(updateMutate).not.toHaveBeenCalled();
    });
});

describe("terminal errors hide cached content and write controls (BR6, BR12)", () => {
    test.each([401, 403, 404])("a %s refetch of the PO hides the form, the draft and Simpan although the cache holds data", (status) => {
        setShipment();
        const view = render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" />);
        changeEta();
        detailState = { ...query(parseDetail(), detailRefetch), isError: true, error: new ApiClientError(status, "Ditolak") };
        view.rerender(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" />);
        expect(screen.getByText("PO tidak ditemukan atau Anda tidak memiliki akses")).toBeTruthy();
        expect(screen.queryByRole("button", { name: "Simpan" })).toBeNull();
        expect(document.querySelector("form")).toBeNull();
        expect(screen.queryByRole("button", { name: "Coba lagi" })).toBeNull();
    });

    test("a 404 refetch of the shipment hides the form although the cache holds the shipment", () => {
        setShipment();
        const view = render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" />);
        shipmentState = { ...query(parseShipment(), shipmentRefetch), isError: true, error: new ApiClientError(404, "Hilang") };
        view.rerender(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" />);
        expect(screen.getByText("Pengiriman tidak ditemukan atau akses dicabut")).toBeTruthy();
        expect(screen.queryByRole("button", { name: "Simpan" })).toBeNull();
    });

    test("a temporary failure keeps the form, with Simpan", () => {
        setShipment();
        const view = render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" />);
        detailState = { ...query(parseDetail(), detailRefetch), isError: true, error: new ApiClientError(503, "Sibuk") };
        view.rerender(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" />);
        expect(screen.getByRole("button", { name: "Simpan" })).toBeTruthy();
    });
});

describe("read-only summary shows the latest records (BR28)", () => {
    test("renders the latest shipment and the remaining quantity from the live detail by item slug", () => {
        setDetail({ status: "CANCELLED", capabilities: { mode: "READ_ONLY", can_write: false }, items: [trackingItem({ remaining_to_ship_qty: 60 })] });
        setShipment();
        const view = render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" />);
        const items = () => within(screen.getByRole("region", { name: "Item pengiriman" }));
        expect(items().getByRole("columnheader", { name: "Sisa Kirim" })).toBeTruthy();
        expect(items().getByText("60")).toBeTruthy();
        setDetail({ status: "CANCELLED", capabilities: { mode: "READ_ONLY", can_write: false }, items: [trackingItem({ remaining_to_ship_qty: 12.5 })] });
        setShipment({ eta_date: "2026-12-30T00:00:00.000Z", transit_days: 48, items: [{ po_item_slug: "item-a", ...lineItem("rm-a", "RM-A", "Bahan A"), unit: "KG", quantity: 45 }] });
        view.rerender(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" />);
        expect(screen.getByText("30 Des 2026")).toBeTruthy();
        expect(items().getByText("45")).toBeTruthy();
        expect(items().getByText("12,5")).toBeTruthy();
    });

    test("an unavailable remaining quantity stays unavailable", () => {
        setDetail({ status: "CANCELLED", capabilities: { mode: "READ_ONLY", can_write: false }, items: [trackingItem({ remaining_to_ship_qty: null })] });
        setShipment();
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" />);
        expect(within(screen.getByRole("region", { name: "Item pengiriman" })).getByText("Tidak tersedia")).toBeTruthy();
    });
});

describe("load states", () => {
    test("shows a skeleton while loading", () => {
        detailState = { isPending: true, isError: false, refetch: detailRefetch };
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" />);
        expect(screen.getByRole("status", { name: "Memuat pengiriman" })).toBeTruthy();
    });

    test("explains a missing shipment without a retry", () => {
        shipmentState = { isPending: false, isError: true, error: new ApiClientError(404, "Not found"), refetch: shipmentRefetch };
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="missing" />);
        expect(screen.getByText("Pengiriman tidak ditemukan atau akses dicabut")).toBeTruthy();
        expect(screen.queryByRole("button", { name: "Coba lagi" })).toBeNull();
    });

    test("offers a retry for a load failure", () => {
        detailState = { isPending: false, isError: true, error: new ApiClientError(500, "Boom"), refetch: detailRefetch };
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" />);
        fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }));
        expect(detailRefetch).toHaveBeenCalledTimes(1);
    });
});

describe("uncertain shipment outcome presentation", () => {
    const approvedUnknownOutcome = "Server belum memberi jawaban yang dapat dibaca. Pilih Kirim Ulang untuk memastikan. Data tidak akan tersimpan dua kali.";

    test("does not show Kirim Ulang to a read-only user", () => {
        renderUncertainShipment(new ApiClientError(500, "Request gagal"), false);
        expect(screen.getByText("Status penyimpanan belum pasti")).toBeTruthy();
        expect(screen.queryByRole("button", { name: "Kirim Ulang" })).toBeNull();
    });

    test("uses the success variant for Kirim Ulang", () => {
        renderUncertainShipment(new ApiClientError(500, "Request gagal"));
        expect(screen.getByRole("button", { name: "Kirim Ulang" }).className).toContain("bg-success");
    });

    test("restores the pending create payload into its read-only form", () => {
        const attempt: HeldAttempt = {
            target: {},
            payload: { kind: "create", variables: { poSlug: "po-a", body: {
                transport_method: "AIR",
                reference: "AWB-999",
                items: [{ po_item_slug: "item-a", quantity: 10 }],
            } } },
            key: "7b0c3f5e-2a1d-4c8b-9e6f-1a2b3c4d5e6f",
            identity: "test-identity",
            postReplayCodes: ["PO_NOT_EDITABLE"],
        };
        renderUncertainShipment(new ApiOutcomeUnknownError("network", new TypeError("offline")), true, attempt, null);

        expect(input("No. Referensi / BL").value).toBe("AWB-999");
        expect(screen.getByRole("combobox", { name: /Metode/ }).textContent).toContain("Udara (AIR)");
        expect(input("Kuantitas Bahan A").value).toBe("10");
        expect(input("No. Referensi / BL").closest("fieldset")?.disabled).toBe(true);
    });

    test("hides the stale notice and reload while the save outcome is uncertain", () => {
        const view = renderUncertainShipment(new ApiOutcomeUnknownError("network", new TypeError("offline")));
        setShipment({ revision: 5, eta_date: "2026-12-30T00:00:00.000Z", transit_days: 48 });
        view.rerender(<SheetWithAttempt open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" attempt={makePendingShipmentAttempt()} />);
        expect(screen.queryByText(STALE_TEXT)).toBeNull();
        expect(screen.queryByRole("button", { name: "Muat ulang" })).toBeNull();
        expect(shipmentRefetch).not.toHaveBeenCalled();
    });

    test("shows the identity message and removes Kirim Ulang when resend identity changed", () => {
        updateCanResendOverride = false;
        renderUncertainShipment(new ApiOutcomeUnknownError("identity", new Error("session changed")));
        expect(screen.getByText("Sesi berubah. Muat ulang halaman.")).toBeTruthy();
        expect(screen.queryByRole("button", { name: "Kirim Ulang" })).toBeNull();
    });

    test("shows the access denial and removes Kirim Ulang after a 403 resend", () => {
        updateCanResendOverride = false;
        renderUncertainShipment(new ApiClientError(403, "Forbidden"));
        expect(screen.getByText("PO tidak ditemukan atau Anda tidak memiliki akses")).toBeTruthy();
        expect(screen.queryByRole("button", { name: "Kirim Ulang" })).toBeNull();
    });

    test("unlocks the form for a listed stale-version replay response", async () => {
        updateMutate.mockImplementationOnce((_variables, options) => options.onError?.(new ApiOutcomeUnknownError("network", new TypeError("offline"))));
        updateMutate.mockImplementationOnce((_variables, options) => options.onError?.(STALE));
        setShipment();
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" />);
        changeEta();
        save();
        await screen.findByText("Status penyimpanan belum pasti");
        fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));

        expect(await screen.findByText(STALE_TEXT)).toBeTruthy();
        expect(screen.queryByRole("button", { name: "Kirim Ulang" })).toBeNull();
        // The form is unlocked and keeps the draft; Simpan stays off until the data is reloaded.
        expect(input(DAYS).closest("fieldset")?.disabled).toBe(false);
        expect(input(DAYS).value).toBe("19");
        expect((screen.getByRole("button", { name: "Simpan" }) as HTMLButtonElement).disabled).toBe(true);
    });

    test("a refused resend shows no success toast and keeps the sheet open", async () => {
        renderUncertainShipment(new ApiOutcomeUnknownError("network", new TypeError("offline")));
        refusedSend = { sent: false, reason: "identity-changed" };

        fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
        await waitFor(() => expect(refusedBranch).toHaveBeenCalledTimes(1));
        await quietWindow(50);

        expect(onOpenChangeMock).not.toHaveBeenCalled();
        expect(lastStore.get(notificationAtom).message).toBe("");
        expect(screen.getByText("Status penyimpanan belum pasti")).toBeTruthy();
    });

    test("a refused first save shows no success toast and keeps the sheet open", async () => {
        refusedSend = { sent: false, reason: "blocked" };
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" />);
        fill("Kuantitas Bahan A", "5");
        save();
        await waitFor(() => expect(refusedBranch).toHaveBeenCalledTimes(1));
        await quietWindow(50);

        expect(onOpenChangeMock).not.toHaveBeenCalled();
        expect(lastStore.get(notificationAtom).message).toBe("");
    });

    test("H1: a sheet opened while another shipment holds the pending save is read-only", () => {
        setShipment();
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" otherAttemptPending />);

        expect(screen.getByRole("dialog", { name: /Lihat Pengiriman/ })).toBeTruthy();
        expect(screen.queryByRole("button", { name: "Simpan" })).toBeNull();
        expect(screen.queryByRole("button", { name: "Kirim Ulang" })).toBeNull();
        expect(updateMutate).not.toHaveBeenCalled();
        expect(createMutate).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole("button", { name: "Tutup" }));
        expect(onOpenChangeMock).toHaveBeenCalledWith(false);
    });

    test("b-F5: after a post-replay unlock Batal still asks before it drops the restored edits", () => {
        setShipment();
        render(<SheetWithAttempt open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" attempt={makePendingShipmentAttempt()} />);
        // The restored payload (ETA 2026-12-01) differs from the saved shipment (ETA 2026-11-25).
        expect(input(DAYS).value).toBe("19");

        fireEvent.click(screen.getByRole("button", { name: "Batal" }));

        expect(screen.getByText("Buang perubahan?")).toBeTruthy();
        expect(onOpenChangeMock).not.toHaveBeenCalled();
    });

    test("shows Tutup and keeps the close confirmation when resend is unavailable", () => {
        updateCanResendOverride = false;
        renderUncertainShipment(new ApiOutcomeUnknownError("identity", new Error("session changed")));
        fireEvent.click(screen.getByRole("button", { name: "Tutup" }));
        expect(screen.getByText("Tutup tanpa memastikan status?")).toBeTruthy();
        expect(screen.getByRole("button", { name: "Tutup" })).toBeTruthy();
        expect(onOpenChangeMock).not.toHaveBeenCalled();
    });

    test.each([
        ["identity", new ApiOutcomeUnknownError("identity", new Error("session changed")), "Sesi berubah. Muat ulang halaman."],
        ["unexpected", new TypeError("identity check failed"), "Permintaan pengiriman gagal. Coba lagi."],
    ])("shows a visible message for a pre-attempt %s failure", async (_name, error, message) => {
        preAttemptFailure = error;
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" />);
        fill(/Metode/, "SEA");
        fill("Kuantitas Bahan A", "5");
        save();
        expect(await screen.findByText(message)).toBeTruthy();
        expect(screen.queryByText("Status penyimpanan belum pasti")).toBeNull();
        expect(onOpenChangeMock).not.toHaveBeenCalled();
    });

    test.each([
        ["internal server error", new ApiClientError(500, "Internal Server Error", { success: false, code: "INTERNAL_SERVER_ERROR", message: "Internal Server Error" }), approvedUnknownOutcome],
        ["bodyless 502", new ApiClientError(502, "Request gagal (502)", null), approvedUnknownOutcome],
        ["invalid response mapping", new ApiClientError(500, "Respons server tidak dapat dibaca. Muat ulang halaman atau hubungi administrator."), approvedUnknownOutcome],
        ["rate limit", new ApiClientError(429, "Permintaan terlalu sering", { success: false, code: "TOO_MANY_REQUESTS", message: "Permintaan terlalu sering" }), "Permintaan terlalu sering"],
    ])("shows the correct copy for %s", (_name, error, expected) => {
        renderUncertainShipment(error);
        expect(screen.getByText(expected)).toBeTruthy();
    });
});

const pdf = (name: string) => new File(["x"], name, { type: "application/pdf" });
const fileInput = () => document.querySelector<HTMLInputElement>('input[type="file"]') as HTMLInputElement;
const choose = (...files: File[]) => fireEvent.change(fileInput(), { target: { files } });
const STORED = { slug: "att-1", file_name: "pl-0123.pdf", document_type: "PACKING_LIST", size: 2048, url: "https://files.test/pl-0123.pdf" };
const INCOMING = { slug: "qci-1", code: "QCI-0001", incoming_number: "QCI-0001", status: "AWAITING_RECEIPT" };

describe("documents in the shipment sheet (BR1, BR3, BR4)", () => {
    beforeEach(() => { qcGrant = true; });

    test("AC5: without the QC create key the group shows the message and offers no upload control", () => {
        qcGrant = false;
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" />);
        expect(screen.getByText("Anda tidak memiliki akses untuk mengirim dokumen ke QC.")).toBeTruthy();
        expect(fileInput()).toBeNull();
        expect(screen.queryByRole("button", { name: /Pilih file/ })).toBeNull();
    });

    test("S3-C review, BR36: an unreceived shipment without the document keys cannot be saved: Simpan is disabled and the text says why", () => {
        qcGrant = false;
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" />);
        expect(screen.getByText("Anda tidak memiliki akses untuk mengirim dokumen ke QC.")).toBeTruthy();
        expect((screen.getByRole("button", { name: "Simpan" }) as HTMLButtonElement).disabled).toBe(true);
    });

    test("S3-C review, BR36: a saved unreceived shipment without the document keys has Simpan disabled too", () => {
        qcGrant = false;
        setShipment();
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" />);
        expect((screen.getByRole("button", { name: "Simpan" }) as HTMLButtonElement).disabled).toBe(true);
    });

    test("S3-C review: with the document keys Simpan is enabled", () => {
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" />);
        expect((screen.getByRole("button", { name: "Simpan" }) as HTMLButtonElement).disabled).toBe(false);
    });

    test("with the QC keys the sheet shows the four groups in order and no Tandai Tiba", () => {
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" />);
        const headings = screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent);
        expect(headings.slice(1)).toEqual(["Pengiriman", "Item PO", "Dokumen dan tujuan"]);
        expect(screen.queryByText(/Tandai Tiba/i)).toBeNull();
        expect(screen.getByRole("button", { name: "Simpan" })).toBeTruthy();
    });

    test("AC3, BR35: a new shipment with a file needs no ship date from the user: only the destination is asked", async () => {
        destinationLookup = { options: [], finishGoodsOptions: [] };
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" />);
        fill("Kuantitas Bahan A", "60");
        choose(pdf("packing-list.pdf"));
        await screen.findByText("packing-list.pdf");
        submit();
        expect(await screen.findByText("Gudang tujuan wajib dipilih")).toBeTruthy();
        expect(screen.queryByText("Tanggal Kirim wajib diisi jika ada dokumen")).toBeNull();
        expect(createMutate).not.toHaveBeenCalled();
    });

    test("AC2: a Packing List file with the ship date and the destination goes in its own part of the save", async () => {
        setShipment({ destination: { slug: "gudang-rm-a", name: "Gudang RM A" } });
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" />);
        choose(pdf("packing-list.pdf"));
        await screen.findByText("packing-list.pdf");
        save();
        await waitFor(() => expect(updateMutate).toHaveBeenCalledTimes(1));
        const variables = updateMutate.mock.calls[0]?.[0] as { body: unknown; packing_list_files: Array<{ file: File }>; sj_files?: unknown };
        expect(variables.body).toEqual({ expected_revision: 1, destination_warehouse_slug: "gudang-rm-a" });
        expect(variables.packing_list_files.map((entry) => entry.file.name)).toEqual(["packing-list.pdf"]);
        expect(variables.sj_files).toBeUndefined();
    });

    test("the toast names the QC document when the save created the incoming (AC2)", async () => {
        saveResponse = { slug: "ship-a", incoming_created: true, qc_incoming: INCOMING };
        setShipment({ destination: { slug: "gudang-rm-a", name: "Gudang RM A" } });
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" />);
        choose(pdf("packing-list.pdf"));
        await screen.findByText("packing-list.pdf");
        save();
        await waitFor(() => expect(onOpenChangeMock).toHaveBeenCalledWith(false));
        expect(lastStore.get(notificationAtom).message).toBe("Pengiriman disimpan. Dokumen QC QCI-0001 dibuat.");
    });

    test("the toast of a save that created no incoming is Pengiriman disimpan.", async () => {
        setShipment();
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" />);
        fill("No. Referensi / BL","BL-2");
        save();
        await waitFor(() => expect(onOpenChangeMock).toHaveBeenCalledWith(false));
        expect(lastStore.get(notificationAtom).message).toBe("Pengiriman disimpan.");
    });

    test("AC7: with an incoming, a quantity change is one update; the hint names the QC document", async () => {
        setShipment({ qc_incoming: INCOMING, documents: [STORED], destination: { slug: "gudang-rm-a", name: "Gudang RM A" }, items: [{ po_item_slug: "item-a", ...lineItem("rm-a", "RM-A", "Bahan A"), unit: "KG", quantity: 60 }] });
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" />);
        expect(screen.getByText(/Dokumen QC QCI-0001/)).toBeTruthy();
        fill("Kuantitas Bahan A", "50");
        save();
        await waitFor(() => expect(updateMutate).toHaveBeenCalledTimes(1));
        expect(updateMutate.mock.calls[0]?.[0]).toMatchObject({ body: { expected_revision: 1, items: [{ po_item_slug: "item-a", quantity: 50 }] } });
    });

    test("AC15: a saved SJ number and SJ date show no field in the sheet (D4)", () => {
        setShipment({ qc_incoming: INCOMING, documents: [STORED], delivery_note_number: "SJ-01", delivery_note_date: "2026-12-12T00:00:00.000Z", destination: { slug: "gudang-rm-a", name: "Gudang RM A" } });
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" />);
        expect(screen.queryByLabelText("Nomor SJ")).toBeNull();
        expect(screen.queryByLabelText("Tanggal SJ")).toBeNull();
    });

    test("a saved shipment without a ship date and with a stored document still saves: the date is not a form field (BR35)", async () => {
        setShipment({ shipped_on: null, eta_date: null, transit_days: null, qc_incoming: INCOMING, documents: [STORED], destination: { slug: "gudang-rm-a", name: "Gudang RM A" }, items: [{ po_item_slug: "item-a", ...lineItem("rm-a", "RM-A", "Bahan A"), unit: "KG", quantity: 60 }] });
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" />);
        expect(screen.getByTestId("shipment-ship-date").textContent).toBe("—");
        fill("Kuantitas Bahan A", "50");
        save();
        await waitFor(() => expect(updateMutate).toHaveBeenCalledTimes(1));
        const body = (updateMutate.mock.calls[0]?.[0] as { body: Record<string, unknown> }).body;
        expect(body).not.toHaveProperty("shipped_on");
        expect(screen.queryByText("Tanggal Kirim wajib diisi jika ada dokumen")).toBeNull();
    });
});

describe("locked state after Terima Fisik (BR6, AC9)", () => {
    const receivedFields = () => ({
        arrived_on: "2026-12-15T00:00:00.000Z",
        is_received: true,
        qc_incoming: { ...INCOMING, status: "QUANTITY_CHECK" },
        documents: [STORED],
        destination: { slug: "gudang-rm-a", name: "Gudang RM A" },
        items: [{ po_item_slug: "item-a", ...lineItem("rm-a", "RM-A", "Bahan A"), unit: "KG", quantity: 60 }],
    });
    const received = () => setShipment(receivedFields());
    beforeEach(() => { qcGrant = true; received(); });

    test("AC9: the note says what stays editable and the quantity, the dates, and the documents are read-only", () => {
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" />);
        expect(screen.getByText("Sudah diterima QC. Hanya Metode, No. Referensi / BL, dan Catatan yang dapat diubah.")).toBeTruthy();
        expect(input("Kuantitas Bahan A").disabled).toBe(true);
        // AC61: after Terima Fisik the ship date shows as text, not as a date field.
        expect(screen.queryByLabelText("Tanggal Kirim")).toBeNull();
        expect(screen.getByTestId("shipment-ship-date").textContent).toBe("12/11/2026");
        expect(input(DAYS).disabled).toBe(true);
        expect(screen.getByRole<HTMLButtonElement>("button", { name: /Pilih file/ }).disabled).toBe(true);
        expect(screen.queryByRole("button", { name: /Hapus dokumen/ })).toBeNull();
        expect(input("No. Referensi / BL").disabled).toBe(false);
        expect(input(/Catatan/).disabled).toBe(false);
    });

    test("a reference change after the receive is saved as that change alone", async () => {
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" />);
        fill("No. Referensi / BL","BL-2");
        save();
        await waitFor(() => expect(updateMutate).toHaveBeenCalledTimes(1));
        expect(updateMutate.mock.calls[0]?.[0]).toEqual({ poSlug: "po-a", shipmentSlug: "ship-a", body: { expected_revision: 1, reference: "BL-2" } });
    });

    test("S3-C review: a received shipment still saves a reference without the document keys (BR6)", async () => {
        qcGrant = false;
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" />);
        expect((screen.getByRole("button", { name: "Simpan" }) as HTMLButtonElement).disabled).toBe(false);
        fill("No. Referensi / BL","BL-2");
        save();
        await waitFor(() => expect(updateMutate).toHaveBeenCalledTimes(1));
    });

    test("a note alone is a valid save after the receive", async () => {
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" />);
        fill(/Catatan/, "Barang sudah di gudang");
        save();
        await waitFor(() => expect(updateMutate).toHaveBeenCalledTimes(1));
        expect(updateMutate.mock.calls[0]?.[0]).toMatchObject({ body: { expected_revision: 1, note: "Barang sudah di gudang" } });
    });

    // PU4 D4: the SJ fields and the mark of an internal number leave the sheet with the Surat Jalan form fields.
    test("AC95: an internal SJ number shows neither a field nor the mark Nomor internal", () => {
        setShipment({ ...receivedFields(), delivery_note_number: "SJ-2612-IMP-005", delivery_note_date: "2026-12-22", delivery_note_number_internal: true });
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" />);
        expect(screen.queryByLabelText("Nomor SJ")).toBeNull();
        expect(screen.queryByText("Nomor internal")).toBeNull();
    });

    test("a restored attempt shows the resend button and no SJ field after the receipt (DS-M07)", () => {
        const pending: HeldAttempt = {
            ...makePendingShipmentAttempt(),
            payload: { kind: "update", variables: { poSlug: "po-a", shipmentSlug: "ship-a", body: { expected_revision: 1, reference: "BL-2" } } },
        };
        updateStatus = "uncertain";
        updateError = new ApiOutcomeUnknownError("network", new TypeError("offline"));
        render(<SheetWithAttempt open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" attempt={pending} />);
        expect(screen.queryByLabelText("Nomor SJ")).toBeNull();
        expect(screen.getByRole("button", { name: "Kirim Ulang" })).toBeTruthy();
    });

    test("AC9: a 409 SHIPMENT_ALREADY_RECEIVED from the server shows its message on the form", async () => {
        updateMutate.mockImplementationOnce((_variables, options) => options.onError?.(new ApiClientError(409, "Pengiriman sudah diterima. Item dikunci.", { success: false, code: "SHIPMENT_ALREADY_RECEIVED" })));
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" />);
        fill("No. Referensi / BL","BL-2");
        save();
        expect(await screen.findByText("Pengiriman sudah diterima. Item dikunci.")).toBeTruthy();
    });
});

describe("main Warehouse destination (S4-2a, AC12 screen part, AC46)", () => {
    const withWarehouseUpdate = () => {
        lastStore = signInWith([...QC_WRITER_PERMISSIONS, PERMISSIONS.warehouse.read, PERMISSIONS.warehouse.update]);
        return renderWithStore(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" />, { store: lastStore });
    };

    test("AC46: the destination of a new shipment shows the main RM Warehouse as text, with no picker, and the save sends it", async () => {
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" />);
        expect(screen.queryByRole("combobox", { name: /Gudang tujuan/ })).toBeNull();
        expect(screen.getByTestId("shipment-destination").textContent).toBe("Gudang RM A");
        expect(screen.queryByText("Gudang utama belum diatur")).toBeNull();
        fill(/Metode/, "AIR");
        fill("Kuantitas Bahan A", "5");
        save();
        await waitFor(() => expect(createMutate).toHaveBeenCalledTimes(1));
        const variables = createMutate.mock.calls[0]?.[0] as { body: { destination_warehouse_slug?: string } };
        expect(variables.body.destination_warehouse_slug).toBe("gudang-rm-a");
    });

    test("BR13: a new shipment follows the current main RM holder when it changes while the sheet is open, and the save sends it", async () => {
        const sheet = () => <TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" />;
        const view = render(sheet());
        expect(screen.getByTestId("shipment-destination").textContent).toBe("Gudang RM A");
        destinationLookup = { options: [{ value: "gudang-rm-b", label: "Gudang RM B" }], finishGoodsOptions: MAIN_FG };
        view.rerender(sheet());
        expect(screen.getByTestId("shipment-destination").textContent).toBe("Gudang RM B");
        fill(/Metode/, "AIR");
        fill("Kuantitas Bahan A", "5");
        save();
        await waitFor(() => expect(createMutate).toHaveBeenCalledTimes(1));
        const variables = createMutate.mock.calls[0]?.[0] as { body: { destination_warehouse_slug?: string } };
        expect(variables.body.destination_warehouse_slug).toBe("gudang-rm-b");
    });

    test("BR13: an existing shipment keeps its stored destination when the main RM holder differs", () => {
        setShipment({ destination: { slug: "gudang-rm-old", name: "Gudang RM Lama" } });
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" />);
        expect(screen.getByTestId("shipment-destination").textContent).toBe("Gudang RM Lama");
    });

    test("AC12: without a main RM Warehouse the field says so, and a user with warehouse:update gets the link to the Gudang list", () => {
        destinationLookup = { options: [], finishGoodsOptions: [] };
        withWarehouseUpdate();
        expect(screen.getByTestId("shipment-destination").textContent).toContain("Gudang utama belum diatur");
        const link = screen.getByRole("link", { name: /Gudang/ });
        expect(link.getAttribute("data-to")).toBe("/warehouse");
    });

    test("AC12: without a main RM Warehouse and without warehouse:update the field shows the message and no link", () => {
        destinationLookup = { options: [], finishGoodsOptions: [] };
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" />);
        expect(screen.getByTestId("shipment-destination").textContent).toContain("Gudang utama belum diatur");
        expect(screen.queryByRole("link", { name: /Gudang/ })).toBeNull();
    });

    test("AC46: the per-item destination of an FG item line lists the main FG Warehouse only", () => {
        setDetail({ items: [trackingItem(), trackingItem({ slug: "item-fg", ...lineItem("fg-a", "FG-A", "Parfum A", { type: "FG" }) })] });
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" />);
        fireEvent.click(screen.getByRole("combobox", { name: /Tujuan Parfum A/ }));
        const options = screen.getAllByRole("option").map((option) => option.textContent);
        expect(options).toEqual(["Gudang FG A"]);
    });
});

describe("item PO shipment save (S4-2b, AC33, AC45, AC12)", () => {
    test("AC33: a save of an item PO goes out and shows no refusal message (BR22 is gone)", async () => {
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" />);
        fill(/Metode/, "AIR");
        fill("Kuantitas Bahan A", "5");
        save();
        await waitFor(() => expect(createMutate).toHaveBeenCalledTimes(1));
        expect(screen.queryByRole("alert")).toBeNull();
        expect(screen.queryByText(/belum mendukung|QC_ITEM_FLOW_PENDING/)).toBeNull();
    });

    test("AC45: 409 WAREHOUSE_MAIN_NOT_SET shows Gudang utama belum diatur and keeps the sheet open with its data", async () => {
        createMutate.mockImplementationOnce((_variables, options) => {
            options.onError?.(new ApiClientError(409, "Gudang utama RM belum ditetapkan", { success: false, code: "WAREHOUSE_MAIN_NOT_SET" }));
        });
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" />);
        fill(/Metode/, "AIR");
        fill("Kuantitas Bahan A", "5");
        save();
        const alert = await screen.findByRole("alert");
        expect(alert.textContent).toBe("Gudang utama belum diatur");
        expect(onOpenChangeMock).not.toHaveBeenCalled();
        expect(screen.getByRole("button", { name: "Simpan" })).toBeTruthy();
        expect(input("Kuantitas Bahan A").value).toBe("5");
    });

    test("AC12: 422 QC_DESTINATION_NOT_ALLOWED without details maps to the destination field", async () => {
        const message = "Tujuan harus Gudang utama";
        createMutate.mockImplementationOnce((_variables, options) => {
            options.onError?.(new ApiClientError(422, message, { success: false, code: "QC_DESTINATION_NOT_ALLOWED" }));
        });
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" />);
        fill(/Metode/, "AIR");
        fill("Kuantitas Bahan A", "5");
        save();
        const found = await screen.findByText(message);
        expect(screen.getByTestId("shipment-destination").parentElement?.contains(found)).toBe(true);
        expect(onOpenChangeMock).not.toHaveBeenCalled();
    });
});

describe("uncertain save keeps the chosen files", () => {
    beforeEach(() => { qcGrant = true; });

    test("a lost answer keeps the files in the area, read-only, and offers Kirim Ulang", () => {
        const file = { id: "f1", file: pdf("packing-list.pdf") };
        const attempt: HeldAttempt = {
            ...makePendingShipmentAttempt(),
            payload: {
                kind: "update",
                variables: { poSlug: "po-a", shipmentSlug: "ship-a", body: { expected_revision: 1, destination_warehouse_slug: "gudang-rm-a" }, packing_list_files: [file] },
            },
        };
        renderUncertainShipment(new ApiOutcomeUnknownError("network", new TypeError("offline")), true, attempt);
        expect(screen.getByText("packing-list.pdf")).toBeTruthy();
        expect(screen.getByRole<HTMLButtonElement>("button", { name: /Pilih file/ }).disabled).toBe(true);
        expect(screen.getByRole("button", { name: "Kirim Ulang" })).toBeTruthy();
    });
});

describe("count surplus and the shippable quantity (lot-inspection BR27, AC30)", () => {
    const HINT = "Sisa PO 7.140. Kelebihan hitung 60 tidak mengurangi jumlah yang dapat dikirim.";
    const counted = (overrides: Record<string, unknown> = {}) =>
        setDetail({ items: [trackingItem({ net_ordered_qty: 9000, shippable_qty: 7200, open_qty: 7140, supplier_open_qty: 7140, count_surplus_qty: 60, ...overrides })] });
    const open = () => render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" />);

    test("AC30: 7.200 stays shippable, and the hint names the PO remainder and the surplus", () => {
        counted();
        open();
        expect(screen.getByText("7.200 KG")).toBeTruthy();
        const hint = screen.getByText(HINT);
        expect(input("Kuantitas Bahan A").getAttribute("aria-describedby")?.split(" ")).toContain(hint.id);
    });

    test("AC30: 7.201 shows the refusal of the server at the quantity, with the hint", async () => {
        const message = "Kuantitas melebihi sisa yang dapat dikirim (7200)";
        counted();
        createMutate.mockImplementationOnce((_variables, options) => {
            options.onError?.(new ApiClientError(422, "Data tidak valid", { code: "VALIDATION_ERROR", details: [{ path: ["items", 0, "quantity"], message }] }));
        });
        open();
        fill(/Metode/, "SEA");
        fill("Kuantitas Bahan A", "7201");
        save();
        expect(await screen.findByText(message)).toBeTruthy();
        expect(screen.getByText(HINT)).toBeTruthy();
    });

    test.each([
        ["no count surplus", { count_surplus_qty: 0 }],
        ["nothing left to ship (A4)", { shippable_qty: 0, open_qty: 0 }],
    ])("no hint with %s", (_name, overrides) => {
        counted(overrides);
        open();
        expect(screen.queryByText(/Kelebihan hitung/)).toBeNull();
    });
});

describe("PU4 T22: Packing List only in the shipment sheet (AC15, AC16, AC18, D4)", () => {
    const PL_MESSAGE = "Unggah minimal 1 file Packing List.";
    beforeEach(() => { qcGrant = true; });

    test("AC16: a save without a Packing List file is refused at documents before any request", async () => {
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" />);
        fill("Kuantitas Bahan A", "5");
        submit();
        expect(await screen.findByText(PL_MESSAGE)).toBeTruthy();
        expect(createMutate).not.toHaveBeenCalled();
    });

    test("AC18: a stored legacy Surat Jalan file does not satisfy the minimum: the save is refused at documents", async () => {
        setShipment({ documents: [{ ...STORED, file_name: "sj-0123.pdf", document_type: "DELIVERY_NOTE" }], destination: { slug: "gudang-rm-a", name: "Gudang RM A" } });
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" shipmentSlug="ship-a" />);
        fill("No. Referensi / BL","BL-PL-1");
        save();
        expect(await screen.findByText(PL_MESSAGE)).toBeTruthy();
        expect(updateMutate).not.toHaveBeenCalled();
    });

    test("D4: a new shipment sends its files as packing_list_files only, with no Surat Jalan field in the body", async () => {
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" />);
        fill("Kuantitas Bahan A", "5");
        choose(pdf("packing-list.pdf"));
        await screen.findByText("packing-list.pdf");
        submit();
        await waitFor(() => expect(createMutate).toHaveBeenCalledTimes(1));
        const variables = createMutate.mock.calls[0]?.[0] as { body: Record<string, unknown>; packing_list_files: Array<{ file: File }>; sj_files?: unknown };
        expect(variables.packing_list_files.map((entry) => entry.file.name)).toEqual(["packing-list.pdf"]);
        expect(variables.sj_files).toBeUndefined();
        expect(Object.keys(variables.body)).not.toContain("delivery_note_number");
        expect(Object.keys(variables.body)).not.toContain("delivery_note_date");
    });

    test("AC15: the sheet has no Nomor SJ, Tanggal SJ, or Jenis control", async () => {
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" />);
        choose(pdf("packing-list.pdf"));
        await screen.findByText("packing-list.pdf");
        expect(screen.queryByLabelText("Nomor SJ")).toBeNull();
        expect(screen.queryByLabelText("Tanggal SJ")).toBeNull();
        expect(screen.queryByRole("combobox", { name: /Jenis/ })).toBeNull();
    });

    test("AC24: Catatan says when it is required and that it becomes the reason of the ETA revision", () => {
        render(<TrackingShipmentSheet open onOpenChange={onOpenChangeMock} poSlug="po-a" />);
        expect(screen.getByText("Wajib jika Tanggal Kirim atau Lama Pengiriman diubah. Catatan menjadi alasan revisi ETA.")).toBeTruthy();
    });
});
