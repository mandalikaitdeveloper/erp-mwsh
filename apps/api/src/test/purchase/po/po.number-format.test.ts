import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { z } from "zod";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { env } from "../../../config/env.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { createDraft, list } from "../../../modules/application/purchase/po/po.service.js";
import { submitPurchaseOrder } from "../../../modules/application/purchase/po/approval/approval.service.js";
import { poItemFixture, type PoItemRef } from "./po-item.fixture.js";
import type { RequestUser } from "../../../types/index.js";
import { ResponsePurchaseOrderSchema, type QueryPurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { TEST_STAFF_ID } from "../../setup.js";
import { approveForm, approveWithFixtureDocument as approvePurchaseOrder, completeDraftForGate } from "./po-gate.fixture.js";

// po-number-format T7 (BR1–BR8, BR16): the automatic number of approve and of submit with the PO
// approval off. Service tests: AC1–AC13, AC16, AC38, AC49, AC70, AC71 (order), AC74, AB1, AB2.
// Route tests: AC15, AC47, AC48, AC51, AC57, AC58, AC69. The clock is fixed (plan N5): the current
// business month is December 2026 unless a test moves it.

const RUN = Date.now().toString(36).slice(-6);
const CODE = `PNF${RUN}`;
const CREATOR = "pnf-creator@test.local";
const SUBMITTER = "pnf-submitter@test.local";
const APPROVER = "pnf-approver@test.local";
const WAREHOUSE = `pnf-${RUN}`;
const FIXED_NOW = new Date("2026-12-10T03:00:00.000Z");
const GENERAL_EXHAUSTED = "Urutan nomor PO untuk tanggal ini sudah habis (maksimal 999). Pilih Tanggal PO lain.";
const FRAGRANCE_EXHAUSTED = "Urutan nomor PO fragrance tahun ini sudah habis (maksimal 999). Hubungi administrator sistem.";
const PREFIX_NOT_SET = "Prefix nomor PO fragrance belum diatur. Hubungi administrator sistem.";

type Category = "IMPORT" | "LOCAL" | "LOCAL_B" | "FRAGRANCE";
const CATEGORIES: readonly Category[] = ["IMPORT", "LOCAL", "LOCAL_B", "FRAGRANCE"];
// LOCAL_B is a second local supplier with its own RM, so two local POs share no row lock but the
// sequence row (AB2).
const SUPPLIER: Record<Category, { source: "IMPORT" | "LOCAL"; is_fragrance: boolean }> = {
    IMPORT: { source: "IMPORT", is_fragrance: false },
    LOCAL: { source: "LOCAL", is_fragrance: false },
    LOCAL_B: { source: "LOCAL", is_fragrance: false },
    FRAGRANCE: { source: "IMPORT", is_fragrance: true },
};
const supplierSlugOf = (category: Category): string => `pnf-${RUN}-${category.toLowerCase().replace("_", "-")}`;
const fixture = poItemFixture(`PNF${RUN}-`);
const itemOfCategory = new Map<Category, PoItemRef>();
const supplierIds = new Map<Category, number>();

const system = (email: string): RequestUser => ({ id: "system", role: "staff", perms: [], email, is_system: true });
const approver: RequestUser = { id: randomUUID(), role: "staff", perms: [], email: APPROVER, is_system: true };
const setApprovalFlag = (enabled: boolean): void => {
    (env as { PURCHASE_PO_APPROVAL_ENABLED: boolean }).PURCHASE_PO_APPROVAL_ENABLED = enabled;
};
const setFragrancePrefix = (prefix: string): void => {
    (env as unknown as { PURCHASE_FRAGRANCE_PO_PREFIX: string }).PURCHASE_FRAGRANCE_PO_PREFIX = prefix;
};
const day = (iso: string): Date => new Date(`${iso}T00:00:00.000Z`);
const values = (from: number, to: number): string[] =>
    Array.from({ length: to - from + 1 }, (_, index) => String(from + index).padStart(3, "0"));
// Every sequence period this suite writes; the cleanup removes only these rows.
const SEQUENCE_PERIODS = ["20261203", "20261204", "20261205", "20261220", "20261130", "20261003", "20260930", "2026", "2027"];

async function cleanupPurchaseOrders(): Promise<void> {
    const poIds = (await prisma.purchaseOrder.findMany({ where: { supplier: { code: { startsWith: CODE } } }, select: { id: true } })).map((po) => po.id);
    await prisma.purchaseOrderDecisionRequest.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseApprovalCorrection.deleteMany({ where: { approval: { purchase_order_id: { in: poIds } } } });
    await prisma.purchaseOrderSignedDocument.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseApproval.deleteMany({ where: { purchase_order_id: { in: poIds } } });
    await prisma.purchaseTrackingPoEta.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrderChange.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrderItem.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrderPaymentTerm.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrderCharge.deleteMany({ where: { po_id: { in: poIds } } });
    // The registry rows go with their PO (cascade); the delete guard refuses a direct delete (L290).
    await prisma.purchaseOrder.deleteMany({ where: { id: { in: poIds } } });
    await prisma.purchaseOrderNumberSequence.deleteMany({ where: { prefix: { in: ["POI", "POL", "FOM"] }, period_key: { in: SEQUENCE_PERIODS } } });
    await prisma.purchaseOrderApprovalPolicyChange.deleteMany();
    await prisma.purchaseOrderApprovalPolicy.deleteMany();
    await prisma.loggingActivity.deleteMany({ where: { email: { in: [CREATOR, SUBMITTER, APPROVER] } } });
}

async function cleanupMasterData(): Promise<void> {
    await fixture.cleanup();
    await prisma.supplier.deleteMany({ where: { code: { startsWith: CODE } } });
    await prisma.warehouse.deleteMany({ where: { slug: WAREHOUSE } });
}

beforeAll(async () => {
    setSystemTime(FIXED_NOW);
    await cleanupPurchaseOrders();
    await cleanupMasterData();
    for (const category of CATEGORIES) {
        const supplier = await prisma.supplier.create({
            data: { code: `${CODE}${category.slice(0, 1)}${category.endsWith("_B") ? "B" : ""}`, slug: supplierSlugOf(category), name: `PNF ${category} ${RUN}`, currency: "IDR", ...SUPPLIER[category] },
        });
        supplierIds.set(category, supplier.id);
        const item = await fixture.createItem(`PNF${RUN}-${category}`);
        itemOfCategory.set(category, item);
        await fixture.linkSupplier(item.id, supplier.id, 1000);
    }
    await prisma.warehouse.create({ data: { slug: WAREHOUSE, name: `PNF ${RUN}`, type: ["RAW_MATERIAL"], updated_by: CREATOR } });
});
beforeEach(async () => {
    setSystemTime(FIXED_NOW);
    setApprovalFlag(true);
    setFragrancePrefix("");
    await cleanupPurchaseOrders();
});
afterEach(async () => {
    setSystemTime(FIXED_NOW);
    setApprovalFlag(true);
    setFragrancePrefix("");
    await cleanupPurchaseOrders();
});
afterAll(async () => {
    await cleanupPurchaseOrders();
    await cleanupMasterData();
    setSystemTime();
});

/** A DRAFT without WO lines (a free PO) that passes the gate, dated `poDate`. */
async function draftOf(category: Category, poDate: string): Promise<string> {
    const created = await createDraft({
        supplier_slug: supplierSlugOf(category), po_date: day(poDate), destination_warehouse_slug: WAREHOUSE,
        items: [fixture.itemLine(itemOfCategory.get(category)!, { ordered_qty: 10, manual_qty: 10, manual_reason: "Format nomor PO", unit_price: 1000, allocations: [] })],
    }, system(CREATOR), undefined, CREATOR);
    await completeDraftForGate(created.slug);
    return created.slug;
}

/** A PO in PENDING_APPROVAL, submitted by SUBMITTER with the PO approval on. */
async function pendingOf(category: Category, poDate: string): Promise<{ slug: string; version: number }> {
    const slug = await draftOf(category, poDate);
    const { data } = await submitPurchaseOrder(slug, { expected_version: 1, idempotency_key: randomUUID() }, system(SUBMITTER), SUBMITTER);
    expect(data.status).toBe("PENDING_APPROVAL");
    return { slug, version: data.version };
}

const approve = async (po: { slug: string; version: number }): Promise<string | null> =>
    (await approvePurchaseOrder(po.slug, { expected_version: po.version, idempotency_key: randomUUID() }, approver, APPROVER)).data.po_number;

type ServiceError = { statusCode?: number; code?: string; message?: string; details?: unknown };
const approveError = (po: { slug: string; version: number }): Promise<ServiceError | null> =>
    approvePurchaseOrder(po.slug, { expected_version: po.version, idempotency_key: randomUUID() }, approver, APPROVER)
        .then(() => null, (reason: unknown) => reason as ServiceError);

let holderCount = 0;
/** A PO written straight to the table (a holder of numbers); `poNumber` becomes its current number. */
async function numberedPo(category: Category, poNumber: string | null, poDate = "2026-12-01"): Promise<string> {
    holderCount += 1;
    const po = await prisma.purchaseOrder.create({
        data: {
            slug: `pnf-${RUN}-holder-${holderCount}`, po_number: poNumber, supplier_id: supplierIds.get(category) ?? 0, source: "MANUAL",
            status: "ORDERED", currency: "IDR", exchange_rate: 1, po_date: day(poDate),
            total_amount: 0, total_amount_idr: 0, supplier_payable_amount: 0, supplier_payable_amount_idr: 0,
            created_by: CREATOR, updated_by: CREATOR,
        },
        select: { id: true },
    });
    return po.id;
}

/** Retired registry rows of `poId`: each holds its series value (BR5). */
async function holdRetired(poId: string, numbers: readonly string[]): Promise<void> {
    const now = new Date();
    await prisma.purchaseOrderNumber.createMany({
        data: numbers.map((poNumber) => ({ po_number: poNumber, po_id: poId, current_po_id: null, assigned_at: now, assigned_by: CREATOR, retired_at: now, retired_by: CREATOR })),
    });
}

const lastValueOf = async (prefix: string, periodKey: string): Promise<number | null> =>
    (await prisma.purchaseOrderNumberSequence.findUnique({ where: { prefix_period_key: { prefix, period_key: periodKey } }, select: { last_value: true } }))?.last_value ?? null;
const setLastValue = (prefix: string, periodKey: string, lastValue: number) =>
    prisma.purchaseOrderNumberSequence.create({ data: { prefix, period_key: periodKey, last_value: lastValue } });
const stateOf = (slug: string) =>
    prisma.purchaseOrder.findUniqueOrThrow({ where: { slug }, select: { status: true, version: true, po_number: true } });
const seriesRows = (seriesKey: string) => prisma.purchaseOrderNumber.count({ where: { series_key: seriesKey } });

describe("BR1–BR4: the number has the format of the PO category", () => {
    test("AC1, AC2: an import PO gets POI20261203001, then a local PO of the same day gets POL20261203001", async () => {
        const importPo = await pendingOf("IMPORT", "2026-12-03");
        const localPo = await pendingOf("LOCAL", "2026-12-03");

        const importNumber = await approve(importPo);
        const localNumber = await approve(localPo);

        expect(importNumber).toBe("POI20261203001");
        expect(importNumber).toHaveLength(14);
        expect(localNumber).toBe("POL20261203001");
        expect(await lastValueOf("POI", "20261203")).toBe(1);
        expect(await lastValueOf("POL", "20261203")).toBe(1);
        const registry = await prisma.purchaseOrderNumber.findUniqueOrThrow({ where: { po_number: "POI20261203001" } });
        expect(registry).toMatchObject({ series_key: "POI:20261203", series_value: 1, retired_at: null });
    });

    test("AC3: the sequence period is the PO date: a new day starts at 001", async () => {
        await numberedPo("IMPORT", "POI20261203001", "2026-12-03");
        await numberedPo("IMPORT", "POI20261203002", "2026-12-03");
        await setLastValue("POI", "20261203", 2);
        const po = await pendingOf("IMPORT", "2026-12-04");

        expect(await approve(po)).toBe("POI20261204001");
        expect(await lastValueOf("POI", "20261203")).toBe(2);
        expect(await lastValueOf("POI", "20261204")).toBe(1);
    });

    test("AC4: the number takes the PO date, not the approval day", async () => {
        const po = await pendingOf("LOCAL", "2026-11-30");

        expect(await approve(po)).toBe("POL20261130001");
    });

    test("AC5: submit with the PO approval off orders a local PO with POL20261204001", async () => {
        const slug = await draftOf("LOCAL", "2026-12-04");
        setApprovalFlag(false);
        const orderAndPublish: RequestUser = { id: randomUUID(), role: "staff", perms: ["purchase:po:local:order", "purchase:po:local:publish"], email: SUBMITTER, is_system: false };

        const { data } = await submitPurchaseOrder(slug, { expected_version: 1, idempotency_key: randomUUID() }, orderAndPublish, SUBMITTER);

        expect(data).toMatchObject({ status: "ORDERED", po_number: "POL20261204001" });
        expect(await lastValueOf("POL", "20261204")).toBe(1);
    });

    test("AC6: a fragrance PO of an IMPORT supplier gets FOM03122026-001", async () => {
        setFragrancePrefix("FOM");
        const po = await pendingOf("FRAGRANCE", "2026-12-03");

        const number = await approve(po);

        expect(number).toBe("FOM03122026-001");
        expect(number).toHaveLength(15);
        expect(await lastValueOf("FOM", "2026")).toBe(1);
    });

    test("AC7: the fragrance sequence is yearly: after 026 the next is 027", async () => {
        setFragrancePrefix("FOM");
        await numberedPo("FRAGRANCE", "FOM22092026-026", "2026-09-22");
        await setLastValue("FOM", "2026", 26);
        const po = await pendingOf("FRAGRANCE", "2026-12-03");

        expect(await approve(po)).toBe("FOM03122026-027");
        expect(await lastValueOf("FOM", "2026")).toBe(27);
    });

    test("AC8: a fragrance PO of a new year starts at 001", async () => {
        setSystemTime(new Date("2027-01-10T03:00:00.000Z"));
        setFragrancePrefix("FOM");
        await numberedPo("FRAGRANCE", "FOM03122026-027", "2026-12-03");
        await setLastValue("FOM", "2026", 27);
        const po = await pendingOf("FRAGRANCE", "2027-01-05");

        expect(await approve(po)).toBe("FOM05012027-001");
        expect(await lastValueOf("FOM", "2027")).toBe(1);
        expect(await lastValueOf("FOM", "2026")).toBe(27);
    });

    test("AC16: without a fragrance prefix an import PO still gets POI20261203001", async () => {
        const po = await pendingOf("IMPORT", "2026-12-03");

        expect(await approve(po)).toBe("POI20261203001");
    });
});

describe("BR5: the lowest value above the last automatic value that no number holds", () => {
    test("AC9: current and retired numbers are held; the first automatic number is POI20261003004", async () => {
        await numberedPo("IMPORT", "POI20261003001", "2026-10-03");
        await numberedPo("IMPORT", "POI20261003002", "2026-10-03");
        await holdRetired(await numberedPo("IMPORT", null, "2026-10-03"), ["POI20261003003"]);
        const po = await pendingOf("IMPORT", "2026-10-03");

        expect(await approve(po)).toBe("POI20261003004");
        expect(await lastValueOf("POI", "20261003")).toBe(4);
    });

    test("AC10: a manual 004 is skipped: two approvals give 003 and 005", async () => {
        await numberedPo("IMPORT", "POI20261203001", "2026-12-03");
        await numberedPo("IMPORT", "POI20261203002", "2026-12-03");
        await setLastValue("POI", "20261203", 2);
        await numberedPo("IMPORT", "POI20261203004", "2026-12-03");
        const first = await pendingOf("IMPORT", "2026-12-03");
        const second = await pendingOf("IMPORT", "2026-12-03");

        expect(await approve(first)).toBe("POI20261203003");
        expect(await approve(second)).toBe("POI20261203005");
        expect(await lastValueOf("POI", "20261203")).toBe(5);
    });

    test("AC38: a legacy suffix number holds its base value: 001-005 held gives POL20260930006", async () => {
        const legacy = await numberedPo("LOCAL", "POL20260930005-A", "2026-09-30");
        await holdRetired(legacy, ["POL20260930005-B"]);
        await holdRetired(await numberedPo("LOCAL", null, "2026-09-30"), values(1, 4).map((value) => `POL20260930${value}`));
        const po = await pendingOf("LOCAL", "2026-09-30");

        expect(await approve(po)).toBe("POL20260930006");
    });

    test("AC49, AB1: a manual 999 does not move the sequence: after 002 come 003 and 004", async () => {
        await setLastValue("POL", "20261205", 2);
        await numberedPo("LOCAL", "POL20261205999", "2026-12-05");
        const first = await pendingOf("LOCAL", "2026-12-05");
        const second = await pendingOf("LOCAL", "2026-12-05");

        expect(await approve(first)).toBe("POL20261205003");
        expect(await approve(second)).toBe("POL20261205004");
        expect(await lastValueOf("POL", "20261205")).toBe(4);
    });

    test("AC70, AB1: after 997 the free 998 is given; the next approval gets 409 EXHAUSTED", async () => {
        await setLastValue("POL", "20261205", 997);
        await numberedPo("LOCAL", "POL20261205999", "2026-12-05");
        const first = await pendingOf("LOCAL", "2026-12-05");
        const second = await pendingOf("LOCAL", "2026-12-05");

        expect(await approve(first)).toBe("POL20261205998");
        const error = await approveError(second);

        expect(error).toMatchObject({ statusCode: 409, code: "PURCHASE_ORDER_NUMBER_EXHAUSTED", message: GENERAL_EXHAUSTED });
        expect(await lastValueOf("POL", "20261205")).toBe(998);
        expect(await stateOf(second.slug)).toEqual({ status: "PENDING_APPROVAL", version: second.version, po_number: null });
    });
});

describe("BR6: no free value gives 409 and changes nothing", () => {
    test("AC11: with 001-998 held the number is POL20261205999", async () => {
        await holdRetired(await numberedPo("LOCAL", null, "2026-12-05"), values(1, 998).map((value) => `POL20261205${value}`));
        const po = await pendingOf("LOCAL", "2026-12-05");

        expect(await approve(po)).toBe("POL20261205999");
        expect(await lastValueOf("POL", "20261205")).toBe(999);
    });

    test("AC12: with 001-999 held approve is 409 EXHAUSTED; status, version, approval, registry, and sequence stay", async () => {
        await holdRetired(await numberedPo("LOCAL", null, "2026-12-05"), values(1, 999).map((value) => `POL20261205${value}`));
        const po = await pendingOf("LOCAL", "2026-12-05");
        const registryBefore = await seriesRows("POL:20261205");

        const error = await approveError(po);

        expect(error).toMatchObject({ statusCode: 409, code: "PURCHASE_ORDER_NUMBER_EXHAUSTED", message: GENERAL_EXHAUSTED });
        expect(error?.details).toBeUndefined();
        expect(await stateOf(po.slug)).toEqual({ status: "PENDING_APPROVAL", version: po.version, po_number: null });
        expect(await prisma.purchaseApproval.findFirstOrThrow({ where: { purchase_order: { slug: po.slug } }, select: { decision: true, decided_by: true } }))
            .toEqual({ decision: "PENDING", decided_by: null });
        expect(await seriesRows("POL:20261205")).toBe(registryBefore);
        expect(await lastValueOf("POL", "20261205")).toBeNull();
        expect(await prisma.purchaseOrderChange.count({ where: { po: { slug: po.slug }, type: "APPROVED" } })).toBe(0);
    });

    test("AC13: with the FOM values 001-999 of 2026 held approve is 409 EXHAUSTED with the fragrance message", async () => {
        setFragrancePrefix("FOM");
        await holdRetired(await numberedPo("FRAGRANCE", null, "2026-01-01"), values(1, 999).map((value) => `FOM01012026-${value}`));
        const po = await pendingOf("FRAGRANCE", "2026-12-20");

        const error = await approveError(po);

        expect(error).toMatchObject({ statusCode: 409, code: "PURCHASE_ORDER_NUMBER_EXHAUSTED", message: FRAGRANCE_EXHAUSTED });
        expect(await stateOf(po.slug)).toEqual({ status: "PENDING_APPROVAL", version: po.version, po_number: null });
        expect(await lastValueOf("FOM", "2026")).toBeNull();
    });

    test("AC74: last 997 with manual 998 and 999 held is 409 EXHAUSTED; last_value stays 997", async () => {
        await setLastValue("POL", "20261205", 997);
        await numberedPo("LOCAL", "POL20261205998", "2026-12-05");
        await numberedPo("LOCAL", "POL20261205999", "2026-12-05");
        const po = await pendingOf("LOCAL", "2026-12-05");

        const error = await approveError(po);

        expect(error).toMatchObject({ statusCode: 409, code: "PURCHASE_ORDER_NUMBER_EXHAUSTED" });
        expect(await lastValueOf("POL", "20261205")).toBe(997);
        expect(await stateOf(po.slug)).toEqual({ status: "PENDING_APPROVAL", version: po.version, po_number: null });
    });
});

describe("BR8: a deployment without a fragrance prefix gives a FRAGRANCE PO no number", () => {
    test("approve is 409 PURCHASE_FRAGRANCE_PREFIX_NOT_SET and writes nothing", async () => {
        const po = await pendingOf("FRAGRANCE", "2026-12-03");

        const error = await approveError(po);

        expect(error).toMatchObject({ statusCode: 409, code: "PURCHASE_FRAGRANCE_PREFIX_NOT_SET", message: PREFIX_NOT_SET });
        expect(error?.details).toBeUndefined();
        expect(await stateOf(po.slug)).toEqual({ status: "PENDING_APPROVAL", version: po.version, po_number: null });
    });
});

describe("AB2: two parallel approvals of one series queue on the sequence row", () => {
    /**
     * Backends of this database that wait for a sequence row (L153: pg_locks, because pg_stat_activity is a
     * snapshot that stays fixed inside the open transaction of the holder). The first waiter holds the
     * tuple lock and waits for the holder's transaction; the next ones wait for that tuple lock.
     */
    async function sequenceWaiters(holder: Client): Promise<number> {
        const rows = await holder.query<{ n: number }>(
            `SELECT COUNT(DISTINCT row_lock.pid)::int AS n
             FROM pg_locks row_lock
             JOIN pg_database db ON db.oid = row_lock.database
             WHERE db.datname = current_database()
               AND row_lock.locktype = 'tuple'
               AND row_lock.relation = 'purchase_order_number_sequences'::regclass
               AND row_lock.pid <> pg_backend_pid()
               AND EXISTS (SELECT 1 FROM pg_locks waiting WHERE waiting.pid = row_lock.pid AND NOT waiting.granted)`);
        return rows.rows[0]?.n ?? 0;
    }

    test("both wait while the row is held, then get 001 and 002 with no duplicate", async () => {
        await setLastValue("POL", "20261203", 0);
        const first = await pendingOf("LOCAL", "2026-12-03");
        const second = await pendingOf("LOCAL_B", "2026-12-03");
        const holder = new Client({ connectionString: process.env.DATABASE_URL });
        await holder.connect();
        let calls: Promise<PromiseSettledResult<string | null>[]> | null = null;
        let results: PromiseSettledResult<string | null>[] | null = null;
        let waited = false;
        try {
            await holder.query("BEGIN");
            await holder.query(`SELECT last_value FROM purchase_order_number_sequences WHERE prefix = 'POL' AND period_key = '20261203' FOR UPDATE`);
            calls = Promise.allSettled([approve(first), approve(second)]);
            for (let attempt = 0; attempt < 250 && !waited; attempt += 1) {
                waited = (await sequenceWaiters(holder)) >= 2;
                if (!waited) await Bun.sleep(20);
            }
        } finally {
            await holder.query("COMMIT");
            await holder.end();
            // CODE be r1 BB-3: the in-flight approvals settle before the test leaves, also when the wait throws.
            results = await calls;
        }

        expect(waited).toBe(true);
        expect(results?.map((result) => result.status)).toEqual(["fulfilled", "fulfilled"]);
        const numbers = (results ?? []).map((result) => (result.status === "fulfilled" ? result.value : null));
        expect([...numbers].sort()).toEqual(["POL20261203001", "POL20261203002"]);
        expect(await lastValueOf("POL", "20261203")).toBe(2);
    });
});

describe("AC71 (BR16): the list sorts the new numbers by their text", () => {
    test("sort_by=po_number asc gives the fragrance, import, and local numbers in text order", async () => {
        await numberedPo("LOCAL", "POL20261204001", "2026-12-04");
        await numberedPo("LOCAL", "POL20261203001", "2026-12-03");
        await numberedPo("IMPORT", "POI20261203001", "2026-12-03");
        await numberedPo("FRAGRANCE", "FOM03122026-027", "2026-12-03");
        const viewer: RequestUser = {
            id: randomUUID(), role: "staff", email: "pnf-viewer@test.local", is_system: false,
            perms: ["purchase:po:fragrance:read", "purchase:po:import:read", "purchase:po:local:read"],
        };
        const fixture = new Set(["POL20261204001", "POL20261203001", "POI20261203001", "FOM03122026-027"]);

        const result = await list({ scope: "all", sort_by: "po_number", sort_order: "asc", take: 100 } as QueryPurchaseOrderDTO, viewer);

        expect(result.items.map((row) => row.po_number).filter((number) => number !== null && fixture.has(number)))
            .toEqual(["FOM03122026-027", "POI20261203001", "POL20261203001", "POL20261204001"]);
    });
});

// Route tests: the controller writes the activity log, the route checks the keys (T02).
const envelope = z.object({ status: z.literal("success"), data: ResponsePurchaseOrderSchema });
const errorBody = z.object({ code: z.string(), message: z.string() }).passthrough();
const token = (perms: string[], email: string) => encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email });
const post = async (accessToken: string, slug: string, action: "submit" | "approve", body: Record<string, unknown>) =>
    // PU3 BR2: the approve is multipart with the fixture document; the submit stays JSON.
    app.request(`/api/app/purchase/po/${slug}/${action}`, action === "approve"
        ? { method: "POST", headers: { Authorization: `Bearer ${accessToken}` }, body: approveForm(body) }
        : {
            method: "POST",
            headers: { "content-type": "application/json", Authorization: `Bearer ${accessToken}` },
            body: JSON.stringify(body),
        });
const activityCount = (email: string) => prisma.loggingActivity.count({ where: { email } });
const registryCount = (slug: string) => prisma.purchaseOrderNumber.count({ where: { po: { slug } } });
const changeCount = (slug: string, type: "SUBMITTED" | "APPROVED") => prisma.purchaseOrderChange.count({ where: { po: { slug }, type } });

/** Rewrites the stored replay of `slug` and `action` as a pre-release snapshot: an old number, no `number_series`. */
async function storeAsPreRelease(slug: string, action: "submit" | "approve"): Promise<unknown> {
    const row = await prisma.purchaseOrderDecisionRequest.findFirstOrThrow({ where: { po: { slug }, idempotency_scope: { contains: `:${action}:` } } });
    const { number_series: _dropped, ...rest } = row.response as Record<string, unknown>;
    const legacy = { ...rest, po_number: "PO-202612-000001" };
    await prisma.purchaseOrderDecisionRequest.update({ where: { id: row.id }, data: { response: legacy } });
    return legacy;
}

describe("route: approve and submit (AC15, AC47, AC48, AC51, AC57, AC58, AC69)", () => {
    test("AC15: approve of a fragrance PO without a fragrance prefix is 409 PURCHASE_FRAGRANCE_PREFIX_NOT_SET", async () => {
        const po = await pendingOf("FRAGRANCE", "2026-12-03");

        const res = await post(await token(["purchase:po:fragrance:approve"], APPROVER), po.slug, "approve", { expected_version: po.version, idempotency_key: randomUUID() });

        expect(res.status).toBe(409);
        expect(errorBody.parse(await res.json())).toMatchObject({ code: "PURCHASE_FRAGRANCE_PREFIX_NOT_SET", message: PREFIX_NOT_SET });
        expect(await stateOf(po.slug)).toEqual({ status: "PENDING_APPROVAL", version: po.version, po_number: null });
        expect(await activityCount(APPROVER)).toBe(0);
    });

    test("AC47: with the PO approval off, submit with only the local order key is 403; the PO stays DRAFT with no number", async () => {
        const slug = await draftOf("LOCAL", "2026-12-04");
        setApprovalFlag(false);

        const res = await post(await token(["purchase:po:local:read", "purchase:po:local:order"], SUBMITTER), slug, "submit", { expected_version: 1, idempotency_key: randomUUID() });

        expect(res.status).toBe(403);
        expect(errorBody.parse(await res.json()).code).toBe("FORBIDDEN");
        expect(await stateOf(slug)).toEqual({ status: "DRAFT", version: 1, po_number: null });
        expect(await lastValueOf("POL", "20261204")).toBeNull();
    });

    test("AC48: the creator of an import PO who holds the import approve key gets 403 and no number", async () => {
        const po = await pendingOf("IMPORT", "2026-12-03");

        const res = await post(await token(["purchase:po:import:approve"], CREATOR), po.slug, "approve", { expected_version: po.version, idempotency_key: randomUUID() });

        expect(res.status).toBe(403);
        expect(errorBody.parse(await res.json()).code).toBe("FORBIDDEN");
        expect(await stateOf(po.slug)).toEqual({ status: "PENDING_APPROVAL", version: po.version, po_number: null });
        expect(await lastValueOf("POI", "20261203")).toBeNull();
    });

    test("AC51: with no fragrance prefix and the PO approval off, a fragrance submit is 409 and writes nothing", async () => {
        const slug = await draftOf("FRAGRANCE", "2026-12-03");
        setApprovalFlag(false);
        const sequencesBefore = await prisma.purchaseOrderNumberSequence.count();

        const res = await post(await token(["purchase:po:fragrance:order", "purchase:po:fragrance:publish"], SUBMITTER), slug, "submit", { expected_version: 1, idempotency_key: randomUUID() });

        expect(res.status).toBe(409);
        expect(errorBody.parse(await res.json())).toMatchObject({ code: "PURCHASE_FRAGRANCE_PREFIX_NOT_SET", message: PREFIX_NOT_SET });
        expect(await stateOf(slug)).toEqual({ status: "DRAFT", version: 1, po_number: null });
        expect(await prisma.purchaseApproval.count({ where: { purchase_order: { slug } } })).toBe(0);
        expect(await changeCount(slug, "SUBMITTED")).toBe(0);
        expect(await registryCount(slug)).toBe(0);
        expect(await prisma.purchaseOrderNumberSequence.count()).toBe(sequencesBefore);
        expect(await activityCount(SUBMITTER)).toBe(0);
    });

    test("AC57: approve with key K gives POI20261203001 once; the same request again returns the same response and writes nothing", async () => {
        const po = await pendingOf("IMPORT", "2026-12-03");
        const approveToken = await token(["purchase:po:import:approve"], APPROVER);
        const body = { expected_version: po.version, idempotency_key: randomUUID() };

        const first = await post(approveToken, po.slug, "approve", body);

        expect(first.status).toBe(200);
        const firstBody: unknown = await first.json();
        expect(envelope.parse(firstBody).data).toMatchObject({ status: "ORDERED", po_number: "POI20261203001", version: po.version + 1 });
        const counts = async () => ({
            version: (await stateOf(po.slug)).version,
            approved: await changeCount(po.slug, "APPROVED"),
            logs: await activityCount(APPROVER),
            registry: await registryCount(po.slug),
            lastValue: await lastValueOf("POI", "20261203"),
        });
        expect(await counts()).toEqual({ version: po.version + 1, approved: 1, logs: 1, registry: 1, lastValue: 1 });

        const replay = await post(approveToken, po.slug, "approve", body);

        expect(replay.status).toBe(200);
        expect(await replay.json()).toEqual(firstBody);
        expect(await counts()).toEqual({ version: po.version + 1, approved: 1, logs: 1, registry: 1, lastValue: 1 });
    });

    test("AC58: submit with the PO approval off and key K gives POL20261204001 once; a resend changes nothing", async () => {
        const slug = await draftOf("LOCAL", "2026-12-04");
        setApprovalFlag(false);
        const publishToken = await token(["purchase:po:local:read", "purchase:po:local:order", "purchase:po:local:publish"], SUBMITTER);
        const body = { expected_version: 1, idempotency_key: randomUUID() };

        const first = await post(publishToken, slug, "submit", body);

        expect(first.status).toBe(200);
        const firstBody: unknown = await first.json();
        expect(envelope.parse(firstBody).data).toMatchObject({ status: "ORDERED", po_number: "POL20261204001", version: 3 });
        const counts = async () => ({
            version: (await stateOf(slug)).version,
            approvals: await prisma.purchaseApproval.count({ where: { purchase_order: { slug } } }),
            submitted: await changeCount(slug, "SUBMITTED"),
            approved: await changeCount(slug, "APPROVED"),
            logs: await activityCount(SUBMITTER),
            registry: await registryCount(slug),
            lastValue: await lastValueOf("POL", "20261204"),
        });
        expect(await counts()).toEqual({ version: 3, approvals: 1, submitted: 1, approved: 1, logs: 1, registry: 1, lastValue: 1 });

        const replay = await post(publishToken, slug, "submit", body);

        expect(replay.status).toBe(200);
        expect(await replay.json()).toEqual(firstBody);
        expect(await counts()).toEqual({ version: 3, approvals: 1, submitted: 1, approved: 1, logs: 1, registry: 1, lastValue: 1 });
    });

    test("AC69: approve and submit replays stored before the release (no number_series) return 200 with the stored body", async () => {
        const pending = await pendingOf("IMPORT", "2026-12-03");
        const approveToken = await token(["purchase:po:import:approve"], APPROVER);
        const approveBody = { expected_version: pending.version, idempotency_key: randomUUID() };
        expect((await post(approveToken, pending.slug, "approve", approveBody)).status).toBe(200);
        const storedApprove = await storeAsPreRelease(pending.slug, "approve");
        const draft = await draftOf("LOCAL", "2026-12-04");
        setApprovalFlag(false);
        const publishToken = await token(["purchase:po:local:read", "purchase:po:local:order", "purchase:po:local:publish"], SUBMITTER);
        const submitBody = { expected_version: 1, idempotency_key: randomUUID() };
        expect((await post(publishToken, draft, "submit", submitBody)).status).toBe(200);
        const storedSubmit = await storeAsPreRelease(draft, "submit");

        const approveReplay = await post(approveToken, pending.slug, "approve", approveBody);
        const submitReplay = await post(publishToken, draft, "submit", submitBody);

        expect(approveReplay.status).toBe(200);
        expect(((await approveReplay.json()) as { data: unknown }).data).toEqual(storedApprove);
        expect(submitReplay.status).toBe(200);
        expect(((await submitReplay.json()) as { data: unknown }).data).toEqual(storedSubmit);
        expect(await activityCount(APPROVER)).toBe(1);
        expect(await activityCount(SUBMITTER)).toBe(1);
    });
});
