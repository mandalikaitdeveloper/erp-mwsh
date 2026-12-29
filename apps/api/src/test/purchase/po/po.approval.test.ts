import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "pg";
import prisma from "../../../config/prisma.js";
import { insertInitialPoEta } from "../../../modules/application/purchase/internal/purchase-order-eta.shared.js";
import { createDraft, detail, listApprovals } from "../../../modules/application/purchase/po/po.service.js";
import { approvePurchaseOrderData as approvePurchaseOrder, requestCorrectionData as requestPurchaseOrderCorrection, submitCompleteDraft as submitPurchaseOrder } from "./po-gate.fixture.js";
import type { QueryPurchaseOrderApprovalDTO } from "@erp/shared/purchase/po/po.schema";
import type { RequestUser } from "../../../types/index.js";

import { poItemFixture } from "./po-item.fixture.js";
const PREFIX = `PA${Date.now().toString(36).slice(-8)}-`;
const creatorEmail = "Creator@Example.test";
const submitterEmail = "Submitter@Example.test";
const approverEmail = "approver@example.test";

const actor = (perms: string[] = [], email = approverEmail): RequestUser => ({
    id: `approval-${Math.random().toString(36).slice(2)}`,
    role: "staff",
    perms,
    email,
    is_system: false,
});

const approvalQuery = (overrides: Partial<QueryPurchaseOrderApprovalDTO> = {}): QueryPurchaseOrderApprovalDTO => ({
    page: 1,
    take: 25,
    sort_by: "submitted_at",
    sort_order: "desc",
    ...overrides,
});

const createdPoIds: string[] = [];
const createdSupplierIds: number[] = [];
const itemFixture = poItemFixture(PREFIX);
const createdWarehouseIds: string[] = [];

const cleanupFixtures = async (): Promise<void> => {
    const staleSuppliers = await prisma.supplier.findMany({ where: { code: { startsWith: PREFIX } }, select: { id: true } });
    const supplierIds = [...new Set([...createdSupplierIds, ...staleSuppliers.map((supplier) => supplier.id)])];
    const stalePos = await prisma.purchaseOrder.findMany({ where: { supplier_id: { in: supplierIds } }, select: { id: true } });
    const poIds = [...new Set([...createdPoIds, ...stalePos.map((po) => po.id)])];
    // CODE be r1 BB-3: the approvals of this file write the POL series of their PO date; remove those rows too.
    const periodKeys = [...new Set((await prisma.purchaseOrder.findMany({ where: { id: { in: poIds } }, select: { po_date: true } }))
        .map((po) => po.po_date.toISOString().slice(0, 10).replaceAll("-", "")))];
    if (poIds.length > 0) {
        await prisma.purchaseApprovalCorrection.deleteMany({ where: { approval: { purchase_order_id: { in: poIds } } } });
        await prisma.purchaseOrderSignedDocument.deleteMany({ where: { po_id: { in: poIds } } });
        await prisma.purchaseApproval.deleteMany({ where: { purchase_order_id: { in: poIds } } });
        await prisma.purchaseOrderChange.deleteMany({ where: { po_id: { in: poIds } } });
        // PU4 T12: the PO ETA row restricts its PO.
        await prisma.purchaseTrackingPoEta.deleteMany({ where: { po_id: { in: poIds } } });
        await prisma.purchaseOrderPaymentTerm.deleteMany({ where: { po_id: { in: poIds } } });
        await prisma.purchaseOrderCharge.deleteMany({ where: { po_id: { in: poIds } } });
        await prisma.purchaseOrderItem.deleteMany({ where: { po_id: { in: poIds } } });
        await prisma.purchaseOrder.deleteMany({ where: { id: { in: poIds } } });
        await prisma.purchaseOrderNumberSequence.deleteMany({ where: { prefix: { in: ["POL", "POI"] }, period_key: { in: periodKeys } } });
    }
    await itemFixture.cleanup();
    if (supplierIds.length > 0) {
        await prisma.supplier.deleteMany({ where: { id: { in: supplierIds } } });
    }
    await prisma.warehouse.deleteMany({ where: { id: { in: createdWarehouseIds } } });
};

beforeEach(async () => {
    await cleanupFixtures();
    createdPoIds.length = 0;
    createdSupplierIds.length = 0;
    createdWarehouseIds.length = 0;
});

afterEach(cleanupFixtures);

const seedPendingPo = async (category: "LOCAL" | "IMPORT", submitter = submitterEmail): Promise<string> => {
    const suffix = `${PREFIX}${createdPoIds.length}`;
    const supplier = await prisma.supplier.create({
        data: {
            code: suffix,
            slug: suffix.toLowerCase(),
            name: suffix,
            source: category,
            currency: "IDR",
            updated_by: creatorEmail,
        },
    });
    createdSupplierIds.push(supplier.id);
    const rm = await itemFixture.createItem(`${suffix}-RM`);
    await itemFixture.linkSupplier(rm.id, supplier.id, 1000);
    const draft = await createDraft({
        supplier_slug: supplier.slug,
        po_date: new Date(),
        items: [itemFixture.itemLine(rm, { ordered_qty: 1, manual_qty: 1, manual_reason: "Approval scope fixture", unit_price: 1000, allocations: [] })],
    }, { id: "system", role: "staff", perms: [], email: creatorEmail, is_system: true }, undefined, creatorEmail);
    const warehouse = await prisma.warehouse.create({
        data: { slug: `${suffix}-WH`.toLowerCase(), name: `${suffix} warehouse`, type: ["RAW_MATERIAL"], updated_by: creatorEmail },
    });
    createdWarehouseIds.push(warehouse.id);
    const persisted = await prisma.purchaseOrder.update({
        where: { slug: draft.slug },
        data: { destination_warehouse_id: warehouse.id, created_by: creatorEmail },
        select: { id: true },
    });
    createdPoIds.push(persisted.id);
    await submitPurchaseOrder(draft.slug, { expected_version: 1 }, { id: "system", role: "staff", perms: [], email: submitter, is_system: true }, submitter);
    return draft.slug;
};

describe("Purchase Order approval inbox scopes", () => {
    test("requires listApprovals service to apply approve-category scope and hydrate pending submission", async () => {
        const localSlug = await seedPendingPo("LOCAL");
        const importSlug = await seedPendingPo("IMPORT");
        const result = await listApprovals(
            approvalQuery(),
            actor(["purchase:po:local:approve"]),
        );

        expect(result.items.map((item) => item.slug)).toContain(localSlug);
        expect(result.items.map((item) => item.slug)).not.toContain(importSlug);
        expect(result.items.every((item) => item.status === "PENDING_APPROVAL")).toBe(true);
        expect(result.items.every((item) => item.pending_submission !== null)).toBe(true);
        expect(result.items.every((item) => item.approvals === undefined)).toBe(true);
    });

    test("returns an empty page for zero approve scope and an out-of-scope category", async () => {
        await seedPendingPo("LOCAL");
        const noScope = await listApprovals(approvalQuery(), actor());
        const outsideScope = await listApprovals(
            approvalQuery({ category: "IMPORT" }),
            actor(["purchase:po:local:approve"]),
        );

        expect(noScope).toMatchObject({ items: [], total: 0 });
        expect(outsideScope).toMatchObject({ items: [], total: 0 });
    });

    test("excludes creator and pending submitter case-insensitively", async () => {
        await seedPendingPo("LOCAL", "SUBMITTER@EXAMPLE.TEST");
        const result = await listApprovals(
            approvalQuery(),
            actor(["purchase:po:local:approve"], "submitter@example.test"),
        );
        expect(result.items).toHaveLength(0);
    });

    test("never includes non-pending lifecycle statuses", async () => {
        const slug = await seedPendingPo("LOCAL");
        await prisma.purchaseOrder.update({ where: { slug }, data: { status: "ORDERED" } });
        const result = await listApprovals(approvalQuery(), actor(["purchase:po:local:approve"]));
        expect(result.items).toHaveLength(0);
    });

    test("supports submitted_at ordering and stable pagination", async () => {
        await seedPendingPo("LOCAL");
        await Bun.sleep(5);
        await seedPendingPo("LOCAL");
        const firstPage = await listApprovals(approvalQuery({ take: 1, sort_order: "asc" }), actor(["purchase:po:local:approve"]));
        const secondPage = await listApprovals(approvalQuery({ page: 2, take: 1, sort_order: "asc" }), actor(["purchase:po:local:approve"]));

        expect(firstPage.total).toBe(2);
        expect(firstPage.items).toHaveLength(1);
        expect(secondPage.items).toHaveLength(1);
        expect(firstPage.items[0]?.slug).not.toBe(secondPage.items[0]?.slug);
    });
});

describe("Purchase Order approval numbering", () => {
    const approveActor = actor(["purchase:po:local:approve"], approverEmail);

    test("does not issue a number on submit and records no po_number in SUBMITTED", async () => {
        const slug = await seedPendingPo("LOCAL");
        const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug } });
        const change = await prisma.purchaseOrderChange.findFirstOrThrow({
            where: { po_id: po.id, type: "SUBMITTED" },
            orderBy: { created_at: "desc" },
        });

        expect(po.status).toBe("PENDING_APPROVAL");
        expect(po.po_number).toBeNull();
        expect(change.after).not.toHaveProperty("po_number");
    });

    test("issues the number only on approval and records it in APPROVED", async () => {
        const slug = await seedPendingPo("LOCAL");
        const approved = await approvePurchaseOrder(
            slug,
            { expected_version: 2, expected_exchange_rate_history_id: null },
            approveActor,
            approverEmail,
        );
        const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug } });
        const change = await prisma.purchaseOrderChange.findFirstOrThrow({
            where: { po_id: po.id, type: "APPROVED" },
            orderBy: { created_at: "desc" },
        });

        // BR1, BR3: a local PO gets POL, the PO date as YYYYMMDD, and a 3-digit value.
        expect(approved.po_number).toMatch(new RegExp(`^POL${po.po_date.toISOString().slice(0, 10).replaceAll("-", "")}\\d{3}$`));
        expect(po.po_number).toBe(approved.po_number);
        expect(change.after).toMatchObject({ po_number: approved.po_number });
    });

    test("does not burn a number when correction returns the PO to DRAFT", async () => {
        const slug = await seedPendingPo("LOCAL");
        await requestPurchaseOrderCorrection(
            slug,
            { expected_version: 2, reason: "Perbaiki dokumen" },
            approveActor,
            approverEmail,
        );
        const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug } });
        expect(po.status).toBe("DRAFT");
        expect(po.po_number).toBeNull();
    });

    // PU4 T12, BR19 (data.md → Writers of the ETA row): the ORDERED transition writes the first and latest PO ETA.
    test("writes the PO ETA row with the PO ETA as first and latest ETA when the PO has an ETA", async () => {
        const slug = await seedPendingPo("LOCAL");
        await prisma.purchaseOrder.update({ where: { slug }, data: { expected_delivery_date: new Date("2027-01-10T00:00:00.000Z") } });

        await approvePurchaseOrder(slug, { expected_version: 2, expected_exchange_rate_history_id: null }, approveActor, approverEmail);

        const row = await prisma.purchaseTrackingPoEta.findFirstOrThrow({ where: { po: { slug } } });
        expect([row.initial_eta_date.toISOString().slice(0, 10), row.eta_date.toISOString().slice(0, 10), row.version, row.updated_by])
            .toEqual(["2027-01-10", "2027-01-10", 1, approverEmail]);
    });

    // PU1 BR6: approve runs the completeness gate again, so a PO without an ETA is refused before the ETA writer runs.
    test("approve of a PO without an ETA answers 422 PO_INCOMPLETE and writes no PO ETA row", async () => {
        const slug = await seedPendingPo("LOCAL");
        // The gate fills an ETA before submit; a direct write clears it.
        await prisma.purchaseOrder.update({ where: { slug }, data: { expected_delivery_date: null } });

        await expect(
            approvePurchaseOrder(slug, { expected_version: 2, expected_exchange_rate_history_id: null }, approveActor, approverEmail),
        ).rejects.toMatchObject({
            statusCode: 422,
            code: "PO_INCOMPLETE",
            details: { missing: expect.arrayContaining(["expected_delivery_date"]) },
        });

        expect(await prisma.purchaseTrackingPoEta.count({ where: { po: { slug } } })).toBe(0);
        const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug }, select: { status: true } });
        expect(po.status).toBe("PENDING_APPROVAL");
    });

    // PU4 T12, BR19: the writer itself writes nothing for a null ETA.
    test("insertInitialPoEta writes nothing for a null ETA", async () => {
        const slug = await seedPendingPo("LOCAL");
        const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug }, select: { id: true } });

        await prisma.$transaction((tx) => insertInitialPoEta(tx, po.id, null, approverEmail));

        expect(await prisma.purchaseTrackingPoEta.count({ where: { po_id: po.id } })).toBe(0);
    });

    test("keeps a PO ETA row that exists already (ON CONFLICT DO NOTHING)", async () => {
        const slug = await seedPendingPo("LOCAL");
        const po = await prisma.purchaseOrder.update({ where: { slug }, data: { expected_delivery_date: new Date("2027-01-10T00:00:00.000Z") } });
        await prisma.purchaseTrackingPoEta.create({ data: {
            po_id: po.id, initial_eta_date: new Date("2027-01-05T00:00:00.000Z"), eta_date: new Date("2027-01-07T00:00:00.000Z"), version: 3, updated_by: "seed@test.local",
        } });

        await approvePurchaseOrder(slug, { expected_version: 2, expected_exchange_rate_history_id: null }, approveActor, approverEmail);

        const row = await prisma.purchaseTrackingPoEta.findFirstOrThrow({ where: { po_id: po.id } });
        expect([row.initial_eta_date.toISOString().slice(0, 10), row.eta_date.toISOString().slice(0, 10), row.version, row.updated_by])
            .toEqual(["2027-01-05", "2027-01-07", 3, "seed@test.local"]);
    });

    // N3 (D13, D14): inside the service the sequence row serializes the writers, so only a direct SQL
    // writer that skips it can hit the series guard. The guard conflict of an automatic number is 409
    // PURCHASE_ORDER_NUMBER_TAKEN without a field, the transaction writes nothing, and a retry takes
    // the next value. The SQL writer holds `-A`, another text of the candidate value, so the older
    // equivalence guard does not match it; the approve waits on the advisory lock of the series guard.
    test("N3: a direct SQL writer of the same series value makes approve wait, then 409 without a field; a retry takes 002", async () => {
        const slug = await seedPendingPo("LOCAL");
        const pending = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug }, select: { id: true, version: true, po_date: true } });
        const otherSlug = await seedPendingPo("LOCAL");
        const other = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: otherSlug }, select: { id: true } });
        const periodKey = pending.po_date.toISOString().slice(0, 10).replaceAll("-", "");
        // The candidate is the first value of the day: no sequence row, and no registry row of the series.
        await prisma.purchaseOrderNumberSequence.deleteMany({ where: { prefix: "POL", period_key: periodKey } });
        expect(await prisma.purchaseOrderNumber.count({ where: { series_key: `POL:${periodKey}` } })).toBe(0);
        const holder = new Client({ connectionString: process.env.DATABASE_URL });
        await holder.connect();
        let approving: Promise<{ statusCode?: number; code?: string; message?: string; details?: unknown } | null> | null = null;
        let error: { statusCode?: number; code?: string; message?: string; details?: unknown } | null = null;
        let waited = false;
        try {
            await holder.query("BEGIN");
            await holder.query(
                `INSERT INTO purchase_order_numbers (po_number, po_id, current_po_id, assigned_at, assigned_by, retired_at, retired_by)
                 VALUES ($1, $2, NULL, NOW(), $3, NOW(), $3)`,
                [`POL${periodKey}001-A`, other.id, creatorEmail],
            );
            approving = approvePurchaseOrder(slug, { expected_version: pending.version, expected_exchange_rate_history_id: null }, approveActor, approverEmail)
                .then(() => null, (reason: unknown) => reason as { statusCode?: number; code?: string; message?: string; details?: unknown });
            for (let attempt = 0; attempt < 250 && !waited; attempt += 1) {
                waited = (await seriesGuardWaiters(holder)) >= 1;
                if (!waited) await Bun.sleep(20);
            }
        } finally {
            await holder.query("COMMIT");
            await holder.end();
            // CODE be r1 BB-3: the in-flight approve settles before the test leaves, also when the wait throws.
            error = await approving;
        }

        expect(waited).toBe(true);
        expect(error).toMatchObject({ statusCode: 409, code: "PURCHASE_ORDER_NUMBER_TAKEN", message: "Nomor PO sudah dipakai" });
        expect(error?.details).toBeUndefined();
        expect(await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: pending.id }, select: { status: true, version: true, po_number: true } }))
            .toEqual({ status: "PENDING_APPROVAL", version: pending.version, po_number: null });
        expect(await prisma.purchaseOrderChange.count({ where: { po_id: pending.id, type: "APPROVED" } })).toBe(0);
        expect(await prisma.purchaseOrderNumberSequence.findUnique({ where: { prefix_period_key: { prefix: "POL", period_key: periodKey } } })).toBeNull();
        expect((await prisma.purchaseOrderNumber.findMany({ where: { series_key: `POL:${periodKey}` }, select: { po_id: true } })).map((row) => row.po_id))
            .toEqual([other.id]);

        const retried = await approvePurchaseOrder(slug, { expected_version: pending.version, expected_exchange_rate_history_id: null }, approveActor, approverEmail);

        expect(retried.po_number).toBe(`POL${periodKey}002`);
    });
});

/** Backends of this database that wait on the advisory lock of the series guard (namespace 7302003, L153). */
async function seriesGuardWaiters(holder: Client): Promise<number> {
    const rows = await holder.query<{ n: number }>(
        `SELECT COUNT(*)::int AS n FROM pg_locks lock
         JOIN pg_database db ON db.oid = lock.database
         WHERE db.datname = current_database() AND lock.locktype = 'advisory' AND NOT lock.granted AND lock.classid = 7302003`);
    return rows.rows[0]?.n ?? 0;
}

describe("Purchase Order approval separation of duties", () => {
    test("rejects the submitter and creator, including mixed-case addresses", async () => {
        const submitterSlug = await seedPendingPo("LOCAL", "Submitter@Example.test");
        await expect(
            approvePurchaseOrder(
                submitterSlug,
                { expected_version: 2, expected_exchange_rate_history_id: null },
                actor(["purchase:po:local:approve"], "submitter@example.test"),
                "submitter@example.test",
            ),
        ).rejects.toMatchObject({ statusCode: 403 });

        const creatorSlug = await seedPendingPo("LOCAL", "other-submitter@example.test");
        await expect(
            approvePurchaseOrder(
                creatorSlug,
                { expected_version: 2, expected_exchange_rate_history_id: null },
                actor(["purchase:po:local:approve"], "creator@example.TEST"),
                "creator@example.TEST",
            ),
        ).rejects.toMatchObject({ statusCode: 403 });
    });

    test("allows a third-party approver", async () => {
        const slug = await seedPendingPo("LOCAL", "other-submitter@example.test");
        const approved = await approvePurchaseOrder(
            slug,
            { expected_version: 2, expected_exchange_rate_history_id: null },
            actor(["purchase:po:local:approve"], "third-party@example.test"),
            "third-party@example.test",
        );
        expect(approved.status).toBe("ORDERED");
        expect(approved.po_number).toBeTruthy();
    });

    test("rejects the submitter and creator from requesting correction", async () => {
        const submitterSlug = await seedPendingPo("LOCAL", "Submitter@Example.test");
        await expect(
            requestPurchaseOrderCorrection(
                submitterSlug,
                { expected_version: 2, reason: "Perlu revisi" },
                actor(["purchase:po:local:approve"], "submitter@example.test"),
                "submitter@example.test",
            ),
        ).rejects.toMatchObject({
            statusCode: 403,
            message: "Pembuat atau pengaju PO tidak dapat meminta koreksi pada PO yang sama",
        });

        const creatorSlug = await seedPendingPo("LOCAL", "other-submitter@example.test");
        await expect(
            requestPurchaseOrderCorrection(
                creatorSlug,
                { expected_version: 2, reason: "Perlu revisi" },
                actor(["purchase:po:local:approve"], "creator@example.TEST"),
                "creator@example.TEST",
            ),
        ).rejects.toMatchObject({ statusCode: 403 });
    });

});

describe("Purchase Order approval timeline parser", () => {
    test("maps submit and approve changes without emitting a legacy ORDERED entry", async () => {
        const slug = await seedPendingPo("LOCAL");
        const approved = await approvePurchaseOrder(
            slug,
            { expected_version: 2, expected_exchange_rate_history_id: null },
            actor(["purchase:po:local:approve"]),
            approverEmail,
        );
        expect(approved.timeline?.map((entry) => entry.type)).toEqual(["SUBMITTED", "APPROVED"]);
        expect(approved.timeline?.[0]?.after).not.toHaveProperty("po_number");
        expect(approved.timeline?.[1]?.after).toMatchObject({ po_number: approved.po_number });
    });
});

describe("Purchase Order approval detail hydration", () => {
    test("hydrates an empty approval history for a draft", async () => {
        const slug = await seedPendingPo("LOCAL");
        const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug }, select: { id: true } });
        await prisma.purchaseApproval.deleteMany({ where: { purchase_order_id: po.id } });
        await prisma.purchaseOrder.update({ where: { id: po.id }, data: { status: "DRAFT", version: 1 } });
        const result = await detail(slug, actor(["purchase:po:local:read"]));
        expect(result.approvals).toEqual([]);
        expect(result.pending_submission).toBeNull();
    });

    test("hydrates pending submission and approval history on detail", async () => {
        const slug = await seedPendingPo("LOCAL");
        const result = await detail(slug, actor(["purchase:po:local:read"]));
        expect(result.pending_submission).toMatchObject({ submitted_by: submitterEmail, submission_no: 1 });
        expect(result.pending_submission?.submitted_at).toBeInstanceOf(Date);
        expect(result.approvals).toHaveLength(1);
        expect(result.approvals?.[0]).toMatchObject({ decision: "PENDING", submission_no: 1 });
    });

    test("clears pending submission after correction and preserves addressed history", async () => {
        const slug = await seedPendingPo("LOCAL");
        const before = await detail(slug, actor(["purchase:po:local:read"]));
        const item = before.items?.[0];
        if (!item) throw new Error("fixture PO has no item");
        await requestPurchaseOrderCorrection(
            slug,
            { expected_version: 2, reason: "Perbaiki dokumen", corrections: [{ scope: "PO_ITEM", po_item_slug: item.slug, field: "ordered_qty", suggested_value: item.ordered_qty + 1, reason: "Lengkapi qty" }] },
            actor(["purchase:po:local:approve"]),
            approverEmail,
        );
        const result = await detail(slug, actor(["purchase:po:local:read"]));
        expect(result.pending_submission).toBeNull();
        expect(result.approvals?.[0]).toMatchObject({ decision: "CORRECTION_REQUESTED" });
        expect(result.approvals?.[0]?.corrections[0]).toMatchObject({ status: "OPEN", scope: "PO_ITEM", anchor_po_item_slug: item.slug });
    });

    test("orders multiple submissions by submission number", async () => {
        const slug = await seedPendingPo("LOCAL");
        await requestPurchaseOrderCorrection(
            slug,
            { expected_version: 2, reason: "Perbaiki dokumen" },
            actor(["purchase:po:local:approve"]),
            approverEmail,
        );
        await submitPurchaseOrder(slug, { expected_version: 3 }, { id: "system", role: "staff", perms: [], email: submitterEmail, is_system: true }, submitterEmail);
        const result = await detail(slug, actor(["purchase:po:local:read"]));
        expect(result.approvals?.map((approval) => approval.submission_no)).toEqual([1, 2]);
        expect(result.pending_submission?.submission_no).toBe(2);
    });
});
