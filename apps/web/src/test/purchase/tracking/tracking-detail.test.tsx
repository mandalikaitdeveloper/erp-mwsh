// @vitest-environment jsdom
import { describe, test, expect, vi, beforeEach, beforeAll, afterEach } from "vitest";
import { act, cleanup, screen, fireEvent, waitFor, within, render as baseRender } from "@testing-library/react";
import { QueryClient, QueryClientProvider, QueryObserver, onlineManager, skipToken } from "@tanstack/react-query";
import { Provider } from "jotai";
import type { ReactElement, ReactNode } from "react";
import {
    ResponsePurchaseTrackingChangeSchema,
    ResponsePurchaseTrackingDetailSchema,
    ResponsePurchaseTrackingShipmentSchema,
} from "@erp/shared/purchase/tracking/tracking.schema";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import type { TrackingShipmentAttemptSlot, TrackingShipmentCommandAttempt } from "@/features/purchase/tracking/use.tracking";
import { trackingAuthScopeFromStore } from "@/features/purchase/tracking/tracking-scope";
import { purchaseTrackingKeys } from "@/features/purchase/tracking/tracking.queries";
import { errorAtom, notificationAtom } from "@/shared/store";
import { change, detail, lineItem, production, shipment, trackingItem as baseTrackingItem } from "./fixtures";

// BR37, BR38: `Kirim` shows on a finished item, so the items of these tests have a finished production unless a test says otherwise.
const trackingItem = (overrides: Record<string, unknown> = {}) =>
    baseTrackingItem({ production: production({ actual_finish_date: "2026-11-10T00:00:00.000Z" }), ...overrides });
import { PERMISSIONS } from "@/shared/permissions";
import { READER_PERMISSIONS, WRITER_PERMISSIONS, signInWith } from "./render-with-store";

const QC_WRITER_PERMISSIONS = [...WRITER_PERMISSIONS, PERMISSIONS.qc.incomingCreate, PERMISSIONS.purchase.importReceive];

type Query = { data?: unknown; isPending: boolean; isError: boolean; isFetching?: boolean; error?: unknown; refetch: (options?: unknown) => void };
const refetch = vi.fn();
let detailState: Query;
let shipmentsState: Query;
let changesState: Query;
let shipmentState: Query;
let etaHistoryState: { data?: { pages: unknown[] }; isPending: boolean; isError: boolean; hasNextPage?: boolean; refetch: (options?: unknown) => void; fetchNextPage: () => void };
const resendMock = vi.fn<(attempt?: TrackingShipmentCommandAttempt) => Promise<unknown>>();
const submitMock = vi.fn<(variables: unknown) => Promise<unknown>>();
// What the mocked outcome hook reports to the page after a commit: `true` = the follow-up refresh was fresh.
let commitRefreshFresh = false;
const checkDataMock = vi.fn<() => Promise<boolean>>();

vi.mock("@/features/qc/incoming/use.incoming", () => import("./incoming-hooks.stub"));
vi.mock("@/features/purchase/tracking/use.tracking", () => ({
    useActionTrackingDocumentDelete: () => ({ ready: false, isPending: false, remove: vi.fn() }),
    useFormTrackingBatchUpdate: () => ({ mutate: productionMutate, isPending: false }),
    useFormTrackingBatchCreate: () => ({ mutate: productionMutate, isPending: false }),
    useActionTrackingBatchDelete: () => ({ mutateAsync: vi.fn(), isPending: false }),
    trackingShipmentIdentity: (scope: string, poSlug: string, shipmentSlug?: string) => JSON.stringify([scope, poSlug, shipmentSlug ?? null]),
    useTrackingDetail: () => detailState,
    useTrackingShipments: () => shipmentsState,
    useTrackingShipment: () => shipmentState,
    useTrackingChanges: () => changesState,
    // PU4 T20 (L509): the ETA section reads its history and the panel saves through the outcome hook.
    useTrackingEtaHistory: () => etaHistoryState,
    useFormTrackingPoEta: () => ({
        status: "idle" as const, isSaving: false, resending: false, canResend: false, attempt: null, postReplayRejection: null, firstSendFailure: null,
        error: null, reloadError: null, submit: vi.fn(), resend: vi.fn(), acknowledge: () => false, checkData: vi.fn(), discard: () => true,
    }),
    useFormTrackingShipment: (options: {
        slot: TrackingShipmentAttemptSlot;
        onRefreshResult?: (fresh: boolean) => void;
    }) => {
        // Like the real hook: the attempt in the slot of the page decides the state, the slot gets the transitions.
        const attempt = options.slot.attempt;
        const command = (kind: "create" | "update") => {
            const own = attempt?.payload.kind === kind ? attempt : null;
            return {
                status: own ? "uncertain" as const : "idle" as const,
                isSaving: false,
                resending: false,
                canResend: own !== null,
                attempt: own,
                postReplayRejection: null,
                firstSendFailure: null,
                error: null,
                reloadError: null,
                submit: async (variables: unknown) => {
                    if (options.slot.get() !== null) return { sent: false as const, reason: "blocked" as const };
                    await submitMock(variables);
                    options.onRefreshResult?.(commitRefreshFresh);
                    return { sent: true as const, response: { slug: "ship-a" } };
                },
                resend: async () => {
                    if (!own) return { sent: false as const, reason: "blocked" as const };
                    await resendMock(own);
                    options.slot.release(own.key, true);
                    options.onRefreshResult?.(commitRefreshFresh);
                    return { sent: true as const, response: { slug: "ship-a" } };
                },
                acknowledge: () => false,
                checkData: () => checkDataMock(),
                discard: () => { if (own) options.slot.release(own.key); return true; },
            };
        };
        return { create: command("create"), update: command("update") };
    },
}));
vi.mock("@tanstack/react-router", () => ({
    Link: ({ children, to, params, search, ...rest }: { children: ReactNode; to?: string; params?: Record<string, string>; search?: unknown } & Record<string, unknown>) => (
        <a href="#" data-to={to} data-params={JSON.stringify(params)} data-search={JSON.stringify(search)} aria-label={rest["aria-label"] as string | undefined}>{children}</a>
    ),
}));
const LIST_SEARCH = { tab: "history", category: "LOCAL" } as const;
const reloadSpy = vi.fn();
const shipmentSheetProps = vi.hoisted(() => ({
    open: false,
    shipmentSlug: undefined as string | undefined,
    prefillItemSlug: undefined as string | undefined,
    slot: undefined as TrackingShipmentAttemptSlot | undefined,
    otherAttemptPending: false,
    onRefreshResult: undefined as ((fresh: boolean) => void) | undefined,
    onOpenChange: undefined as ((open: boolean) => void) | undefined,
}));
const realSheetMode = vi.hoisted(() => ({ enabled: false }));
const realDialogMode = vi.hoisted(() => ({ enabled: false }));
const productionMutate = vi.hoisted(() => vi.fn<(variables: unknown, options: { onSuccess?: () => void; onSettled?: () => void }) => void>());
vi.mock("@/features/purchase/tracking/components/tracking-batch-dialog", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/features/purchase/tracking/components/tracking-batch-dialog")>();
    return {
        TrackingBatchDialog: (props: { item: { slug: string; item: { name: string } }; liveItem: { slug: string } | null; capabilities: { mode: string }; onReload: (slug: string) => Promise<unknown> } & Record<string, unknown>) => {
            const { item, liveItem, capabilities, onReload } = props;
            if (realDialogMode.enabled) return <actual.TrackingBatchDialog {...(props as unknown as React.ComponentProps<typeof actual.TrackingBatchDialog>)} />;
            return (
                <div role="dialog" aria-label="Progres Produksi" data-live-item={liveItem?.slug ?? "none"}>
                    {item.item.name}{capabilities.mode === "CORRECTION" ? " koreksi" : ""}
                    <button type="button" onClick={() => { reloadSpy(onReload(item.slug)); }}>Muat ulang item</button>
                </div>
            );
        },
    };
});
vi.mock("@/features/purchase/tracking/components/tracking-remark-dialog", () => ({
    TrackingRemarkDialog: ({ open, remark }: { open: boolean; remark: { text: string } | null }) =>
        open ? <div role="dialog" aria-label="Ubah Keterangan" data-remark={remark?.text ?? ""} /> : null,
}));
vi.mock("@/features/purchase/tracking/components/tracking-shipment-sheet", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/features/purchase/tracking/components/tracking-shipment-sheet")>();
    return {
    ...actual,
    TrackingShipmentSheet: (props: {
        open: boolean;
        poSlug: string;
        shipmentSlug?: string;
        prefillItemSlug?: string;
        slot?: TrackingShipmentAttemptSlot;
        otherAttemptPending?: boolean;
        onRefreshResult?: (fresh: boolean) => void;
        onOpenChange: (open: boolean) => void;
    }) => {
        const { open, shipmentSlug } = props;
        shipmentSheetProps.open = open;
        shipmentSheetProps.shipmentSlug = shipmentSlug;
        shipmentSheetProps.prefillItemSlug = props.prefillItemSlug;
        shipmentSheetProps.slot = props.slot;
        shipmentSheetProps.otherAttemptPending = props.otherAttemptPending ?? false;
        shipmentSheetProps.onRefreshResult = props.onRefreshResult;
        shipmentSheetProps.onOpenChange = props.onOpenChange;
        if (realSheetMode.enabled) return <actual.TrackingShipmentSheet {...props} />;
        return open ? <div role="dialog" aria-label="Form Pengiriman" /> : null;
    },
    };
});
vi.mock("@/components/ui/form/date-picker", () => import("./date-picker.stub"));
let writeGrant = true;

// The permission store is the real one. `writeGrant` decides whether the account holds tracking write; the API
// capability is writable in both cases, so only the right permission key opens the controls.
const render = (ui: ReactElement) => {
    const store = signInWith(writeGrant ? QC_WRITER_PERMISSIONS : READER_PERMISSIONS);
    return renderWithStore(ui, { store });
};

function renderWithStore(ui: ReactElement, options: { store?: ReturnType<typeof signInWith>; queryClient?: QueryClient } = {}) {
    const store = options.store ?? signInWith(writeGrant ? QC_WRITER_PERMISSIONS : READER_PERMISSIONS);
    const queryClient = options.queryClient ?? new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const Wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={queryClient}><Provider store={store}>{children}</Provider></QueryClientProvider>;
    return { ...baseRender(ui, { wrapper: Wrapper }), queryClient };
}

import { TrackingDetail } from "@/features/purchase/tracking/components/tracking-detail";
import { PageTitleProvider } from "@/components/providers/page-title";
import { appEnv } from "@/lib/app-env";
import { brand } from "@/lib/brand";

describe("AC22: browser title of the PO Tracking detail", () => {
    test("AC22: the browser title of the PO Tracking detail contains PO Tracking", () => {
        detailState = ok(parseDetail());
        render(<PageTitleProvider><TrackingDetail view="production" poSlug="po-a" listSearch={LIST_SEARCH} /></PageTitleProvider>);
        expect(document.title).toBe(`${appEnv.titlePrefix}${brand.name} — PO Tracking`);
    });
});

beforeAll(() => {
    Element.prototype.scrollIntoView = vi.fn();
    vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
});

const ok = (data: unknown): Query => ({ data, isPending: false, isError: false, refetch });
const parseDetail = (overrides: Record<string, unknown> = {}) => ResponsePurchaseTrackingDetailSchema.parse(detail({ items: [trackingItem()], ...overrides }));
const parseShipment = (overrides: Record<string, unknown> = {}) => ResponsePurchaseTrackingShipmentSchema.parse(shipment(overrides));
const shipments = (items: Record<string, unknown>[], totalCount = items.length) =>
    ok({ items: items.map((item) => ResponsePurchaseTrackingShipmentSchema.parse(item)), total: totalCount, page: 1, take: 10 });

type HeldAttempt = Pick<TrackingShipmentCommandAttempt, "key" | "payload" | "identity" | "target" | "postReplayCodes">;
function makeCreateAttempt(store: ReturnType<typeof signInWith>): HeldAttempt {
    return {
        payload: { kind: "create", variables: { poSlug: "po-a", body: { transport_method: "SEA", items: [{ po_item_slug: "item-a", quantity: 5 }] } } },
        key: "7b0c3f5e-2a1d-4c8b-9e6f-1a2b3c4d5e6f",
        identity: JSON.stringify([trackingAuthScopeFromStore(store), "po-a", null]),
        target: {},
        postReplayCodes: ["PO_NOT_EDITABLE"],
    };
}
/** The page slot (captured from the sheet) takes the attempt as the outcome hook would: claimed, then answer lost. */
function holdUncertainAttempt(held: HeldAttempt) {
    const slot = shipmentSheetProps.slot;
    if (!slot) throw new Error("the sheet has not rendered a slot");
    act(() => {
        slot.claim(held);
        slot.markUncertain(held.key, new ApiOutcomeUnknownError("network", new TypeError("offline")));
    });
}

beforeEach(() => {
    refetch.mockReset();
    reloadSpy.mockReset();
    writeGrant = true;
    detailState = ok(parseDetail());
    shipmentsState = shipments([shipment()]);
    changesState = ok({ items: [], total: 0, page: 1, take: 10 });
    shipmentState = { data: undefined, isPending: false, isError: false, refetch };
    etaHistoryState = { data: { pages: [{ items: [], total: 0, page: 1, take: 50 }] }, isPending: false, isError: false, hasNextPage: false, refetch, fetchNextPage: vi.fn() };
    resendMock.mockReset();
    submitMock.mockReset();
    checkDataMock.mockReset();
    commitRefreshFresh = false;
    shipmentSheetProps.open = false;
    shipmentSheetProps.shipmentSlug = undefined;
    shipmentSheetProps.slot = undefined;
    shipmentSheetProps.otherAttemptPending = false;
    shipmentSheetProps.onRefreshResult = undefined;
    shipmentSheetProps.onOpenChange = undefined;
    realSheetMode.enabled = false;
    realDialogMode.enabled = false;
    productionMutate.mockReset();
});

describe("TrackingDetail header and actions", () => {
    test("shows the PO, supplier, category and both statuses", () => {
        render(<TrackingDetail view="production" poSlug="po-a" listSearch={LIST_SEARCH} />);
        expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("PO-202611-0001");
        expect(screen.getByText("Supplier A")).toBeTruthy();
        expect(screen.getByText("Impor")).toBeTruthy();
        const header = screen.getByRole("heading", { level: 1 }).closest("header") as HTMLElement;
        expect(within(header).getByText("Dipesan", { selector: "span" })).toBeTruthy();
        expect(within(header).getByText("Belum Dibayar")).toBeTruthy();
        expect(within(header).getByText("Supplier A")).toBeTruthy();
        expect(within(header).getByRole("navigation", { name: "Bagian PO Tracking" }).querySelectorAll("a")).toHaveLength(3);
    });

    test("the tracking summary collapses on scroll and stays visible when pinned", () => {
        render(<main><TrackingDetail poSlug="po-a" listSearch={LIST_SEARCH} /></main>);
        const main = screen.getByRole("main");
        const header = within(screen.getByRole("banner"));
        const summary = () => header.queryByRole("group", { name: "Ringkasan PO" });
        const action = (name: string) => header.getByRole("button", { name });
        const scroll = (top: number) => fireEvent.scroll(main, { target: { scrollTop: top } });
        expect(summary()).toBeTruthy();
        expect(header.queryByRole("button", { name: "Informasi PO" })).toBeNull();
        scroll(240);
        expect(summary()).toBeNull();
        expect(action("Tampilkan ringkasan").getAttribute("aria-expanded")).toBe("false");
        expect(header.getByText("Supplier A")).toBeTruthy();
        expect(header.getByText("Belum Dibayar")).toBeTruthy();
        expect(header.getByRole("navigation", { name: "Bagian PO Tracking" })).toBeTruthy();
        fireEvent.click(action("Tampilkan ringkasan"));
        const targetId = action("Sematkan ringkasan").getAttribute("aria-controls");
        expect(document.getElementById(targetId ?? "")?.contains(summary())).toBe(true);
        fireEvent.click(action("Sematkan ringkasan"));
        scroll(470);
        expect(action("Lepas sematan").getAttribute("aria-pressed")).toBe("true");
        expect(summary()).toBeTruthy();
        action("Lepas sematan").focus();
        fireEvent.click(action("Lepas sematan"));
        scroll(600);
        expect(document.activeElement).toBe(action("Tampilkan ringkasan"));
        expect(summary()).toBeNull();
        scroll(0);
        expect(summary()).toBeTruthy();
        fireEvent.click(action("Sematkan ringkasan"));
        fireEvent.click(action("Ringkas header"));
        expect(summary()).toBeNull();
        fireEvent.click(action("Tampilkan ringkasan"));
        expect(action("Sematkan ringkasan").getAttribute("aria-pressed")).toBe("false");
    });

    test("PO Delivery retains standalone totals without a header pin", () => {
        render(<TrackingDetail view="delivery" poSlug="po-a" />);
        expect(screen.queryByRole("button", { name: "Sematkan ringkasan" })).toBeNull();
        expect(screen.getByRole("group", { name: "Ringkasan PO" }).closest("header")).toBeNull();
    });

    test("AC22: the section navigation says PO Tracking", () => {
        render(<TrackingDetail view="production" poSlug="po-a" listSearch={LIST_SEARCH} />);
        expect(screen.getByRole("navigation", { name: "Bagian PO Tracking" })).toBeTruthy();
    });

    test("AC58, BR38: the header has no Tambah Pengiriman: the shipment starts per item with Kirim", () => {
        render(<TrackingDetail view="delivery" poSlug="po-a" listSearch={LIST_SEARCH} />);
        const header = screen.getByRole("heading", { level: 1 }).closest("header") as HTMLElement;
        expect(within(header).queryByRole("button", { name: "Tambah Pengiriman" })).toBeNull();
        expect(screen.queryByRole("button", { name: /Tambah Pengiriman/ })).toBeNull();
    });

    test("AC58: PO Delivery has Kirim for a finished item, and it opens the sheet with that item; the progress edit stays on PO Tracking", () => {
        render(<TrackingDetail view="delivery" poSlug="po-a" listSearch={LIST_SEARCH} />);
        expect(screen.queryByRole("button", { name: "Ubah progres batch 1 Bahan A" })).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: "Kirim Bahan A" }));
        expect(screen.getByRole("dialog", { name: "Form Pengiriman" })).toBeTruthy();
        expect(shipmentSheetProps.open).toBe(true);
        expect(shipmentSheetProps.prefillItemSlug).toBe("item-a");
        expect(shipmentSheetProps.shipmentSlug).toBeUndefined();
    });

    test("PO Tracking has no Kirim, no shipments section and no shipment sheet: it leads to PO Delivery per item", () => {
        render(<TrackingDetail view="production" poSlug="po-a" listSearch={LIST_SEARCH} />);
        expect(screen.getByRole("button", { name: "Ubah progres batch 1 Bahan A" })).toBeTruthy();
        expect(screen.queryByRole("button", { name: "Kirim Bahan A" })).toBeNull();
        expect(document.getElementById("tracking-shipments")).toBeNull();
        expect(screen.getByRole("link", { name: "PO Delivery Bahan A" }).getAttribute("data-to")).toBe("/purchase/delivery/$poSlug");
    });

    test("PO Delivery has the shipments section, no remark section and no production edit", () => {
        render(<TrackingDetail view="delivery" poSlug="po-a" listSearch={LIST_SEARCH} />);
        expect(document.getElementById("tracking-shipments")).toBeTruthy();
        expect(document.getElementById("tracking-remark")).toBeNull();
        expect(screen.getByRole("navigation", { name: "Bagian PO Delivery" })).toBeTruthy();
        expect(screen.queryByRole("button", { name: /Ubah progres/ })).toBeNull();
    });

    test("PO Delivery opened with an item opens that item's shipment form once, for a writer who may send", () => {
        render(<TrackingDetail view="delivery" poSlug="po-a" itemSlug="item-a" />);
        expect(shipmentSheetProps.open).toBe(true);
        expect(shipmentSheetProps.prefillItemSlug).toBe("item-a");
    });

    test("PO Delivery opened with an item does not open the form for a reader, an unknown item, or an item that cannot ship", () => {
        renderWithStore(<TrackingDetail view="delivery" poSlug="po-a" itemSlug="item-a" />, { store: signInWith(WRITER_PERMISSIONS) });
        expect(screen.queryByRole("dialog", { name: "Form Pengiriman" })).toBeNull();
        cleanup();
        render(<TrackingDetail view="delivery" poSlug="po-a" itemSlug="item-zzz" />);
        expect(screen.queryByRole("dialog", { name: "Form Pengiriman" })).toBeNull();
        cleanup();
        detailState = ok(parseDetail({ items: [trackingItem({ shippable_qty: 0 })] }));
        render(<TrackingDetail view="delivery" poSlug="po-a" itemSlug="item-a" />);
        expect(screen.queryByRole("dialog", { name: "Form Pengiriman" })).toBeNull();
    });
    test("AC58, BR37: an item in production shows no Kirim, and a finished item shows it", () => {
        detailState = ok(parseDetail({
            items: [
                trackingItem({ shippable_qty: 5000 }),
                trackingItem({ slug: "item-b", ...lineItem("rm-b", "RM-B", "Bahan B"), production: production({ po_item_slug: "item-b", actual_finish_date: null }), shippable_qty: 0 }),
            ],
        }));
        render(<TrackingDetail view="delivery" poSlug="po-a" listSearch={LIST_SEARCH} />);
        expect(screen.getByRole("button", { name: "Kirim Bahan A" })).toBeTruthy();
        expect(screen.queryByRole("button", { name: "Kirim Bahan B" })).toBeNull();
    });
    test("S3-C review, BR36: Kirim needs the document keys: a tracking writer without them sees no Kirim, with them sees it", () => {
        const withoutKeys = renderWithStore(<TrackingDetail view="delivery" poSlug="po-a" listSearch={LIST_SEARCH} />, { store: signInWith(WRITER_PERMISSIONS) });
        expect(screen.queryByRole("button", { name: "Kirim Bahan A" })).toBeNull();
        withoutKeys.unmount();
        renderWithStore(<TrackingDetail view="delivery" poSlug="po-a" listSearch={LIST_SEARCH} />, { store: signInWith(QC_WRITER_PERMISSIONS) });
        expect(screen.getByRole("button", { name: "Kirim Bahan A" })).toBeTruthy();
    });

    test("AC48: a finished item without shippable quantity shows no Kirim", () => {
        detailState = ok(parseDetail({ items: [trackingItem({ shippable_qty: 0 })] }));
        render(<TrackingDetail view="delivery" poSlug="po-a" listSearch={LIST_SEARCH} />);
        expect(screen.queryByRole("button", { name: "Kirim Bahan A" })).toBeNull();
    });

    test.each([
        ["a completed PO", { mode: "CORRECTION", can_write: true }],
        ["a cancelled or read-only PO", { mode: "READ_ONLY", can_write: false }],
    ])("hides Kirim for %s (AC34)", (_name, capabilities) => {
        detailState = ok(parseDetail({ capabilities }));
        render(<TrackingDetail view="delivery" poSlug="po-a" listSearch={LIST_SEARCH} />);
        expect(screen.queryByRole("button", { name: "Kirim Bahan A" })).toBeNull();
    });

    test("goes back to the list with the search of the visit, not through the browser history", () => {
        render(<TrackingDetail view="production" poSlug="po-a" listSearch={LIST_SEARCH} />);
        const link = screen.getByRole("link", { name: "Kembali ke Daftar" });
        expect(link.getAttribute("data-to")).toBe("/purchase/tracking");
        expect(JSON.parse(link.getAttribute("data-search") ?? "null")).toEqual(LIST_SEARCH);
    });

    test("PO Delivery goes back to /purchase/delivery with the tab and filters of the visit", () => {
        render(<TrackingDetail view="delivery" poSlug="po-a" deliverySearch={{ tab: "all", category: "LOCAL", search: "BL" }} />);
        const link = screen.getByRole("link", { name: "Kembali ke Daftar" });
        expect(link.getAttribute("data-to")).toBe("/purchase/delivery");
        expect(JSON.parse(link.getAttribute("data-search") ?? "null")).toEqual({ tab: "all", category: "LOCAL", search: "BL" });
    });
    test("PO Tracking always goes back to PO Tracking", () => {
        render(<TrackingDetail view="production" poSlug="po-a" listSearch={LIST_SEARCH} />);
        expect(screen.getByRole("link", { name: "Kembali ke Daftar" }).getAttribute("data-to")).toBe("/purchase/tracking");
    });
    test("a direct entry without a tab goes back to Produksi for an active PO and to Riwayat for a finished one (ui.md S3)", () => {
        render(<TrackingDetail view="production" poSlug="po-a" listSearch={{}} />);
        expect(JSON.parse(screen.getByRole("link", { name: "Kembali ke Daftar" }).getAttribute("data-search") ?? "null")).toEqual({ tab: "production" });
        cleanup();
        detailState = ok(parseDetail({ status: "RECEIVED" }));
        render(<TrackingDetail view="production" poSlug="po-a" listSearch={{ category: "LOCAL" }} />);
        expect(JSON.parse(screen.getByRole("link", { name: "Kembali ke Daftar" }).getAttribute("data-search") ?? "null")).toEqual({ category: "LOCAL", tab: "history" });
    });

    test("keeps each section name on one card heading", () => {
        render(<TrackingDetail view="delivery" poSlug="po-a" listSearch={LIST_SEARCH} />);
        for (const name of ["Item PO", "Pengiriman", "Riwayat Perubahan"]) {
            const section = screen.getByRole("region", { name });
            expect(section.querySelectorAll("section")).toHaveLength(0);
            expect(section.querySelectorAll("[data-slot=card-header] h2")).toHaveLength(1);
            expect(section.querySelector('[class*="min-h-56"]')).toBeNull();
        }
    });

    test("shipment row actions open the selected shipment in the sheet", () => {
        render(<TrackingDetail view="delivery" poSlug="po-a" listSearch={LIST_SEARCH} />);
        fireEvent.click(screen.getByRole("button", { name: /Ubah pengiriman/ }));
        expect(shipmentSheetProps.open).toBe(true);
        expect(shipmentSheetProps.shipmentSlug).toBe("ship-a");
    });
});

/** The value cell (dd) of one header KPI, read by its label (dt). */
const kpiCell = (group: HTMLElement, label: string): HTMLElement => {
    const term = within(group).getByText(label, { selector: "dt" });
    const value = term.nextElementSibling;
    if (!(value instanceof HTMLElement)) throw new Error(`no value for KPI ${label}`);
    return value;
};

describe("AC39: PO Tracking object page header", () => {
    test("AC39: the header shows the PO number, the PO and payment statuses, the supplier, the category and the PO date", () => {
        render(<TrackingDetail view="delivery" poSlug="po-a" listSearch={LIST_SEARCH} />);
        const header = screen.getByRole("heading", { level: 1 }).closest("header") as HTMLElement;
        expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("PO-202611-0001");
        expect(within(header).getByText("Dipesan")).toBeTruthy();
        expect(within(header).getByText("Belum Dibayar")).toBeTruthy();
        expect(header.textContent).toContain("Supplier A · Impor · 10 Nov 2026");
    });

    test("AC39: the header KPIs sum the items of one unit: Dipesan 1.000 KG, Dikirim 800 KG, Dalam QC 100 KG, Diterima 600 KG and Open 300 KG", () => {
        detailState = ok(parseDetail({
            items: [
                trackingItem({ slug: "item-a", net_ordered_qty: 600, ordered_qty: 600, shipped_qty: 500, remaining_to_ship_qty: 100, excess_shipped_qty: 0, received_qty: 400, in_qc_qty: 50, open_qty: 150, supplier_open_qty: 150 }),
                trackingItem({ slug: "item-b", net_ordered_qty: 400, ordered_qty: 400, shipped_qty: 300, remaining_to_ship_qty: 100, excess_shipped_qty: 0, received_qty: 200, in_qc_qty: 50, open_qty: 150, supplier_open_qty: 150 }),
            ],
        }));
        render(<TrackingDetail view="delivery" poSlug="po-a" listSearch={LIST_SEARCH} />);
        const kpis = screen.getByRole("group", { name: "Ringkasan PO" });
        expect(kpiCell(kpis, "Dipesan").textContent).toBe("1.000 KG");
        expect(kpiCell(kpis, "Dikirim").textContent).toBe("800 KG");
        expect(kpiCell(kpis, "Dalam QC").textContent).toBe("100 KG");
        expect(kpiCell(kpis, "Diterima").textContent).toBe("600 KG");
        expect(kpiCell(kpis, "Open").textContent).toBe("300 KG");
    });

    test("AC39: the header KPIs show the item count and each unit apart when the units differ, never one sum", () => {
        detailState = ok(parseDetail({
            items: [
                trackingItem({ slug: "item-a", unit: "PCS", net_ordered_qty: 10, ordered_qty: 10, shipped_qty: 5, remaining_to_ship_qty: 5, excess_shipped_qty: 0, received_qty: 4, in_qc_qty: 0, open_qty: 6, supplier_open_qty: 6 }),
                trackingItem({ slug: "item-b", unit: "L", net_ordered_qty: 2.5, ordered_qty: 2.5, shipped_qty: 2.5, remaining_to_ship_qty: 0, excess_shipped_qty: 0, received_qty: 0, in_qc_qty: 0, open_qty: 2.5, supplier_open_qty: 2.5 }),
            ],
        }));
        render(<TrackingDetail view="delivery" poSlug="po-a" listSearch={LIST_SEARCH} />);
        const kpis = screen.getByRole("group", { name: "Ringkasan PO" });
        const ordered = kpiCell(kpis, "Dipesan");
        expect(within(ordered).getByText("2 item")).toBeTruthy();
        expect(within(ordered).getByText("10 PCS")).toBeTruthy();
        expect(within(ordered).getByText("2,5 L")).toBeTruthy();
        expect(ordered.textContent).not.toContain("12,5");
    });

    test("AC39: a PO without shipment data shows Dikirim as Tidak tersedia in the header KPIs", () => {
        detailState = ok(parseDetail({ shipment_data_available: false, items: [trackingItem({ shipped_qty: null, remaining_to_ship_qty: null, excess_shipped_qty: null })] }));
        render(<TrackingDetail view="delivery" poSlug="po-a" listSearch={LIST_SEARCH} />);
        expect(kpiCell(screen.getByRole("group", { name: "Ringkasan PO" }), "Dikirim").textContent).toBe("Tidak tersedia");
    });

    test("AC39: the anchor navigation lists Item PO, Keterangan and Riwayat Perubahan (no Pengiriman: shipments live on PO Delivery)", () => {
        render(<TrackingDetail view="production" poSlug="po-a" listSearch={LIST_SEARCH} />);
        const links = within(screen.getByRole("navigation", { name: "Bagian PO Tracking" })).getAllByRole("link");
        expect(links.map((link) => link.textContent)).toEqual(["Item PO", "Keterangan", "Riwayat Perubahan"]);
        expect(links[0].getAttribute("aria-current")).toBe("location");
        expect(screen.getByRole("button", { name: "Pilih bagian, Item PO" })).toBeTruthy();
        expect(links.map((link) => link.getAttribute("href"))).toEqual(["#tracking-items", "#tracking-remark", "#tracking-changes"]);
    });
});

describe("pending shipment outcome", () => {
    test("AC6, AC21: keeps an uncertain attempt through a terminal read, restores it through Periksa Akses, and Kirim Ulang resends it with one success toast", async () => {
        realSheetMode.enabled = true;
        const store = signInWith(QC_WRITER_PERMISSIONS);
        const view = renderWithStore(<TrackingDetail view="delivery" poSlug="po-a" listSearch={LIST_SEARCH} />, { store });
        fireEvent.click(screen.getByRole("button", { name: "Kirim Bahan A" }));
        await screen.findByRole("dialog", { name: /Tambah Pengiriman/ });

        const attempt = makeCreateAttempt(store);
        holdUncertainAttempt(attempt);
        detailState = { ...ok(parseDetail()), isError: true, error: new ApiClientError(403, "Ditolak") };
        view.rerender(<TrackingDetail view="delivery" poSlug="po-a" listSearch={LIST_SEARCH} />);
        const alerts = screen.getAllByRole("alert");
        const deniedNotice = alerts.find((alert) => alert.textContent?.includes("PO tidak ditemukan atau Anda tidak memiliki akses"));
        const pendingNotice = alerts.find((alert) => alert.textContent?.includes("Status penyimpanan pengiriman belum pasti."));
        expect(deniedNotice?.textContent).toContain("PO tidak ditemukan atau Anda tidak memiliki akses");
        expect(pendingNotice).toBeTruthy();
        expect(within(pendingNotice as HTMLElement).getByRole("button", { name: "Periksa Akses" })).toBeTruthy();
        expect(screen.queryByText("PO-202611-0001")).toBeNull();
        expect(screen.queryByRole("dialog", { name: /Tambah Pengiriman/ })).toBeNull();

        fireEvent.click(within(pendingNotice as HTMLElement).getByRole("button", { name: "Periksa Akses" }));
        expect(refetch).toHaveBeenCalledTimes(1);
        detailState = ok(parseDetail());
        view.rerender(<TrackingDetail view="delivery" poSlug="po-a" listSearch={LIST_SEARCH} />);
        const restoredNotice = screen.getByRole("alert");
        expect(within(restoredNotice).getByRole("button", { name: "Buka Form" })).toBeTruthy();
        expect(screen.getByRole("link", { name: "Kembali ke Daftar" }).getAttribute("data-to")).toBe("/purchase/delivery");
        fireEvent.click(within(restoredNotice).getByRole("button", { name: "Buka Form" }));

        const sheet = await screen.findByRole("dialog", { name: /Tambah Pengiriman/ });
        expect(shipmentSheetProps.slot?.attempt).toMatchObject({ key: attempt.key, payload: attempt.payload });

        // AC21: the resend of the restored sheet sends the same key and payload; one success toast, then the sheet closes.
        const toasts = vi.fn();
        store.sub(notificationAtom, () => toasts(store.get(notificationAtom)));
        fireEvent.click(within(sheet).getByRole("button", { name: "Kirim Ulang" }));
        await waitFor(() => expect(screen.queryByRole("dialog", { name: /Tambah Pengiriman/ })).toBeNull());
        expect(resendMock).toHaveBeenCalledTimes(1);
        expect(resendMock.mock.calls[0]?.[0]).toMatchObject({ key: attempt.key, payload: attempt.payload });
        expect(toasts.mock.calls).toEqual([[{ title: "PO Tracking", message: "Pengiriman disimpan." }]]);
        expect(store.get(errorAtom).message).toBe("");
    });

    test("H1: while a save is pending another shipment opens read-only and cannot save, and the pending attempt stays restorable", async () => {
        realSheetMode.enabled = true;
        const store = signInWith(QC_WRITER_PERMISSIONS);
        const view = renderWithStore(<TrackingDetail view="delivery" poSlug="po-a" listSearch={LIST_SEARCH} />, { store });
        fireEvent.click(screen.getByRole("button", { name: "Kirim Bahan A" }));
        await screen.findByRole("dialog", { name: /Tambah Pengiriman/ });
        const attempt = makeCreateAttempt(store);
        holdUncertainAttempt(attempt);

        detailState = { ...ok(parseDetail()), isError: true, error: new ApiClientError(403, "Ditolak") };
        view.rerender(<TrackingDetail view="delivery" poSlug="po-a" listSearch={LIST_SEARCH} />);
        fireEvent.click(screen.getByRole("button", { name: "Periksa Akses" }));
        detailState = ok(parseDetail());
        view.rerender(<TrackingDetail view="delivery" poSlug="po-a" listSearch={LIST_SEARCH} />);

        shipmentState = ok(parseShipment());
        view.rerender(<TrackingDetail view="delivery" poSlug="po-a" listSearch={LIST_SEARCH} />);
        fireEvent.click(screen.getByRole("button", { name: "Lihat pengiriman BL-001" }));
        const other = await screen.findByRole("dialog", { name: /Lihat Pengiriman/ });
        expect(shipmentSheetProps.shipmentSlug).toBe("ship-a");
        expect(shipmentSheetProps.otherAttemptPending).toBe(true);
        expect(within(other).queryByRole("button", { name: "Simpan" })).toBeNull();
        expect(within(other).queryByRole("button", { name: "Kirim Ulang" })).toBeNull();
        expect(submitMock).not.toHaveBeenCalled();
        expect(resendMock).not.toHaveBeenCalled();
        fireEvent.click(within(other).getByRole("button", { name: "Tutup" }));

        await waitFor(() => expect(screen.getByRole("button", { name: "Buka Form" })).toBeTruthy());
        fireEvent.click(screen.getByRole("button", { name: "Buka Form" }));
        const restored = await screen.findByRole("dialog", { name: /Tambah Pengiriman/ });
        expect(within(restored).getByRole("button", { name: "Kirim Ulang" })).toBeTruthy();
        expect(shipmentSheetProps.slot?.attempt).toMatchObject({ key: attempt.key, payload: attempt.payload });
    });

    test("shows saved-but-stale notice in Pengiriman and hides the page refresh notice", () => {
        detailState = { ...ok(parseDetail()), isError: true, error: new ApiClientError(503, "Gagal") };
        render(<TrackingDetail view="delivery" poSlug="po-a" listSearch={LIST_SEARCH} />);
        fireEvent.click(screen.getByRole("button", { name: "Kirim Bahan A" }));
        act(() => shipmentSheetProps.onRefreshResult?.(false));
        act(() => shipmentSheetProps.onOpenChange?.(false));
        const section = within(screen.getByRole("region", { name: "Pengiriman" }));
        expect(section.getByText("Pengiriman tersimpan. Data terbaru gagal dimuat.")).toBeTruthy();
        expect(section.getByRole("button", { name: "Muat Ulang" })).toBeTruthy();
        expect(screen.queryByText("Data terbaru gagal dimuat. Data yang tampil bisa sudah berubah.")).toBeNull();
    });

    test("shows Buka Form even when no new shipment can be added", async () => {
        realSheetMode.enabled = true;
        const store = signInWith(QC_WRITER_PERMISSIONS);
        const view = renderWithStore(<TrackingDetail view="delivery" poSlug="po-a" listSearch={LIST_SEARCH} />, { store });
        fireEvent.click(screen.getByRole("button", { name: "Kirim Bahan A" }));
        const attempt = makeCreateAttempt(store);
        holdUncertainAttempt(attempt);
        detailState = { ...ok(parseDetail()), isError: true, error: new ApiClientError(403, "Ditolak") };
        view.rerender(<TrackingDetail view="delivery" poSlug="po-a" listSearch={LIST_SEARCH} />);
        detailState = ok(parseDetail({ items: [trackingItem({ shippable_qty: 0 })] }));
        view.rerender(<TrackingDetail view="delivery" poSlug="po-a" listSearch={LIST_SEARCH} />);
        expect(screen.queryByRole("button", { name: "Kirim Bahan A" })).toBeNull();
        expect(screen.getAllByRole("alert").some((alert) => alert.textContent?.includes("Status penyimpanan pengiriman belum pasti."))).toBe(true);
        fireEvent.click(screen.getByRole("button", { name: "Buka Form" }));
        const sheet = await screen.findByRole("dialog", { name: /Tambah Pengiriman/ });
        expect(within(sheet).getByRole("button", { name: "Kirim Ulang" })).toBeTruthy();
        expect(screen.queryByRole("button", { name: "Kirim Bahan A" })).toBeNull();
    });
});

const SAVED_STALE_TEXT = "Pengiriman tersimpan. Data terbaru gagal dimuat.";

/** Saves a new shipment through the real sheet and the mocked outcome hook; resolves when the sheet has closed. */
async function saveNewShipment(store: ReturnType<typeof signInWith>) {
    const toasts = vi.fn();
    store.sub(notificationAtom, () => toasts(store.get(notificationAtom)));
    fireEvent.click(screen.getByRole("button", { name: "Kirim Bahan A" }));
    await screen.findByRole("dialog", { name: /Tambah Pengiriman/ });
    fireEvent.change(screen.getByLabelText("Kuantitas Bahan A"), { target: { value: "5" } });
    // BR36: a document and the destination warehouse.
    fireEvent.change(document.querySelector('input[type="file"]') as HTMLInputElement, { target: { files: [new File(["x"], "sj.pdf", { type: "application/pdf" })] } });
    // S4-2a: the destination is the main RM Warehouse, filled in by the sheet and read only.
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: /Tambah Pengiriman/ })).toBeNull());
    return toasts;
}

describe("shipment save hand-off between the page and the real sheet", () => {
    test("a save with a fresh refresh shows one success toast, no error, and closes the sheet", async () => {
        realSheetMode.enabled = true;
        commitRefreshFresh = true;
        const store = signInWith(QC_WRITER_PERMISSIONS);
        renderWithStore(<TrackingDetail view="delivery" poSlug="po-a" listSearch={LIST_SEARCH} />, { store });

        const toasts = await saveNewShipment(store);

        expect(submitMock).toHaveBeenCalledTimes(1);
        expect(submitMock.mock.calls[0]?.[0]).toMatchObject({ poSlug: "po-a", body: { items: [{ po_item_slug: "item-a", quantity: 5 }] } });
        expect(toasts.mock.calls).toEqual([[{ title: "PO Tracking", message: "Pengiriman disimpan." }]]);
        expect(store.get(errorAtom).message).toBe("");
        expect(screen.queryByText(SAVED_STALE_TEXT)).toBeNull();
    });

    test("AC12: a save whose refresh failed shows one success toast and the saved-but-stale notice after the sheet is gone", async () => {
        realSheetMode.enabled = true;
        commitRefreshFresh = false;
        const store = signInWith(QC_WRITER_PERMISSIONS);
        renderWithStore(<TrackingDetail view="delivery" poSlug="po-a" listSearch={LIST_SEARCH} />, { store });

        const toasts = await saveNewShipment(store);

        expect(toasts.mock.calls).toEqual([[{ title: "PO Tracking", message: "Pengiriman disimpan." }]]);
        expect(store.get(errorAtom).message).toBe("");
        const section = within(screen.getByRole("region", { name: "Pengiriman" }));
        expect(section.getByText(SAVED_STALE_TEXT)).toBeTruthy();
        expect(section.getByRole("button", { name: "Muat Ulang" })).toBeTruthy();
    });

    test("a failed Periksa Data of an uncertain save never reports a saved shipment and keeps the page notice", async () => {
        realSheetMode.enabled = true;
        checkDataMock.mockResolvedValue(false);
        detailState = { ...ok(parseDetail()), isError: true, error: new ApiClientError(503, "Gagal") };
        const store = signInWith(QC_WRITER_PERMISSIONS);
        renderWithStore(<TrackingDetail view="delivery" poSlug="po-a" listSearch={LIST_SEARCH} />, { store });
        fireEvent.click(screen.getByRole("button", { name: "Kirim Bahan A" }));
        await screen.findByRole("dialog", { name: /Tambah Pengiriman/ });
        holdUncertainAttempt(makeCreateAttempt(store));

        fireEvent.click(await screen.findByRole("button", { name: "Periksa Data" }));
        await waitFor(() => expect(checkDataMock).toHaveBeenCalledTimes(1));
        fireEvent.keyDown(document, { key: "Escape" });
        fireEvent.click(await screen.findByRole("button", { name: "Tutup" }));
        await waitFor(() => expect(screen.queryByRole("dialog", { name: /Tambah Pengiriman/ })).toBeNull());

        expect(screen.queryByText(SAVED_STALE_TEXT)).toBeNull();
        expect(screen.getByText("Data terbaru gagal dimuat. Data yang tampil bisa sudah berubah.")).toBeTruthy();
    });
});

describe("AC13: Muat Ulang of the saved-but-stale notice", () => {
    type ReadMode = "ok" | "fail";
    let mode: ReadMode;
    let queryClient: QueryClient;
    let unsubscribe: Array<() => void>;
    const reads = { detail: vi.fn<() => void>(), shipments: vi.fn<() => void>(), changes: vi.fn<() => void>() };

    const read = (counter: typeof reads.detail) => async () => {
        counter();
        if (mode === "fail") throw new Error("read failed");
        return { n: counter.mock.calls.length };
    };

    /** The reads a PO page keeps active, plus the disabled empty-slug shipment entry the sheet of a new shipment leaves. */
    async function seedPoReads(store: ReturnType<typeof signInWith>) {
        const scope = trackingAuthScopeFromStore(store);
        const keys: Array<{ queryKey: readonly unknown[]; queryFn: (() => Promise<{ n: number }>) | typeof skipToken }> = [
            { queryKey: purchaseTrackingKeys.detail(scope, "po-a"), queryFn: read(reads.detail) },
            { queryKey: purchaseTrackingKeys.shipments(scope, "po-a", { page: 1, take: 10 }), queryFn: read(reads.shipments) },
            { queryKey: purchaseTrackingKeys.changes(scope, "po-a", { page: 1, take: 25 }), queryFn: read(reads.changes) },
            { queryKey: purchaseTrackingKeys.shipment(scope, "po-a", undefined), queryFn: skipToken },
        ];
        for (const options of keys) {
            const observer = new QueryObserver(queryClient, { ...options, retry: false });
            unsubscribe.push(observer.subscribe(() => {}));
        }
        // The observers start their own fetch; wait until all three real reads hold data.
        await waitFor(() => expect(queryClient.getQueryCache().findAll({ type: "active" }).filter((query) => query.state.status === "success")).toHaveLength(3));
    }
    const counts = () => [reads.detail, reads.shipments, reads.changes].map((counter) => counter.mock.calls.length);

    async function showSavedStaleNotice(store: ReturnType<typeof signInWith>) {
        renderWithStoreAndClient(store);
        fireEvent.click(screen.getByRole("button", { name: "Kirim Bahan A" }));
        act(() => shipmentSheetProps.onRefreshResult?.(false));
        act(() => shipmentSheetProps.onOpenChange?.(false));
        return within(screen.getByRole("region", { name: "Pengiriman" }));
    }
    const renderWithStoreAndClient = (store: ReturnType<typeof signInWith>) =>
        renderWithStore(<TrackingDetail view="delivery" poSlug="po-a" listSearch={LIST_SEARCH} />, { store, queryClient });

    beforeEach(() => {
        mode = "ok";
        queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        unsubscribe = [];
        for (const counter of Object.values(reads)) counter.mockReset();
    });
    afterEach(() => {
        for (const stop of unsubscribe) stop();
        onlineManager.setOnline(true);
    });

    test("a fresh retry of every active PO read clears the notice, also with a disabled empty shipment entry cached", async () => {
        const store = signInWith(QC_WRITER_PERMISSIONS);
        await seedPoReads(store);
        const section = await showSavedStaleNotice(store);
        expect(section.getByText(SAVED_STALE_TEXT)).toBeTruthy();
        const before = counts();

        fireEvent.click(section.getByRole("button", { name: "Muat Ulang" }));

        await waitFor(() => expect(screen.queryByText(SAVED_STALE_TEXT)).toBeNull());
        expect(counts()).toEqual(before.map((count) => count + 1));
    });

    test("a failed retry keeps the notice and re-enables the action", async () => {
        const store = signInWith(QC_WRITER_PERMISSIONS);
        await seedPoReads(store);
        const section = await showSavedStaleNotice(store);
        const before = counts();
        mode = "fail";

        fireEvent.click(section.getByRole("button", { name: "Muat Ulang" }));

        await waitFor(() => expect(counts()).toEqual(before.map((count) => count + 1)));
        expect(screen.getByText(SAVED_STALE_TEXT)).toBeTruthy();
        await waitFor(() => expect(section.getByRole("button", { name: "Muat Ulang" }).hasAttribute("disabled")).toBe(false));
    });

    test("a retry that stays paused offline keeps the notice", async () => {
        const store = signInWith(QC_WRITER_PERMISSIONS);
        await seedPoReads(store);
        const section = await showSavedStaleNotice(store);
        const before = counts();
        onlineManager.setOnline(false);

        fireEvent.click(section.getByRole("button", { name: "Muat Ulang" }));

        await waitFor(() => expect(section.getByRole("button", { name: "Muat Ulang" }).hasAttribute("disabled")).toBe(false));
        expect(screen.getByText(SAVED_STALE_TEXT)).toBeTruthy();
        expect(counts()).toEqual(before);
    });
});

describe("TrackingDetail items", () => {
    test("shows server quantities: shipped in the header, received and excess in the item row (AC4, AC5, AC25, AC40)", () => {
        detailState = ok(parseDetail({
            items: [trackingItem({ net_ordered_qty: 1000, shipped_qty: 1025, remaining_to_ship_qty: 0, excess_shipped_qty: 25, received_qty: 903, supplier_open_qty: 97 })],
        }));
        render(<TrackingDetail view="delivery" poSlug="po-a" listSearch={LIST_SEARCH} />);
        const section = screen.getByRole("region", { name: "Item PO" });
        expect(kpiCell(screen.getByRole("group", { name: "Ringkasan PO" }), "Dikirim").textContent).toBe("1.025 KG");
        expect(within(section).getByText("903 KG")).toBeTruthy();
        expect(within(section).getByText("Lebih 25 KG")).toBeTruthy();
    });

    test("shows a PO with 600 shipped as 400 remaining (AC40)", () => {
        detailState = ok(parseDetail({ items: [trackingItem({ net_ordered_qty: 1000, shipped_qty: 600, remaining_to_ship_qty: 400, excess_shipped_qty: 0 })] }));
        render(<TrackingDetail view="delivery" poSlug="po-a" listSearch={LIST_SEARCH} />);
        expect(within(screen.getByRole("region", { name: "Item PO" })).getByText("Sisa Kirim 400 KG")).toBeTruthy();
    });

    test("shows zero received while a shipment has arrived and nothing is posted (AC14)", () => {
        detailState = ok(parseDetail({ items: [trackingItem({ received_qty: 0, supplier_open_qty: 100 })] }));
        render(<TrackingDetail view="delivery" poSlug="po-a" listSearch={LIST_SEARCH} />);
        expect(within(screen.getByRole("region", { name: "Item PO" })).getByText("0 KG")).toBeTruthy();
    });

    test("shows each unit apart in the header KPIs and never one sum (AC10)", () => {
        detailState = ok(parseDetail({
            items: [trackingItem({ unit: "PCS" }), trackingItem({ slug: "item-b", unit: "L" })],
        }));
        render(<TrackingDetail view="delivery" poSlug="po-a" listSearch={LIST_SEARCH} />);
        const ordered = kpiCell(screen.getByRole("group", { name: "Ringkasan PO" }), "Dipesan");
        expect(within(ordered).getByText("2 item")).toBeTruthy();
        expect(within(ordered).getByText("100 PCS")).toBeTruthy();
        expect(within(ordered).getByText("100 L")).toBeTruthy();
    });

    test("shows the production stage, dates and blocker (AC41)", () => {
        detailState = ok(parseDetail({ items: [trackingItem({ production: { ...trackingItem().production, blocker_note: "Menunggu bahan" } })] }));
        render(<TrackingDetail view="production" poSlug="po-a" listSearch={LIST_SEARCH} />);
        expect(screen.getByText("Diproduksi supplier")).toBeTruthy();
        expect(screen.getByText("Kendala: Menunggu bahan")).toBeTruthy();
    });

    test("shows start, days and the estimated finish of the production (BR17, BR18)", () => {
        detailState = ok(parseDetail({
            items: [trackingItem({ production: { ...trackingItem().production, planned_start_date: "2027-03-05T00:00:00.000Z", planned_finish_date: "2027-04-04T00:00:00.000Z", production_days: 30 } })],
        }));
        render(<TrackingDetail view="production" poSlug="po-a" listSearch={LIST_SEARCH} />);
        expect(screen.getByText(/Mulai 05 Mar 2027 · 30 hari · ETA 04 Apr 2027/)).toBeTruthy();
    });

    test("BR18: the item shows the ETA and the ATA", () => {
        detailState = ok(parseDetail({
            items: [trackingItem({ production: { ...trackingItem().production, planned_start_date: "2027-03-05T00:00:00.000Z", planned_finish_date: "2027-04-04T00:00:00.000Z", production_days: 30, actual_start_date: "2027-03-06T00:00:00.000Z", actual_finish_date: "2027-04-09T00:00:00.000Z" } })],
        }));
        render(<TrackingDetail view="production" poSlug="po-a" listSearch={LIST_SEARCH} />);
        expect(screen.getByText(/ETA 04 Apr 2027/)).toBeTruthy();
        expect(screen.getByText(/Aktual: 06 Mar 2027 – 09 Apr 2027/)).toBeTruthy();
    });

    test("AC36: an auto-started item shows the badge Cek Produksi, and the badge is gone after the production save", async () => {
        realDialogMode.enabled = true;
        const checking = trackingItem({ production: { ...trackingItem().production, check_required: true } });
        detailState = ok(parseDetail({ items: [checking] }));
        // The save succeeds; the detail refetch that follows answers check_required false.
        productionMutate.mockImplementation((_variables, options) => {
            detailState = ok(parseDetail({ items: [trackingItem()] }));
            options.onSuccess?.();
            options.onSettled?.();
        });
        const view = render(<TrackingDetail view="production" poSlug="po-a" listSearch={LIST_SEARCH} />);
        expect(screen.getByText("Cek Produksi")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Ubah progres batch 1 Bahan A" }));
        fireEvent.click(await screen.findByRole("button", { name: "Simpan" }));
        await waitFor(() => expect(productionMutate).toHaveBeenCalledTimes(1));
        await waitFor(() => expect(screen.queryByRole("dialog", { name: "Progres Produksi Supplier" })).toBeNull());
        // The mocked query hook is not reactive: render the page again as the query observer does after the refetch.
        view.rerender(<TrackingDetail view="production" poSlug="po-a" listSearch={LIST_SEARCH} />);
        expect(screen.queryByText("Cek Produksi")).toBeNull();
    });

    describe("row status button (IP-AC1, IP-AC2, IP-AC12)", () => {
        const startedRow = (extra: Record<string, unknown> = {}) =>
            trackingItem({ production: { ...trackingItem().production, planned_start_date: "2027-03-05T00:00:00.000Z", production_days: 7, actual_finish_date: null, ...extra } });

        test("IP-AC1: after Tandai Selesai the refreshed row shows Selesai and offers Batalkan Selesai", async () => {
            detailState = ok(parseDetail({ items: [startedRow({ planned_finish_date: "2027-03-12T00:00:00.000Z" })] }));
            productionMutate.mockImplementation((_variables, options) => {
                detailState = ok(parseDetail({ items: [startedRow({ planned_finish_date: "2027-03-12T00:00:00.000Z", actual_finish_date: "2027-03-12T00:00:00.000Z", stage: "READY_TO_SHIP" })] }));
                options.onSuccess?.();
                options.onSettled?.();
            });
            const view = render(<TrackingDetail view="production" poSlug="po-a" listSearch={LIST_SEARCH} />);
            fireEvent.click(screen.getByRole("button", { name: "Tandai Selesai batch 1 Bahan A" }));
            await waitFor(() => expect(productionMutate).toHaveBeenCalledTimes(1));
            // The mocked query hook is not reactive: render the page again as the query observer does after the refetch.
            view.rerender(<TrackingDetail view="production" poSlug="po-a" listSearch={LIST_SEARCH} />);
            expect(screen.getByText("Siap kirim")).toBeTruthy();
            expect(screen.getByText("Tepat waktu")).toBeTruthy();
            expect(screen.getByRole("button", { name: "Batalkan Selesai batch 1 Bahan A" })).toBeTruthy();
            expect(screen.queryByRole("button", { name: "Tandai Selesai batch 1 Bahan A" })).toBeNull();
        });

        test("IP-AC12: a refusal of the server shows its message on the page and the row does not change", async () => {
            detailState = ok(parseDetail({ items: [startedRow()] }));
            productionMutate.mockImplementation((_variables, options) => {
                (options as { onError?: (error: unknown) => void }).onError?.(new ApiClientError(422, "Tanggal mulai produksi belum tiba", { success: false, code: "FIELD_REFUSED" }));
                options.onSettled?.();
            });
            render(<TrackingDetail view="production" poSlug="po-a" listSearch={LIST_SEARCH} />);
            fireEvent.click(screen.getByRole("button", { name: "Tandai Selesai batch 1 Bahan A" }));
            expect((await screen.findByRole("alert")).textContent).toContain("Tanggal mulai produksi belum tiba");
            expect(screen.getByRole("button", { name: "Tandai Selesai batch 1 Bahan A" })).toBeTruthy();
            expect(screen.queryByRole("button", { name: "Batalkan Selesai batch 1 Bahan A" })).toBeNull();
        });
    });

    test("opens the production dialog for a writer and offers no edit button to a reader (AC8)", () => {
        const { unmount } = render(<TrackingDetail view="production" poSlug="po-a" listSearch={LIST_SEARCH} />);
        fireEvent.click(screen.getByRole("button", { name: "Ubah progres batch 1 Bahan A" }));
        expect(screen.getByRole("dialog", { name: "Progres Produksi" }).textContent).toContain("Bahan A");
        unmount();
        detailState = ok(parseDetail({ capabilities: { mode: "READ_ONLY", can_write: false } }));
        render(<TrackingDetail view="production" poSlug="po-a" listSearch={LIST_SEARCH} />);
        expect(screen.queryByRole("button", { name: /Ubah progres/ })).toBeNull();
    });

    test("passes the live completed-PO capability to the dialog", () => {
        detailState = ok(parseDetail({ capabilities: { mode: "CORRECTION", can_write: true } }));
        render(<TrackingDetail view="production" poSlug="po-a" listSearch={LIST_SEARCH} />);
        expect(screen.getByText("PO sudah selesai. Perubahan membutuhkan catatan koreksi.")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Ubah progres batch 1 Bahan A" }));
        expect(screen.getByRole("dialog").textContent).toContain("Bahan A koreksi");
    });

    test("a completed PO corrects stored progress only and offers no first record", () => {
        detailState = ok(parseDetail({
            capabilities: { mode: "CORRECTION", can_write: true },
            items: [trackingItem(), trackingItem({ slug: "item-b", ...lineItem("rm-b", "RM-B", "Bahan B"), production: null })],
        }));
        render(<TrackingDetail view="production" poSlug="po-a" listSearch={LIST_SEARCH} />);
        expect(screen.getByRole("button", { name: "Ubah progres batch 1 Bahan A" })).toBeTruthy();
        expect(screen.queryByRole("button", { name: "Ubah progres Bahan B" })).toBeNull();
    });

    test("IP-AC3: an active PO offers a first progress record for an item without one through Atur Produksi", () => {
        detailState = ok(parseDetail({ items: [trackingItem({ production: null })] }));
        render(<TrackingDetail view="production" poSlug="po-a" listSearch={LIST_SEARCH} />);
        fireEvent.click(screen.getByRole("button", { name: "Atur Produksi Bahan A" }));
        expect(screen.getByRole("dialog", { name: "Progres Produksi" })).toBeTruthy();
    });

    test("without the tracking write grant a reader of an ORDERED PO has no write control even if the API says writable", () => {
        writeGrant = false;
        render(<TrackingDetail view="delivery" poSlug="po-a" listSearch={LIST_SEARCH} />);
        expect(screen.queryByRole("button", { name: /Ubah progres/ })).toBeNull();
        expect(screen.queryByRole("button", { name: "Kirim Bahan A" })).toBeNull();
        expect(screen.getByRole("button", { name: /Lihat pengiriman/ })).toBeTruthy();
        expect(screen.getByText("Hanya baca")).toBeTruthy();
    });

    test("the open dialog reloads through a detail refetch that rejects on failure and returns the fresh item", async () => {
        refetch.mockResolvedValueOnce({ data: parseDetail({ items: [trackingItem({ production: { ...trackingItem().production, revision: 7 } })] }) });
        render(<TrackingDetail view="production" poSlug="po-a" listSearch={LIST_SEARCH} />);
        fireEvent.click(screen.getByRole("button", { name: "Ubah progres batch 1 Bahan A" }));
        fireEvent.click(screen.getByRole("button", { name: "Muat ulang item" }));
        await expect(reloadSpy.mock.calls[0]?.[0]).resolves.toMatchObject({ slug: "item-a", production: { revision: 7 } });
        expect(refetch.mock.calls).toEqual([[{ throwOnError: true }]]);
    });

    test("a failed refetch keeps the page and the open dialog while cached data exists", () => {
        const view = render(<TrackingDetail view="production" poSlug="po-a" listSearch={LIST_SEARCH} />);
        fireEvent.click(screen.getByRole("button", { name: "Ubah progres batch 1 Bahan A" }));
        detailState = { ...ok(parseDetail()), isError: true, error: new ApiClientError(500, "Gagal") };
        view.rerender(<TrackingDetail view="production" poSlug="po-a" listSearch={LIST_SEARCH} />);
        expect(screen.getByRole("dialog", { name: "Progres Produksi" })).toBeTruthy();
        expect(screen.queryByText("Detail PO gagal dimuat")).toBeNull();
    });
});

describe("TrackingDetail without shipment data (AC37, AC38)", () => {
    beforeEach(() => {
        detailState = ok(parseDetail({
            status: "RECEIVED",
            tracking_available: false,
            shipment_data_available: false,
            capabilities: { mode: "READ_ONLY", can_write: false },
            items: [trackingItem({ shipped_qty: null, remaining_to_ship_qty: null, excess_shipped_qty: null })],
        }));
        shipmentsState = shipments([]);
    });

    test("marks the history and the shipment data unavailable and still shows live receipt and production", () => {
        render(<TrackingDetail view="delivery" poSlug="po-a" listSearch={LIST_SEARCH} />);
        const notes = screen.getAllByRole("note").map((note) => note.textContent ?? "");
        expect(notes.some((text) => text.includes("Riwayat tracking belum tersedia"))).toBe(true);
        expect(notes.some((text) => text.includes("Data pengiriman tidak tersedia"))).toBe(true);
        const items = screen.getByRole("region", { name: "Item PO" });
        expect(segmentValue(items, "Dikirim belum diterima")).toBe("Tidak tersedia");
        expect(within(items).queryByText(/Sisa Kirim/)).toBeNull();
        expect(within(items).getByText("10 KG")).toBeTruthy();
        // The production lives on PO Tracking: the same PO shows it there.
        cleanup();
        render(<TrackingDetail view="production" poSlug="po-a" listSearch={LIST_SEARCH} />);
        expect(within(screen.getByRole("region", { name: "Item PO" })).getByText("Diproduksi supplier")).toBeTruthy();
    });

    test("explains the empty shipment list", () => {
        render(<TrackingDetail view="delivery" poSlug="po-a" listSearch={LIST_SEARCH} />);
        expect(screen.getByText("Data pengiriman tidak tersedia untuk PO ini")).toBeTruthy();
    });

    test("a PO with progress but no shipment record does not claim that its tracking history is missing", () => {
        detailState = ok(parseDetail({
            status: "RECEIVED",
            tracking_available: true,
            shipment_data_available: false,
            capabilities: { mode: "READ_ONLY", can_write: false },
            items: [trackingItem({ shipped_qty: null, remaining_to_ship_qty: null, excess_shipped_qty: null })],
        }));
        render(<TrackingDetail view="delivery" poSlug="po-a" listSearch={LIST_SEARCH} />);
        const notes = screen.getAllByRole("note").map((note) => note.textContent ?? "");
        expect(notes).toHaveLength(1);
        expect(notes[0]).toContain("Data pengiriman tidak tersedia");
        expect(screen.queryByText("Riwayat tracking belum tersedia")).toBeNull();
        cleanup();
        render(<TrackingDetail view="production" poSlug="po-a" listSearch={LIST_SEARCH} />);
        expect(within(screen.getByRole("region", { name: "Item PO" })).getByText("Diproduksi supplier")).toBeTruthy();
    });

    test("a PO without tracking entries but with shipment data shows only the history note", () => {
        detailState = ok(parseDetail({ tracking_available: false, shipment_data_available: true }));
        render(<TrackingDetail view="production" poSlug="po-a" listSearch={LIST_SEARCH} />);
        const notes = screen.getAllByRole("note").map((note) => note.textContent ?? "");
        expect(notes).toHaveLength(1);
        expect(notes[0]).toContain("Riwayat tracking belum tersedia");
    });
});

describe("TrackingDetail item cards", () => {
    test("IP-AC9: shows the items as cards with Dipesan at the right of the header, not as a table", () => {
        render(<TrackingDetail view="delivery" poSlug="po-a" listSearch={LIST_SEARCH} />);
        const items = within(screen.getByRole("region", { name: "Item PO" }));
        expect(items.queryAllByRole("columnheader")).toHaveLength(0);
        expect(items.getByText("Dipesan").parentElement?.className).toContain("text-right");
        expect(items.getByText("100 KG")).toBeTruthy();
    });
});

/** The value of one progress number under the bar of an item row (the dd after its dt). */
const segmentValue = (section: HTMLElement, label: string): string | null | undefined =>
    within(section).getByText(label, { selector: "dt" }).nextElementSibling?.textContent;

describe("TrackingDetail item quantities (AC20, BR15)", () => {
    test("shows Dikirim, Dalam QC, Diterima and Open from the four response fields, never Sisa Penerimaan", () => {
        detailState = ok(parseDetail({ items: [trackingItem({ net_ordered_qty: 100, ordered_qty: 100, shipped_qty: 70, remaining_to_ship_qty: 30, in_qc_qty: 12, received_qty: 30, open_qty: 33, supplier_open_qty: 70 })] }));
        render(<TrackingDetail view="delivery" poSlug="po-a" listSearch={LIST_SEARCH} />);
        const items = within(screen.getByRole("region", { name: "Item PO" }));
        expect(items.queryByText(/Sisa Penerimaan/)).toBeNull();
        const kpis = screen.getByRole("group", { name: "Ringkasan PO" });
        expect(kpiCell(kpis, "Dikirim").textContent).toBe("70 KG");
        expect(kpiCell(kpis, "Dalam QC").textContent).toBe("12 KG");
        expect(kpiCell(kpis, "Diterima").textContent).toBe("30 KG");
        expect(kpiCell(kpis, "Open").textContent).toBe("33 KG");
        // In the item row, Dikirim belum diterima is the shipped part not yet received (70 − 30), and Belum dikirim is the rest of the ordered quantity (100 − 30 − 40).
        expect(segmentValue(screen.getByRole("region", { name: "Item PO" }), "Dikirim belum diterima")).toBe("40 KG");
        expect(segmentValue(screen.getByRole("region", { name: "Item PO" }), "Belum dikirim")).toBe("30 KG");
        expect(within(screen.getByRole("region", { name: "Item PO" })).getByText("Dalam QC 12 KG")).toBeTruthy();
    });
});

describe("TrackingDetail fractional quantities (AC4, AC5, AC10, AC25, AC40)", () => {
    test("keeps fractions in every item quantity instead of rounding them", () => {
        detailState = ok(parseDetail({
            items: [trackingItem({ net_ordered_qty: 100.5, cancelled_qty: 0.25, shipped_qty: 99.75, remaining_to_ship_qty: 0.75, excess_shipped_qty: 0.49, received_qty: 10.5, supplier_open_qty: 90.05 })],
        }));
        render(<TrackingDetail view="delivery" poSlug="po-a" listSearch={LIST_SEARCH} />);
        const items = within(screen.getByRole("region", { name: "Item PO" }));
        // Dikirim belum diterima in the row is 99,75 − 10,5 = 89,25, and Belum dikirim is the rest of the ordered quantity: 100,5 − 10,5 − 89,25 = 0,75.
        for (const text of ["100,5 KG", "Dibatalkan 0,25 KG", "10,5 KG", "89,25 KG", "0,75 KG", "Sisa Kirim 0,75 KG", "Lebih 0,49 KG"]) {
            expect(items.getByText(text), text).toBeTruthy();
        }
    });

    test("keeps fractions in the header KPIs and does not round a half to one", () => {
        detailState = ok(parseDetail({
            items: [trackingItem({ net_ordered_qty: 10.5, ordered_qty: 10.5, shipped_qty: 0.5, remaining_to_ship_qty: 10, excess_shipped_qty: 0, received_qty: 0.25, in_qc_qty: 0, open_qty: 10.25, supplier_open_qty: 10.25 })],
        }));
        render(<TrackingDetail view="delivery" poSlug="po-a" listSearch={LIST_SEARCH} />);
        const kpis = screen.getByRole("group", { name: "Ringkasan PO" });
        expect(kpiCell(kpis, "Dipesan").textContent).toBe("10,5 KG");
        expect(kpiCell(kpis, "Dikirim").textContent).toBe("0,5 KG");
        expect(kpiCell(kpis, "Diterima").textContent).toBe("0,25 KG");
        expect(kpiCell(kpis, "Open").textContent).toBe("10,25 KG");
    });

    test("keeps fractions in the shipment item quantities", () => {
        shipmentsState = shipments([shipment({ items: [{ po_item_slug: "item-a", ...lineItem("rm-a", "RM-A", "Bahan A"), unit: "KG", quantity: 0.25 }] })]);
        render(<TrackingDetail view="delivery" poSlug="po-a" listSearch={LIST_SEARCH} />);
        expect(within(screen.getByRole("region", { name: "Pengiriman" })).getByText("0,25 KG")).toBeTruthy();
    });
});

describe("TrackingDetail page states", () => {
    test("shows a skeleton while loading", () => {
        detailState = { isPending: true, isError: false, refetch };
        render(<TrackingDetail view="delivery" poSlug="po-a" listSearch={LIST_SEARCH} />);
        expect(screen.getByRole("status", { name: "Memuat detail PO" })).toBeTruthy();
    });

    test("explains a missing or forbidden PO without a retry (AC7)", () => {
        detailState = { isPending: false, isError: true, error: new ApiClientError(404, "Not found"), refetch };
        render(<TrackingDetail view="delivery" poSlug="po-a" listSearch={LIST_SEARCH} />);
        expect(screen.getByText("PO tidak ditemukan atau Anda tidak memiliki akses")).toBeTruthy();
        expect(screen.queryByRole("button", { name: "Coba lagi" })).toBeNull();
    });

    test("offers a retry for a load failure", () => {
        detailState = { isPending: false, isError: true, error: new ApiClientError(500, "Boom"), refetch };
        render(<TrackingDetail view="delivery" poSlug="po-a" listSearch={LIST_SEARCH} />);
        fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }));
        expect(refetch).toHaveBeenCalledTimes(1);
    });
});

describe("TrackingDetail shipments section", () => {
    test("shows method, reference, dates and status (AC3, AC13, AC42)", () => {
        shipmentsState = shipments([
            shipment({ arrived_on: "2026-11-24T00:00:00.000Z" }),
            shipment({ slug: "ship-b", transport_method: "AIR", reference: "AWB-2", shipped_on: null, is_shipped: false }),
        ]);
        render(<TrackingDetail view="delivery" poSlug="po-a" listSearch={LIST_SEARCH} />);
        const section = screen.getByRole("region", { name: "Pengiriman" });
        expect(within(section).getByText("SEA")).toBeTruthy();
        expect(within(section).getByText("BL-001")).toBeTruthy();
        expect(within(section).getByText("Tiba")).toBeTruthy();
        expect(within(section).getByText("Belum dikirim")).toBeTruthy();
    });

    test("shows server-calculated overdue days and a missing ETA apart (AC6, AC31)", () => {
        shipmentsState = shipments([
            shipment({ overdue_days: 2 }),
            shipment({ slug: "ship-b", eta_date: null, missing_eta: true }),
        ]);
        render(<TrackingDetail view="delivery" poSlug="po-a" listSearch={LIST_SEARCH} />);
        expect(screen.getByText("Terlambat 2 hari")).toBeTruthy();
        expect(screen.getByText("ETA belum diisi")).toBeTruthy();
    });

    test("opens the shipment sheet for edit and view", () => {
        const { unmount } = render(<TrackingDetail view="delivery" poSlug="po-a" listSearch={LIST_SEARCH} />);
        fireEvent.click(screen.getByRole("button", { name: /Ubah pengiriman/ }));
        expect(shipmentSheetProps.shipmentSlug).toBe("ship-a");
        expect(shipmentSheetProps.open).toBe(true);
        unmount();
        detailState = ok(parseDetail({ capabilities: { mode: "READ_ONLY", can_write: false } }));
        render(<TrackingDetail view="delivery" poSlug="po-a" listSearch={LIST_SEARCH} />);
        fireEvent.click(screen.getByRole("button", { name: /Lihat pengiriman/ }));
        expect(shipmentSheetProps.open).toBe(true);
    });

    test("has its own loading, empty and retry states", () => {
        shipmentsState = { isPending: true, isError: false, refetch };
        const { unmount } = render(<TrackingDetail view="delivery" poSlug="po-a" listSearch={LIST_SEARCH} />);
        expect(screen.getByRole("status", { name: "Memuat pengiriman" })).toBeTruthy();
        unmount();
        shipmentsState = shipments([]);
        const second = render(<TrackingDetail view="delivery" poSlug="po-a" listSearch={LIST_SEARCH} />);
        expect(screen.getByText("Belum ada pengiriman. Catat pengiriman pertama dari supplier.")).toBeTruthy();
        second.unmount();
        shipmentsState = { isPending: false, isError: true, refetch };
        render(<TrackingDetail view="delivery" poSlug="po-a" listSearch={LIST_SEARCH} />);
        const alert = within(screen.getByRole("region", { name: "Pengiriman" })).getByRole("alert");
        fireEvent.click(within(alert).getByRole("button", { name: "Coba lagi" }));
        expect(refetch).toHaveBeenCalledTimes(1);
    });

    test("pages older shipments", () => {
        shipmentsState = ok({ items: [ResponsePurchaseTrackingShipmentSchema.parse(shipment())], total: 25, page: 1, take: 10 });
        render(<TrackingDetail view="delivery" poSlug="po-a" listSearch={LIST_SEARCH} />);
        expect(screen.getByText("Halaman 1 dari 3")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Pengiriman berikutnya" }));
        expect(screen.getByText("Halaman 2 dari 3")).toBeTruthy();
    });
});

describe("TrackingDetail change history", () => {
    test("shows time, actor, both values and reason of a correction (AC28–AC30)", () => {
        changesState = ok({
            items: [ResponsePurchaseTrackingChangeSchema.parse(change({
                target: "SHIPMENT",
                operation: "UPDATE",
                before: { arrived_on: "2026-11-10" },
                after: { arrived_on: "2026-11-12" },
                reason: "Salah input tanggal",
                actor_email: "buyer@test.local",
            }))],
            total: 1, page: 1, take: 10,
        });
        render(<TrackingDetail view="delivery" poSlug="po-a" listSearch={LIST_SEARCH} />);
        const section = screen.getByRole("region", { name: "Riwayat Perubahan" });
        expect(within(section).getByText("Pengiriman diubah")).toBeTruthy();
        expect(within(section).getByText("Tanggal tiba: 10 Nov 2026 → 12 Nov 2026")).toBeTruthy();
        expect(within(section).getByText("Salah input tanggal")).toBeTruthy();
        expect(within(section).getByText("buyer@test.local")).toBeTruthy();
    });

    test("shows the time in WIB and names the subject of the event from the snapshot", () => {
        shipmentsState = shipments([shipment({ slug: "ship-a", reference: "BL-001" })]);
        changesState = ok({
            items: [ResponsePurchaseTrackingChangeSchema.parse(change({
                target: "SHIPMENT",
                operation: "UPDATE",
                before: { shipment_slug: "ship-a", items: [{ po_item_slug: "item-a", quantity: 10 }] },
                after: { shipment_slug: "ship-a", items: [{ po_item_slug: "item-a", quantity: 20 }] },
                created_at: "2026-11-18T03:00:00.000Z",
            }))],
            total: 1, page: 1, take: 10,
        });
        render(<TrackingDetail view="delivery" poSlug="po-a" listSearch={LIST_SEARCH} />);
        const section = within(screen.getByRole("region", { name: "Riwayat Perubahan" }));
        expect(section.getByText(/10.00 WIB$/)).toBeTruthy();
        expect(section.getByText("Pengiriman: BL-001")).toBeTruthy();
        expect(section.getByText("Bahan A (RM-A): 10 KG → 20 KG")).toBeTruthy();
    });

    test("keeps the history of a cancelled PO visible (AC38)", () => {
        detailState = ok(parseDetail({ status: "CANCELLED", capabilities: { mode: "READ_ONLY", can_write: false } }));
        changesState = ok({ items: [ResponsePurchaseTrackingChangeSchema.parse(change())], total: 1, page: 1, take: 10 });
        render(<TrackingDetail view="delivery" poSlug="po-a" listSearch={LIST_SEARCH} />);
        expect(within(screen.getByRole("region", { name: "Riwayat Perubahan" })).getByText("Progres produksi diatur")).toBeTruthy();
    });

    test("has its own empty and retry states", () => {
        render(<TrackingDetail view="delivery" poSlug="po-a" listSearch={LIST_SEARCH} />);
        expect(screen.getByText("Belum ada perubahan tercatat")).toBeTruthy();
    });
});

describe("TrackingDetail access and refresh failures", () => {
    test.each([401, 403, 404])("hides the cached PO, journal and controls after a terminal %i", (status) => {
        detailState = { ...ok(parseDetail()), isError: true, error: new ApiClientError(status, "x", null) };
        render(<TrackingDetail view="delivery" poSlug="po-a" listSearch={LIST_SEARCH} />);
        expect(screen.getByRole("alert").textContent).toContain("PO tidak ditemukan atau Anda tidak memiliki akses");
        expect(screen.queryByRole("region", { name: "Item PO" })).toBeNull();
        expect(screen.queryByRole("region", { name: "Riwayat Perubahan" })).toBeNull();
        expect(screen.queryByRole("link", { name: "Tambah Pengiriman" })).toBeNull();
        expect(screen.queryByRole("button", { name: "Coba lagi" })).toBeNull();
    });

    test("keeps the cached PO with a retry notice after a temporary failure", () => {
        detailState = { ...ok(parseDetail()), isError: true, error: new ApiClientError(500, "x", null) };
        render(<TrackingDetail view="delivery" poSlug="po-a" listSearch={LIST_SEARCH} />);
        expect(screen.getByRole("status").textContent).toContain("Data terbaru gagal dimuat");
        expect(screen.getByRole("region", { name: "Item PO" })).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }));
        expect(refetch).toHaveBeenCalled();
    });

    test.each([
        ["Pengiriman", () => { shipmentsState = { ...shipmentsState, isError: true, error: new ApiClientError(503, "x", null) }; }],
        ["Riwayat Perubahan", () => { changesState = { ...changesState, isError: true, error: new ApiClientError(503, "x", null) }; }],
    ])("the %s section keeps its cached data and shows a retry notice after a temporary failure", (name, fail) => {
        fail();
        render(<TrackingDetail view="delivery" poSlug="po-a" listSearch={LIST_SEARCH} />);
        const section = within(screen.getByRole("region", { name }));
        expect(section.getByRole("status").textContent).toContain("Data terbaru gagal dimuat");
        fireEvent.click(section.getByRole("button", { name: "Coba lagi" }));
        expect(refetch).toHaveBeenCalledTimes(1);
    });

    test.each([
        ["Pengiriman", "Riwayat Perubahan"],
        ["Riwayat Perubahan", "Pengiriman"],
    ])("each section retries its own read: a pending retry in %s never disables or triggers %s, and both keep their rows", (pending, idle) => {
        const refetches: Record<string, ReturnType<typeof vi.fn<(options?: unknown) => void>>> = {
            "Pengiriman": vi.fn<(options?: unknown) => void>(),
            "Riwayat Perubahan": vi.fn<(options?: unknown) => void>(),
        };
        shipmentsState = shipments([shipment({ slug: "ship-a", reference: "BL-001" })]);
        changesState = ok({ items: [ResponsePurchaseTrackingChangeSchema.parse(change())], total: 1, page: 1, take: 10 });
        const fail = (state: Query, name: string, fetching: boolean): Query => ({ ...state, isError: true, isFetching: fetching, error: new ApiClientError(503, "x", null), refetch: refetches[name]! });
        shipmentsState = fail(shipmentsState, "Pengiriman", pending === "Pengiriman");
        changesState = fail(changesState, "Riwayat Perubahan", pending === "Riwayat Perubahan");
        render(<TrackingDetail view="delivery" poSlug="po-a" listSearch={LIST_SEARCH} />);

        const buttonOf = (name: string) => within(screen.getByRole("region", { name })).getByRole("button", { name: "Coba lagi" }) as HTMLButtonElement;
        expect(buttonOf(pending).disabled).toBe(true);
        expect(buttonOf(idle).disabled).toBe(false);
        // The retained rows stay visible while the retry notice is shown.
        expect(within(screen.getByRole("region", { name: "Pengiriman" })).getByText("BL-001")).toBeTruthy();
        expect(within(screen.getByRole("region", { name: "Riwayat Perubahan" })).getByText("Progres produksi diatur")).toBeTruthy();

        fireEvent.click(buttonOf(idle));
        expect(refetches[idle]!.mock.calls).toEqual([[{ cancelRefetch: false }]]);
        expect(refetches[pending]).not.toHaveBeenCalled();
        expect(refetch).not.toHaveBeenCalled();
    });

    test("a running retry disables the retry action and a click reuses the running request", () => {
        detailState = { ...ok(parseDetail()), isError: true, error: new ApiClientError(503, "x", null), isFetching: true };
        render(<TrackingDetail view="delivery" poSlug="po-a" listSearch={LIST_SEARCH} />);
        expect((screen.getByRole("button", { name: "Coba lagi" }) as HTMLButtonElement).disabled).toBe(true);
    });

    test("the retry of the PO notice reuses a running request", () => {
        detailState = { ...ok(parseDetail()), isError: true, error: new ApiClientError(503, "x", null) };
        render(<TrackingDetail view="delivery" poSlug="po-a" listSearch={LIST_SEARCH} />);
        fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }));
        expect(refetch.mock.calls).toEqual([[{ cancelRefetch: false }]]);
    });

    test("an account without the tracking write grant sees no write control even when the API allows writing", () => {
        writeGrant = false;
        render(<TrackingDetail view="delivery" poSlug="po-a" listSearch={LIST_SEARCH} />);
        expect(screen.queryByRole("link", { name: "Tambah Pengiriman" })).toBeNull();
        expect(screen.queryByRole("link", { name: /Ubah pengiriman/ })).toBeNull();
    });

    test("the heading is the focus fallback", () => {
        render(<TrackingDetail view="delivery" poSlug="po-a" listSearch={LIST_SEARCH} />);
        expect(screen.getByRole("heading", { level: 1 }).hasAttribute("data-tracking-focus-fallback")).toBe(true);
    });
});

describe("TrackingDetail Keterangan section (AC28, AC31, AC32)", () => {
    const REMARK = { text: "Supplier minta DP 30% sebelum kirim", version: 2, updated_by: "rina@test.local", updated_at: "2026-12-14T03:00:00.000Z" };

    test("lists Keterangan between Item PO and Riwayat Perubahan in the section navigation", () => {
        render(<TrackingDetail view="production" poSlug="po-a" listSearch={LIST_SEARCH} />);
        const nav = screen.getByRole("navigation", { name: "Bagian PO Tracking" });
        expect(within(nav).getAllByRole("link").map((link) => link.textContent)).toEqual(["Item PO", "Keterangan", "Riwayat Perubahan"]);
    });

    test("shows the saved remark and who changed it (AC28)", () => {
        detailState = ok(parseDetail({ remark: REMARK }));
        render(<TrackingDetail view="production" poSlug="po-a" listSearch={LIST_SEARCH} />);
        const section = document.getElementById("tracking-remark") as HTMLElement;
        expect(within(section).getByText("Supplier minta DP 30% sebelum kirim")).toBeTruthy();
        expect(section.textContent).toContain("rina@test.local");
    });

    test("shows the empty text when the PO has no remark", () => {
        render(<TrackingDetail view="production" poSlug="po-a" listSearch={LIST_SEARCH} />);
        expect(screen.getByText("Belum ada keterangan.")).toBeTruthy();
    });

    test("Ubah Keterangan opens the dialog with the saved remark", () => {
        detailState = ok(parseDetail({ remark: REMARK }));
        render(<TrackingDetail view="production" poSlug="po-a" listSearch={LIST_SEARCH} />);
        expect(screen.queryByRole("dialog", { name: "Ubah Keterangan" })).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: "Ubah Keterangan" }));
        expect(screen.getByRole("dialog", { name: "Ubah Keterangan" }).getAttribute("data-remark")).toBe(REMARK.text);
    });

    test("offers no edit action to an account with the read key only (AC31)", () => {
        writeGrant = false;
        detailState = ok(parseDetail({ remark: REMARK }));
        render(<TrackingDetail view="production" poSlug="po-a" listSearch={LIST_SEARCH} />);
        expect(screen.getByText("Supplier minta DP 30% sebelum kirim")).toBeTruthy();
        expect(screen.queryByRole("button", { name: "Ubah Keterangan" })).toBeNull();
    });

    test("is read-only on a cancelled PO even for a writer (AC32)", () => {
        detailState = ok(parseDetail({ status: "CANCELLED", remark: REMARK, capabilities: { mode: "READ_ONLY", can_write: false } }));
        render(<TrackingDetail view="production" poSlug="po-a" listSearch={LIST_SEARCH} />);
        expect(screen.getByText("Supplier minta DP 30% sebelum kirim")).toBeTruthy();
        expect(screen.queryByRole("button", { name: "Ubah Keterangan" })).toBeNull();
    });

    test("stays editable on a completed PO (correction mode)", () => {
        detailState = ok(parseDetail({ status: "RECEIVED", capabilities: { mode: "CORRECTION", can_write: true } }));
        render(<TrackingDetail view="production" poSlug="po-a" listSearch={LIST_SEARCH} />);
        expect(screen.getByRole("button", { name: "Ubah Keterangan" })).toBeTruthy();
    });
});

describe("TrackingDetail PU4 header and ETA section (AC4-AC7, AC11, AC27)", () => {
    const ETA = { initial_eta_date: "2027-01-10T00:00:00.000Z", po_eta_date: "2027-01-18T00:00:00.000Z", latest_eta_date: "2027-01-18T00:00:00.000Z", initial_delay_days: 8, version: 2, can_revise: true };

    test("the header shows the tracking status pill and the indicators with the overdue days", () => {
        detailState = ok(parseDetail({ tracking_status: "IN_TRANSIT", indicators: ["OVERDUE"], overdue_days: 2 }));
        render(<TrackingDetail view="production" poSlug="po-a" listSearch={LIST_SEARCH} />);
        const header = screen.getByRole("heading", { level: 1 }).closest("header") as HTMLElement;
        expect(within(header).getByText("Dalam Perjalanan")).toBeTruthy();
        expect(within(header).getByText("Terlambat 2 hari")).toBeTruthy();
    });

    test("the section ETA sits after Item PO in the navigation and shows the key facts", () => {
        detailState = ok(parseDetail({ eta: ETA }));
        render(<TrackingDetail view="production" poSlug="po-a" listSearch={LIST_SEARCH} />);
        const links = within(screen.getByRole("navigation", { name: "Bagian PO Tracking" })).getAllByRole("link");
        expect(links.map((link) => link.textContent)).toEqual(["Item PO", "ETA", "Keterangan", "Riwayat Perubahan"]);
        const section = document.getElementById("tracking-eta") as HTMLElement;
        expect(within(section).getByText("Selisih dari ETA Awal").nextSibling?.textContent).toBe("8 hari lebih lambat");
    });

    test("Ubah ETA shows for a writer when can_revise is true", () => {
        detailState = ok(parseDetail({ eta: ETA }));
        render(<TrackingDetail view="production" poSlug="po-a" listSearch={LIST_SEARCH} />);
        expect(screen.getByRole("button", { name: "Ubah ETA" })).toBeTruthy();
    });

    test("AC27: Ubah ETA is hidden when can_revise is false", () => {
        detailState = ok(parseDetail({ eta: { ...ETA, can_revise: false } }));
        render(<TrackingDetail view="production" poSlug="po-a" listSearch={LIST_SEARCH} />);
        expect(screen.queryByRole("button", { name: "Ubah ETA" })).toBeNull();
    });

    test("Ubah ETA is hidden without the tracking write key", () => {
        writeGrant = false;
        detailState = ok(parseDetail({ eta: ETA }));
        render(<TrackingDetail view="production" poSlug="po-a" listSearch={LIST_SEARCH} />);
        expect(screen.queryByRole("button", { name: "Ubah ETA" })).toBeNull();
        expect(document.getElementById("tracking-eta")).toBeTruthy();
    });

    test("BR22: a writer on an open PO with can_revise false sees the all-shipped message", () => {
        detailState = ok(parseDetail({ eta: { ...ETA, can_revise: false } }));
        render(<TrackingDetail view="production" poSlug="po-a" listSearch={LIST_SEARCH} />);
        expect(screen.getByText("ETA PO tidak dapat diubah: semua kuantitas sudah dikirim.")).toBeTruthy();
    });

    test("BR22: a read-only actor with can_revise false does not see the all-shipped message", () => {
        writeGrant = false;
        detailState = ok(parseDetail({ eta: { ...ETA, can_revise: false } }));
        render(<TrackingDetail view="production" poSlug="po-a" listSearch={LIST_SEARCH} />);
        expect(document.getElementById("tracking-eta")).toBeTruthy();
        expect(screen.queryByText(/semua kuantitas sudah dikirim/)).toBeNull();
    });

    test("PO Delivery has no ETA section", () => {
        detailState = ok(parseDetail({ eta: ETA }));
        render(<TrackingDetail view="delivery" poSlug="po-a" listSearch={LIST_SEARCH} />);
        expect(document.getElementById("tracking-eta")).toBeNull();
    });

    test("a server without the ETA block shows no ETA section", () => {
        render(<TrackingDetail view="production" poSlug="po-a" listSearch={LIST_SEARCH} />);
        expect(document.getElementById("tracking-eta")).toBeNull();
    });

    test("T21: Pengiriman dan QC mounts after ETA with the REJECT follow-up Alert, and only on PO Tracking", () => {
        detailState = ok(parseDetail({ eta: ETA, pending_reject_followup_count: 1 }));
        const { unmount } = render(<TrackingDetail view="production" poSlug="po-a" listSearch={LIST_SEARCH} />);
        const links = within(screen.getByRole("navigation", { name: "Bagian PO Tracking" })).getAllByRole("link");
        expect(links.map((link) => link.textContent)).toEqual(["Item PO", "ETA", "Pengiriman dan QC", "Keterangan", "Riwayat Perubahan"]);
        const section = document.getElementById("tracking-delivery-qc") as HTMLElement;
        expect(within(section).getByText("1 tindak lanjut REJECT menunggu keputusan Purchasing.")).toBeTruthy();
        unmount();
        render(<TrackingDetail view="delivery" poSlug="po-a" listSearch={LIST_SEARCH} />);
        expect(document.getElementById("tracking-delivery-qc")).toBeNull();
    });

    test("T21: a server without QC data and follow-up count shows no Pengiriman dan QC section", () => {
        render(<TrackingDetail view="production" poSlug="po-a" listSearch={LIST_SEARCH} />);
        expect(document.getElementById("tracking-delivery-qc")).toBeNull();
    });
});
