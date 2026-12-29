import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { PurchaseOrderStatus } from "@prisma/client";
import { ResponsePurchaseOrderSchema } from "@erp/shared/purchase/po/po.schema";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { getAllPermissions } from "../../../lib/permissions.js";
import { listCandidates } from "../../../modules/application/purchase/po/candidates/candidates.service.js";
import { fetchReservedByWorkOrder } from "../../../modules/application/purchase/po/po.service.js";
import { listWorkOrders } from "../../../modules/application/forecast/rm/rm-forecast.service.js";
import type { RequestUser } from "../../../types/index.js";
import { TEST_SUPERADMIN_ID } from "../../setup.js";
import { cancelRemainderForTest } from "../../fixtures/cancel-remainder.js";
import { useApprovalRelease } from "../../fixtures/recommendation-release.js";
import { cleanupUnitFixtures } from "../../forecast/sign-off/sign-off.fixtures.js";
import { arriveShipmentOf, countLot, receivePhysical, seedCoverageWarehouse } from "../../qc/incoming/incoming.coverage.fixture.js";
import { MATCHES_SJ } from "../../qc/incoming/incoming.count-body.fixture.js";
import { CASES, CASE_IDS, cleanupCancelDialogCases, coverageShapeOf, identityOf, seedCancelDialogCase, type CaseId, type SeededCase } from "./po-cancel-dialog.seed.js";

// D9 T21 (N17, AC1–AC36 on the real routes): the PO cancel dialog cases C1–C13, one PO each, with fixed identities (the seed).
// Each step holds the PO detail before, the form expectation, the cancel body, the PATCH status, the PO detail after (or the
// error body), and the WO reservation after. The hand-written part of every step (form, body, status, stored values,
// reservation) sits in STEPS below, from the README; the raw JSON of the real GET and PATCH sits in
// `po.cancel-dialog.fixture.json` (T22 reads that file; T24 takes the Postman 200 example from the C7 close step).
// The test compares the real JSON with the file after one normalization: timestamps, the receipt slug and number, and the
// random QC identities (the seed helpers of the receipt, the Incoming, and the coverage warehouse).
// To record the file after a change of the code: PO_CANCEL_DIALOG_RECORD=1 bun test --serial src/test/purchase/po/po.cancel-dialog.integration.test.ts
// bun test --serial src/test/purchase/po/po.cancel-dialog.integration.test.ts
//
// Case to golden row (X1-R1-F4). The golden rows G1–G20 run in `src/test/golden/po-cancel-allocation-unit.golden.test.ts` on the
// cancel helpers; the cases here run the same numbers on the real routes. A case with "-" has no golden row: its AC is a route or UI check.
//   C1  AC1                G1 first step only (1 ROLL of the allocation: 100 PCS). The fixture holds one step, so the second step
//                          of G1 (a second 1 ROLL, total 200 PCS, allocation closed) stays in the golden suite alone.
//   C2  AC8, AC22          -
//   C3  AC8                -
//   C4  AC7 (1), AC9       G3 (partial 2 ROLL, then the close of 1 ROLL)
//   C5  AC7 (2), AC9       G4 (partial 1 unit, then the close of 2)
//   C6  AC7 (3), AC29 (1)  G5 for step a (partial 2.99 ROLL); step b (the close of 0.01 ROLL) has no golden row
//   C7  AC12               G11 (the close with the empty split)
//   C8  AC13               G15
//   C9  AC14               G13
//   C10 AC15               G14
//   C11 AC26 (1)           -
//   C12 AC32               -
//   C13 AC26 (2)           -

const HERE = dirname(fileURLToPath(import.meta.url));
const FIXTURE_PATH = join(HERE, "po.cancel-dialog.fixture.json");
const RECORD = process.env.PO_CANCEL_DIALOG_RECORD === "1";
const system: RequestUser = { id: "system", role: "staff", perms: [], email: "po-cancel-dialog@test.local", is_system: true };
const REASON = "Supplier tidak bisa kirim sisa";
const CLOSE_MESSAGE = (slug: string): string =>
    `Sisa item ${slug} masih tertahan Incoming yang belum diterima atau barang diterima yang belum dihitung QC. Selesaikan atau batalkan Incoming yang belum diterima, atau tunggu hitung QC.`;
let superToken = "";

// ─── The hand-written steps (README values, never taken from the code) ────────────────────────────────────────────────
type Form = {
    /** `open_qty` of the line in the detail before the step. */
    line_open: number;
    /** `cancel_capacity[<line slug>].room_qty` before the step. */
    line_room: number;
    /** `cancel_capacity[<line slug>].allocations[<work order id>]` before the step, in the stable order of the allocations. */
    bucket_rooms: number[];
    /** The values that Purchase types: one value per allocation bucket and the manual bucket. */
    typed: { allocations: number[]; manual: number };
    /** The "Batalkan sisa" checkbox of a close: off with its reason, or on with the split it fills in the form. */
    checkbox: { enabled: false } | { enabled: true; allocations: number[]; manual: number } | null;
};
type Cancellation = { item_slug: string; cancel_qty: number; allocation_cancellations: Array<{ work_order_id: number; cancel_qty: number }>; manual_cancel_qty: number; cancel_unit: "LINE" };
type StepSpec = {
    id: string;
    ac: string;
    /** `COUNT_LOT`: QC counts the received lot before the step (C13 step c). */
    action?: "COUNT_LOT";
    /** The step sends the body of this earlier step again, with the version of its detail (a lost answer, AC22). */
    resend_of?: string;
    form: Form;
    body: Cancellation[];
    status: 200 | 409 | 422;
    error?: { message: string; path?: Array<string | number> };
    /** After the step: the line `cancelled_qty`, the PO status, and `[cancelled_line_qty, cancelled_qty]` of each allocation. */
    stored: { line_cancelled: number; po_status: PurchaseOrderStatus; allocations: Array<[number, number]> };
    /** The WO reservation after the step (allocated − cancelled), per work order in the stable order. */
    reservation: number[];
};

const lineSlugOf = (id: CaseId): string => identityOf(CASES[id]).line.slug;
const woIdsOf = (id: CaseId): number[] => identityOf(CASES[id]).workOrderIds;
const cancellation = (id: CaseId, cancelQty: number, allocations: number[] = [], manual = 0): Cancellation => ({
    item_slug: lineSlugOf(id), cancel_qty: cancelQty, manual_cancel_qty: manual, cancel_unit: "LINE",
    allocation_cancellations: allocations.flatMap((qty, index) => (qty === 0 ? [] : [{ work_order_id: woIdsOf(id)[index]!, cancel_qty: qty }])),
});
/** The close of a line: the empty split (BR9, RA3). */
const closeOf = (id: CaseId, qty: number): Cancellation[] => [cancellation(id, qty)];

const STEPS: Record<CaseId, StepSpec[]> = {
    C1: [{
        id: "a", ac: "AC1", form: { line_open: 3, line_room: 3, bucket_rooms: [2], typed: { allocations: [1], manual: 0 }, checkbox: null },
        body: [cancellation("C1", 1, [1])], status: 200,
        stored: { line_cancelled: 1, po_status: "ORDERED", allocations: [[1, 100]] }, reservation: [100],
    }],
    C2: [
        {
            id: "a", ac: "AC8", form: { line_open: 2, line_room: 2, bucket_rooms: [1], typed: { allocations: [1], manual: 1 }, checkbox: { enabled: true, allocations: [1], manual: 1 } },
            body: closeOf("C2", 2), status: 200,
            stored: { line_cancelled: 2, po_status: "CANCELLED", allocations: [[1, 100]] }, reservation: [0],
        },
        {
            id: "b", ac: "AC22", resend_of: "a", form: { line_open: 2, line_room: 2, bucket_rooms: [1], typed: { allocations: [1], manual: 1 }, checkbox: { enabled: true, allocations: [1], manual: 1 } },
            body: closeOf("C2", 2), status: 409,
            stored: { line_cancelled: 2, po_status: "CANCELLED", allocations: [[1, 100]] }, reservation: [0],
        },
    ],
    C3: [{
        id: "a", ac: "AC8", form: { line_open: 2, line_room: 2, bucket_rooms: [1], typed: { allocations: [1], manual: 0 }, checkbox: null },
        body: [cancellation("C3", 1, [1])], status: 200,
        stored: { line_cancelled: 1, po_status: "ORDERED", allocations: [[1, 100]] }, reservation: [0],
    }],
    C4: [
        {
            id: "a", ac: "AC7 (1)", form: { line_open: 3, line_room: 3, bucket_rooms: [3], typed: { allocations: [2], manual: 0 }, checkbox: null },
            body: [cancellation("C4", 2, [2])], status: 200,
            stored: { line_cancelled: 2, po_status: "ORDERED", allocations: [[2, 0.67]] }, reservation: [0.33],
        },
        {
            id: "b", ac: "AC7 (1), AC9", form: { line_open: 1, line_room: 1, bucket_rooms: [1], typed: { allocations: [1], manual: 0 }, checkbox: { enabled: true, allocations: [1], manual: 0 } },
            body: closeOf("C4", 1), status: 200,
            stored: { line_cancelled: 3, po_status: "CANCELLED", allocations: [[3, 1]] }, reservation: [0],
        },
    ],
    C5: [
        {
            id: "a", ac: "AC7 (2)", form: { line_open: 3, line_room: 3, bucket_rooms: [3], typed: { allocations: [1], manual: 0 }, checkbox: null },
            body: [cancellation("C5", 1, [1])], status: 200,
            stored: { line_cancelled: 1, po_status: "ORDERED", allocations: [[1, 0]] }, reservation: [0.01],
        },
        {
            id: "b", ac: "AC7 (2), AC9", form: { line_open: 2, line_room: 2, bucket_rooms: [2], typed: { allocations: [2], manual: 0 }, checkbox: { enabled: true, allocations: [2], manual: 0 } },
            body: closeOf("C5", 2), status: 200,
            stored: { line_cancelled: 3, po_status: "CANCELLED", allocations: [[3, 0.01]] }, reservation: [0],
        },
    ],
    C6: [
        {
            id: "a", ac: "AC7 (3)", form: { line_open: 3, line_room: 3, bucket_rooms: [3], typed: { allocations: [2.99], manual: 0 }, checkbox: null },
            body: [cancellation("C6", 2.99, [2.99])], status: 200,
            stored: { line_cancelled: 2.99, po_status: "ORDERED", allocations: [[2.99, 1]] }, reservation: [0],
        },
        {
            id: "b", ac: "AC29 (1), AC9", form: { line_open: 0.01, line_room: 0.01, bucket_rooms: [0], typed: { allocations: [0], manual: 0.01 }, checkbox: { enabled: true, allocations: [0], manual: 0.01 } },
            body: closeOf("C6", 0.01), status: 200,
            stored: { line_cancelled: 3, po_status: "CANCELLED", allocations: [[2.99, 1]] }, reservation: [0],
        },
    ],
    C7: [{
        id: "a", ac: "AC12", form: { line_open: 0.02, line_room: 0.02, bucket_rooms: [0, 0, 0], typed: { allocations: [0, 0, 0], manual: 0.02 }, checkbox: { enabled: true, allocations: [0, 0, 0], manual: 0.02 } },
        body: closeOf("C7", 0.02), status: 200,
        stored: { line_cancelled: 0.02, po_status: "CANCELLED", allocations: [[0.01, 0.01], [0.01, 0.01], [0, 0.01]] }, reservation: [0, 0, 0],
    }],
    C8: [{
        id: "a", ac: "AC13", form: { line_open: 0.01, line_room: 0.01, bucket_rooms: [0, 0, 0], typed: { allocations: [0, 0, 0], manual: 0.01 }, checkbox: { enabled: true, allocations: [0, 0, 0], manual: 0.01 } },
        body: closeOf("C8", 0.01), status: 200,
        stored: { line_cancelled: 0.01, po_status: "RECEIVED", allocations: [[0.01, 0.03], [0, 0], [0, 0]] }, reservation: [0, 0.08, 0.09],
    }],
    C9: [{
        id: "a", ac: "AC14", form: { line_open: 0.01, line_room: 0.01, bucket_rooms: [0, 0, 0], typed: { allocations: [0, 0, 0], manual: 0.01 }, checkbox: { enabled: true, allocations: [0, 0, 0], manual: 0.01 } },
        body: closeOf("C9", 0.01), status: 200,
        stored: { line_cancelled: 0.01, po_status: "RECEIVED", allocations: [[0.01, 0.02], [0, 0], [0, 0]] }, reservation: [0, 0.05, 0.05],
    }],
    C10: [{
        id: "a", ac: "AC15", form: { line_open: 0.01, line_room: 0.01, bucket_rooms: [0, 0, 0, 0], typed: { allocations: [0, 0, 0, 0], manual: 0.01 }, checkbox: { enabled: true, allocations: [0, 0, 0, 0], manual: 0.01 } },
        body: closeOf("C10", 0.01), status: 200,
        stored: { line_cancelled: 0.01, po_status: "RECEIVED", allocations: [[0.01, 0.01], [0, 0.01], [0, 0], [0, 0]] }, reservation: [0, 0, 0.04, 0.04],
    }],
    C11: [
        {
            id: "a", ac: "AC26 (1)", form: { line_open: 100, line_room: 40, bucket_rooms: [100], typed: { allocations: [100], manual: 0 }, checkbox: { enabled: false } },
            body: closeOf("C11", 100), status: 422, error: { message: CLOSE_MESSAGE(lineSlugOf("C11")), path: ["cancellations", 0, "cancel_qty"] },
            stored: { line_cancelled: 0, po_status: "ORDERED", allocations: [[0, 0]] }, reservation: [100],
        },
        {
            id: "b", ac: "AC26 (1)", form: { line_open: 100, line_room: 40, bucket_rooms: [100], typed: { allocations: [40], manual: 0 }, checkbox: { enabled: false } },
            body: [cancellation("C11", 40, [40])], status: 200,
            stored: { line_cancelled: 40, po_status: "ORDERED", allocations: [[40, 40]] }, reservation: [60],
        },
    ],
    C12: [{
        id: "a", ac: "AC32", form: { line_open: 0.4, line_room: 0.4, bucket_rooms: [0.1], typed: { allocations: [0.1], manual: 0.2 }, checkbox: null },
        body: [cancellation("C12", 0.3, [0.1], 0.2)], status: 200,
        stored: { line_cancelled: 0.3, po_status: "ORDERED", allocations: [[0.1, 0.1]] }, reservation: [0],
    }],
    C13: [
        {
            id: "a", ac: "AC26 (2)", form: { line_open: 100, line_room: 70, bucket_rooms: [100], typed: { allocations: [100], manual: 0 }, checkbox: { enabled: false } },
            body: closeOf("C13", 100), status: 422, error: { message: CLOSE_MESSAGE(lineSlugOf("C13")), path: ["cancellations", 0, "cancel_qty"] },
            stored: { line_cancelled: 0, po_status: "ORDERED", allocations: [[0, 0]] }, reservation: [100],
        },
        {
            id: "b", ac: "AC26 (2)", form: { line_open: 100, line_room: 70, bucket_rooms: [100], typed: { allocations: [40], manual: 0 }, checkbox: { enabled: false } },
            body: [cancellation("C13", 40, [40])], status: 200,
            stored: { line_cancelled: 40, po_status: "ORDERED", allocations: [[40, 40]] }, reservation: [60],
        },
        {
            id: "c", ac: "AC26 (2)", action: "COUNT_LOT", form: { line_open: 30, line_room: 30, bucket_rooms: [60], typed: { allocations: [30], manual: 0 }, checkbox: { enabled: true, allocations: [30], manual: 0 } },
            body: closeOf("C13", 30), status: 200,
            stored: { line_cancelled: 70, po_status: "RECEIVED", allocations: [[70, 70]] }, reservation: [30],
        },
    ],
};

// ─── The real routes ─────────────────────────────────────────────────────────────────────────────────────────────────────
type Json = Record<string, unknown>;
type RawResponse = { status: number; body: Json };
const headers = (): Record<string, string> => ({ Authorization: `Bearer ${superToken}`, "Content-Type": "application/json" });
const getDetail = async (slug: string): Promise<RawResponse> => {
    const res = await app.request(`/api/app/purchase/po/${slug}`, { headers: headers() });
    return { status: res.status, body: (await res.json()) as Json };
};
const patchCancel = async (slug: string, body: unknown): Promise<RawResponse> => {
    const res = await app.request(`/api/app/purchase/po/${slug}/cancel`, { method: "PATCH", headers: headers(), body: JSON.stringify(body) });
    return { status: res.status, body: (await res.json()) as Json };
};
const dataOf = (response: RawResponse): Json => response.body.data as Json;

// ─── Normalization (the only fields that differ between two runs) ────────────────────────────────────────────────────────
const TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/;
/**
 * The identities that the seed helpers of the receipt and the QC arrival make random: the receipt slug and number, the slug of each
 * receipt item, the QC Incoming (slug, number), the QC lot (slug, code), and the receipt warehouse (the QC warehouse that
 * `ensureQcWarehouse` returns, whose slug and name depend on the database). A path is `receipts`, `[]`, then the keys below it.
 */
const isRandomIdentity = (path: string[]): boolean => {
    const at = path.indexOf("receipts");
    if (at < 0) return false;
    const rest = path.slice(at + 1);
    const key = rest[rest.length - 1];
    if (rest.includes("warehouse")) return key === "slug" || key === "name";
    if (rest.includes("qc_incoming")) return key === "slug" || key === "incoming_number";
    if (rest.includes("qc_lot")) return key === "slug" || key === "lot_code";
    if (key === "slug" || key === "receipt_number") return rest.length === 2 || (rest[1] === "items" && rest.length === 4);
    return false;
};
/** `po_date_rule` is read from the clock (the month of today), so its month and year change with the day the test runs. */
const isClockValue = (path: string[]): boolean => path[0] === "po_date_rule" && (path[1] === "month" || path[1] === "year");
/**
 * The two optional fields that Recommendation approval added to the PO detail (T22 of its plan: `has_recommendation_lines`, `recommendation_lines`).
 * They belong to the Recommendation contract, not to the cancel dialog, so the D9 fixture holds neither of them; the comparison leaves them out.
 */
const RECOMMENDATION_ONLY_KEYS: ReadonlySet<string> = new Set(["has_recommendation_lines", "recommendation_lines"]);
const normalize = (value: unknown, path: string[] = []): unknown => {
    const key = path[path.length - 1] ?? "";
    if (typeof value === "string") {
        if (TIMESTAMP.test(value)) return "<timestamp>";
        // T73: the waiting revision of the detail (`pending_revision.slug`) is a random identity like `revision_slug`.
        if (key === "requestId" || key === "revision_slug" || (key === "slug" && path.includes("pending_revision")) || isRandomIdentity(path)) return `<${key}>`;
        return value;
    }
    if (typeof value === "number" && isClockValue(path)) return "<now>";
    if (Array.isArray(value)) return value.map((entry) => normalize(entry, [...path, "[]"]));
    if (value !== null && typeof value === "object") return Object.fromEntries(Object.entries(value as Json).filter(([entryKey]) => !RECOMMENDATION_ONLY_KEYS.has(entryKey)).map(([entryKey, entry]) => [entryKey, normalize(entry, [...path, entryKey])]));
    return value;
};

// ─── What the PATCH answer and the GET after it must agree on (X1-R1-F3) ───────────────────────────────────────────────────
const PO_QUANTITY_KEYS = ["ordered_qty", "net_received_qty", "missing_qty", "cancelled_qty", "open_qty", "item_quantities"] as const;
const LINE_QUANTITY_KEYS = ["slug", "ordered_qty", "net_received_qty", "missing_qty", "cancelled_qty", "open_qty", "manual_qty", "allocations"] as const;
const pick = (source: Json, keys: readonly string[]): Json => Object.fromEntries(keys.map((key) => [key, source[key]]));
/** The status, the version, the quantities of the PO and of each line (with its allocations), and `cancel_capacity`. */
const agreedValuesOf = (data: Json): Json => ({
    status: data.status,
    version: data.version,
    ...pick(data, PO_QUANTITY_KEYS),
    cancel_capacity: data.cancel_capacity,
    items: (data.items as Json[]).map((item) => pick(item, LINE_QUANTITY_KEYS)),
});

// ─── Stored rows and readers ───────────────────────────────────────────────────────────────────────────────────────────────
const storedOf = async (seeded: SeededCase) => {
    const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: seeded.po_id }, select: { status: true, version: true } });
    const line = await prisma.purchaseOrderItem.findUniqueOrThrow({ where: { id: seeded.po_item_ids[0]! }, select: { cancelled_qty: true } });
    const allocations = await prisma.pOWorkOrderAllocation.findMany({
        where: { po_item_id: seeded.po_item_ids[0]! }, orderBy: [{ created_at: "asc" }, { id: "asc" }],
        select: { cancelled_line_qty: true, cancelled_qty: true, allocated_qty: true, work_order_id: true },
    });
    return { po, line_cancelled: line.cancelled_qty.toNumber(), allocations };
};
/** The reservation of each work order through `fetchReservedByWorkOrder` (a WO of a CANCELLED PO reads 0). */
const reservationOf = async (workOrderIds: number[]): Promise<number[]> => {
    const reserved = await fetchReservedByWorkOrder(prisma, workOrderIds);
    return workOrderIds.map((id) => reserved.get(id)?.toNumber() ?? 0);
};
/** The Kandidat WO `remaining_qty` and the WO list `ordered_covered_qty` of each work order of the case. */
const workOrderReadersOf = async (seeded: SeededCase): Promise<{ remaining: number[]; covered: number[] }> => {
    const remaining: number[] = [];
    const covered: number[] = [];
    for (const [index, workOrderId] of seeded.work_order_ids.entries()) {
        const month = index + 1;
        const buckets = await listCandidates("LOCAL", { month, year: 2026 }, system);
        // A work order with nothing left is not a candidate: its remainder is 0.
        remaining.push(buckets.find((bucket) => bucket.work_order_id === workOrderId)?.remaining_qty ?? 0);
        const list = await listWorkOrders({ item_id: seeded.item_ids[0]!, month, year: 2026 } as never);
        covered.push(list.items.find((row) => row.work_order_id === workOrderId)?.ordered_covered_qty ?? 0);
    }
    return { remaining, covered };
};
const round2 = (value: number): number => Math.round(value * 100) / 100;

// ─── The fixture file ──────────────────────────────────────────────────────────────────────────────────────────────────────
type RecordedStep = StepSpec & {
    expected_version: number;
    before: unknown;
    response?: unknown;
    /** The raw GET of the PO right after a 200 step: T22 serves it to the page, apart from the PATCH answer (X1-R1-F3). */
    detail_after?: unknown;
    error_body?: unknown;
    kandidat_remaining: number[];
    ordered_covered: number[];
};
type FixtureFile = { description: string; cases: Record<string, { ac: string; seed: unknown; steps: RecordedStep[] }> };
const recorded: FixtureFile = { description: "", cases: {} };
const FILE_DESCRIPTION = "Raw JSON of the PO cancel dialog cases C1–C13 (plan N17), recorded from the real GET and PATCH routes by po.cancel-dialog.integration.test.ts. "
    + "Normalized: timestamps, the receipt slug and number. T22 reads this file; T24 takes the Postman 200 example from the C7 close step.";

const readFixtureFile = (): FixtureFile => JSON.parse(readFileSync(FIXTURE_PATH, "utf8")) as FixtureFile;

// ─── Case setup (C13 holds a COUNT lot received and not counted) ───────────────────────────────────────────────────────────
const prepare = async (id: CaseId): Promise<{ seeded: SeededCase; incomingSlug?: string }> => {
    const seeded = await seedCancelDialogCase(id);
    if (CASES[id].hold !== "COUNT_LOT") return { seeded };
    const warehouse = await seedCoverageWarehouse();
    const shape = coverageShapeOf(seeded);
    const { incomingSlug } = await arriveShipmentOf(shape, 30, warehouse);
    await receivePhysical(shape, incomingSlug, 30);
    return { seeded, incomingSlug };
};

// The cancel rows of the raw JSON never carry the derived values (H06, L034, DE1): they live in `cancel_capacity` only.
const FORBIDDEN_ITEM_KEYS = ["cancel_room_qty", "active_line_qty"] as const;
const FORBIDDEN_ALLOCATION_KEYS = ["cancelled_line_qty", "active_line_qty", "cancel_room_qty"] as const;
const assertRawDetailShape = (data: Json): void => {
    for (const item of data.items as Json[]) {
        for (const key of FORBIDDEN_ITEM_KEYS) expect(Object.keys(item)).not.toContain(key);
        for (const allocation of item.allocations as Json[]) for (const key of FORBIDDEN_ALLOCATION_KEYS) expect(Object.keys(allocation)).not.toContain(key);
    }
    // The raw response parses with the exact schema that the web service parses (the strict item object, H06).
    expect(ResponsePurchaseOrderSchema.safeParse(data).success).toBe(true);
};

beforeAll(async () => {
    superToken = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: getAllPermissions().map((p) => p.key), is_system: true, email: system.email });
});
const cleanup = async (): Promise<void> => {
    await cleanupCancelDialogCases();
    await cleanupUnitFixtures();
};
beforeEach(cleanup);
afterEach(cleanup);
// The Kandidat WO read answers 503 RECOMMENDATION_NOT_RELEASED until Recommendation approval is released (T10, N9).
useApprovalRelease();
afterAll(async () => {
    await cleanup();
    if (RECORD) {
        recorded.description = FILE_DESCRIPTION;
        writeFileSync(FIXTURE_PATH, `${JSON.stringify(recorded, null, 2)}\n`);
    }
});

describe("the cases of N17 on the real routes (AC1–AC36)", () => {
    for (const id of CASE_IDS) {
        test(`${id}: ${STEPS[id].map((step) => `${step.id} (${step.ac})`).join(", ")}`, async () => {
            const { seeded, incomingSlug } = await prepare(id);
            const fixtureCase = RECORD ? undefined : readFixtureFile().cases[id];
            if (!RECORD) expect(fixtureCase).toBeDefined();
            const steps: RecordedStep[] = [];
            const lineSlug = seeded.po_item_slugs[0]!;
            const beforeOf: Record<string, Json> = {};

            for (const step of STEPS[id]) {
                if (step.action === "COUNT_LOT") await countLot(incomingSlug!, MATCHES_SJ);
                const current = await getDetail(seeded.po_slug);
                expect(current.status).toBe(200);
                const currentData = dataOf(current);
                assertRawDetailShape(currentData);
                // The view that the dialog shows: the current detail, or the stale one of an earlier step when the step resends (AC22).
                const shown = step.resend_of === undefined ? currentData : beforeOf[step.resend_of]!;
                beforeOf[step.id] = currentData;
                const item = (shown.items as Json[])[0]!;
                const capacity = (shown.cancel_capacity as Record<string, { room_qty: number; allocations: Record<string, number> }>)[lineSlug]!;

                // The form expectation: the rooms come from the raw `cancel_capacity`, never from the item object.
                expect(item.open_qty).toBe(step.form.line_open);
                expect(capacity.room_qty).toBe(step.form.line_room);
                expect(seeded.work_order_ids.map((workOrderId) => capacity.allocations[String(workOrderId)])).toEqual(step.form.bucket_rooms);
                expect(Object.keys(capacity.allocations)).toHaveLength(seeded.work_order_ids.length);
                // The typed path adds up to the cancel (in whole cents); the checkbox of a close fills the whole open quantity.
                const [typedTotal, bodyQty] = [round2(step.form.typed.allocations.reduce((sum, qty) => sum + qty, 0) + step.form.typed.manual), step.body[0]!.cancel_qty];
                expect(typedTotal).toBe(bodyQty);
                if (step.form.checkbox?.enabled === true) {
                    expect(round2(step.form.checkbox.allocations.reduce((sum, qty) => sum + qty, 0) + step.form.checkbox.manual)).toBe(step.form.line_open);
                    expect(step.form.line_room).toBe(step.form.line_open);
                }
                if (step.form.checkbox !== null && step.form.checkbox.enabled === false) expect(step.form.line_room).toBeLessThan(step.form.line_open);
                // Every cancel body of the file carries the marker (BR16).
                for (const entry of step.body) expect(entry.cancel_unit).toBe("LINE");

                const sentVersion = (shown.version as number);
                const response = await patchCancel(seeded.po_slug, { expected_version: sentVersion, reason: REASON, cancellations: step.body, idempotency_key: crypto.randomUUID() });
                expect(response.status).toBe(step.status);
                const recordedStep: RecordedStep = { ...step, expected_version: sentVersion, before: normalize(shown), kandidat_remaining: [], ordered_covered: [] };
                if (step.status === 200) {
                    const data = dataOf(response);
                    assertRawDetailShape(data);
                    recordedStep.response = normalize(data);
                    // The GET after the PATCH reads the same status, version, quantities, and capacity as the PATCH answer.
                    const after = await getDetail(seeded.po_slug);
                    expect(after.status).toBe(200);
                    const afterData = dataOf(after);
                    assertRawDetailShape(afterData);
                    expect(agreedValuesOf(afterData)).toEqual(agreedValuesOf(data));
                    recordedStep.detail_after = normalize(afterData);
                    // T14 (BR23, N11): the PATCH stored a pending request and changed nothing. The core of the approve runs here, so
                    // the next step and the stored values below start from the applied state (the README values).
                    expect(data.revision_outcome).toMatchObject({ type: "CANCEL_REMAINDER", status: "PENDING", revision_no: null });
                    expect(agreedValuesOf(data)).toEqual(agreedValuesOf(currentData));
                    await cancelRemainderForTest(seeded.po_slug, { expected_version: sentVersion, reason: REASON, cancellations: step.body }, system);
                    await prisma.purchaseOrderRevision.deleteMany({ where: { po_id: seeded.po_id } });
                } else {
                    if (step.error === undefined) expect(typeof response.body.message).toBe("string");
                    else expect(response.body.message).toBe(step.error.message);
                    if (step.error?.path !== undefined) expect(response.body.details).toEqual([{ path: step.error.path, message: step.error.message }]);
                    if (step.status === 409) expect(response.body.code).toBe("STALE_PURCHASE_ORDER_VERSION");
                    recordedStep.error_body = normalize(response.body);
                }

                // The stored values, read from the database: both allocation columns and the line.
                const stored = await storedOf(seeded);
                expect(stored.line_cancelled).toBe(step.stored.line_cancelled);
                expect(stored.po.status).toBe(step.stored.po_status);
                // A refused step (409, 422) writes nothing: the PO version stays the one that the step read from the stored PO.
                if (step.status !== 200) expect(stored.po.version).toBe((currentData.version as number));
                else expect(stored.po.version).toBe(sentVersion + 1);
                expect(stored.allocations.map((row) => [row.cancelled_line_qty.toNumber(), row.cancelled_qty.toNumber()])).toEqual(step.stored.allocations);
                // The reservation: the reader of every cap, and the plain column arithmetic of the README (allocated − cancelled).
                expect(await reservationOf(seeded.work_order_ids)).toEqual(step.reservation);
                expect(stored.allocations.map((row) => row.allocated_qty.minus(row.cancelled_qty).toNumber())).toEqual(step.reservation);
                // The Kandidat WO remainder and the WO list coverage follow the same reservation.
                const readers = await workOrderReadersOf(seeded);
                expect(readers.remaining).toEqual(step.reservation.map((reserved) => 1000 - reserved));
                expect(readers.covered).toEqual(step.reservation);
                recordedStep.kandidat_remaining = readers.remaining;
                recordedStep.ordered_covered = readers.covered;
                steps.push(recordedStep);
            }

            if (RECORD) {
                recorded.cases[id] = { ac: [...new Set(STEPS[id].map((step) => step.ac))].join(", "), seed: { ...CASES[id], identity: identityOf(CASES[id]) }, steps };
                return;
            }
            // Compare the real JSON with the stored file; the hand-written part of the file equals STEPS (T22 reads it).
            expect(JSON.parse(JSON.stringify(steps))).toEqual(fixtureCase!.steps);
            expect(JSON.parse(JSON.stringify({ ...CASES[id], identity: identityOf(CASES[id]) }))).toEqual(fixtureCase!.seed);
            // Every stored 200 example of the file parses with the response schema.
            for (const step of fixtureCase!.steps) {
                expect(ResponsePurchaseOrderSchema.safeParse(normalizeBack(step.before)).success).toBe(true);
                if (step.response !== undefined) expect(ResponsePurchaseOrderSchema.safeParse(normalizeBack(step.response)).success).toBe(true);
                if (step.detail_after !== undefined) expect(ResponsePurchaseOrderSchema.safeParse(normalizeBack(step.detail_after)).success).toBe(true);
            }
        }, 120_000);
    }
});

/**
 * The stored examples hold placeholders for the timestamps and the receipt identity. A placeholder is a valid string for the
 * response schema except the timestamp fields, which the schema reads as dates: `zDate` accepts any ISO string, so the
 * placeholder is turned into one before the parse.
 */
const normalizeBack = (value: unknown, key = ""): unknown => {
    if (value === "<timestamp>") return "2026-12-01T00:00:00.000Z";
    if (value === "<now>") return key === "year" ? 2026 : 12;
    if (Array.isArray(value)) return value.map((entry) => normalizeBack(entry, key));
    if (value !== null && typeof value === "object") return Object.fromEntries(Object.entries(value as Json).map(([entryKey, entry]) => [entryKey, normalizeBack(entry, entryKey)]));
    return value;
};

describe("the fixture file", () => {
    test("holds every case of N17, every cancel body carries cancel_unit LINE, and every stored example parses", () => {
        if (RECORD) return;
        expect(existsSync(FIXTURE_PATH)).toBe(true);
        const file = readFixtureFile();
        expect(Object.keys(file.cases)).toEqual(CASE_IDS);
        for (const id of CASE_IDS) {
            for (const step of file.cases[id]!.steps) for (const entry of step.body) expect(entry.cancel_unit).toBe("LINE");
        }
    });
});
