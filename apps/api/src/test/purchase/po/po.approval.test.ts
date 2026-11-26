import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { createDraft, detail, listApprovals } from "../../../modules/application/purchase/po/po.service.js";
import { formatPurchaseDocumentNumber } from "../../../modules/application/purchase/internal/purchase-document-number.shared.js";
import { purchasePeriodKey } from "../../../modules/application/purchase/internal/purchase.coverage.shared.js";
import { approvePurchaseOrderData as approvePurchaseOrder, requestCorrectionData as requestPurchaseOrderCorrection, submitCompleteDraft as submitPurchaseOrder } from "./po-gate.fixture.js";
import type { QueryPurchaseOrderApprovalDTO } from "@erp/shared/purchase/po/po.schema";
import type { RequestUser } from "../../../types/index.js";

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
const createdRawMaterialIds: string[] = [];
const createdWarehouseIds: string[] = [];

const cleanupFixtures = async (): Promise<void> => {
    const staleSuppliers = await prisma.supplier.findMany({ where: { code: { startsWith: PREFIX } }, select: { id: true } });
    const supplierIds = [...new Set([...createdSupplierIds, ...staleSuppliers.map((supplier) => supplier.id)])];
    const stalePos = await prisma.purchaseOrder.findMany({ where: { supplier_id: { in: supplierIds } }, select: { id: true } });
    const poIds = [...new Set([...createdPoIds, ...stalePos.map((po) => po.id)])];
    if (poIds.length > 0) {
        await prisma.purchaseApprovalCorrection.deleteMany({ where: { approval: { purchase_order_id: { in: poIds } } } });
        await prisma.purchaseApproval.deleteMany({ where: { purchase_order_id: { in: poIds } } });
        await prisma.purchaseOrderChange.deleteMany({ where: { po_id: { in: poIds } } });
        await prisma.purchaseOrderPaymentTerm.deleteMany({ where: { po_id: { in: poIds } } });
        await prisma.purchaseOrderCharge.deleteMany({ where: { po_id: { in: poIds } } });
        await prisma.purchaseOrderItem.deleteMany({ where: { po_id: { in: poIds } } });
        await prisma.purchaseOrder.deleteMany({ where: { id: { in: poIds } } });
    }
    if (supplierIds.length > 0) {
        await prisma.supplierMaterial.deleteMany({ where: { supplier_id: { in: supplierIds } } });
        await prisma.supplier.deleteMany({ where: { id: { in: supplierIds } } });
    }
    await prisma.rawMaterial.deleteMany({ where: { id: { in: createdRawMaterialIds } } });
    await prisma.warehouse.deleteMany({ where: { id: { in: createdWarehouseIds } } });
};

beforeEach(async () => {
    await cleanupFixtures();
    createdPoIds.length = 0;
    createdSupplierIds.length = 0;
    createdRawMaterialIds.length = 0;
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
    const rawMaterialId = `${suffix}-RM`;
    const rawMaterial = await prisma.rawMaterial.create({
        data: {
            id: rawMaterialId,
            slug: rawMaterialId.toLowerCase(),
            barcode: rawMaterialId,
            name: rawMaterialId,
            is_others: false,
            updated_by: creatorEmail,
        },
    });
    createdRawMaterialIds.push(rawMaterial.id);
    await prisma.supplierMaterial.create({
        data: {
            supplier_id: supplier.id,
            currency: supplier.currency,
            raw_material_id: rawMaterial.id,
            unit_price: 1000,
            min_buy: 1,
            lead_time: 7,
            is_preferred: true,
        },
    });
    const draft = await createDraft({
        supplier_slug: supplier.slug,
        po_date: new Date(),
        items: [{ rm_slug: rawMaterial.slug, ordered_qty: 1, manual_qty: 1, manual_reason: "Approval scope fixture", unit_price: 1000, allocations: [] }],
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

        expect(approved.po_number).toMatch(/^PO-\d{6}-\d{4,}$/);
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

    // O3 (D13): the registry and its trigger are the last guards of the approval number. A collision
    // on inconsistent data is a conflict, not an unknown error, and the transaction writes nothing.
    test("O3: a colliding automatic number maps to 409 PURCHASE_ORDER_NUMBER_TAKEN and writes nothing", async () => {
        const slug = await seedPendingPo("LOCAL");
        const pending = await prisma.purchaseOrder.findUniqueOrThrow({
            where: { slug },
            select: { id: true, status: true, version: true, po_date: true },
        });
        // Another PO already holds the next number of the month in the registry.
        const otherSlug = await seedPendingPo("LOCAL");
        const other = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: otherSlug }, select: { id: true } });
        const periodKey = purchasePeriodKey(pending.po_date);
        const collidingNumber = formatPurchaseDocumentNumber("PO", periodKey, 10);
        const where = { document_type_period_key: { document_type: "PO" as const, period_key: periodKey } };
        const savedSequence = await prisma.purchaseDocumentSequence.findUnique({ where });
        await prisma.purchaseDocumentSequence.upsert({ where, create: { ...where.document_type_period_key, next_value: 10 }, update: { next_value: 10 } });
        await prisma.purchaseOrderNumber.create({ data: {
            po_number: collidingNumber, po_id: other.id, current_po_id: other.id,
            assigned_at: new Date(), assigned_by: creatorEmail,
        } });
        try {
            const error = await approvePurchaseOrder(
                slug,
                { expected_version: 2, expected_exchange_rate_history_id: null },
                approveActor,
                approverEmail,
            ).then(() => null, (reason: unknown) => reason as { statusCode: number; code: string; message: string });

            expect(error?.statusCode).toBe(409);
            expect(error?.code).toBe("PURCHASE_ORDER_NUMBER_TAKEN");
            expect(error?.message).toBe("Nomor PO sudah dipakai");
            const stored = await prisma.purchaseOrder.findUniqueOrThrow({
                where: { id: pending.id },
                select: { status: true, version: true, po_number: true },
            });
            expect(stored).toEqual({ status: "PENDING_APPROVAL", version: pending.version, po_number: null });
            const registry = await prisma.purchaseOrderNumber.findMany({ where: { po_number: collidingNumber }, select: { po_id: true } });
            expect(registry.map((row) => row.po_id)).toEqual([other.id]);
            expect(await prisma.purchaseDocumentSequence.findUniqueOrThrow({ where })).toMatchObject({ next_value: 10 });
            expect(await prisma.purchaseOrderChange.count({ where: { po_id: pending.id, type: "APPROVED" } })).toBe(0);
        } finally {
            await prisma.purchaseOrderNumber.deleteMany({ where: { po_number: collidingNumber } });
            if (savedSequence) await prisma.purchaseDocumentSequence.update({ where, data: { next_value: savedSequence.next_value } });
            else await prisma.purchaseDocumentSequence.delete({ where });
        }
    });
});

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
            { expected_version: 2, reason: "Perbaiki dokumen", corrections: [{ scope: "PO_ITEM", rm_slug: item.rm.slug, field: "ordered_qty", suggested_value: item.ordered_qty + 1, reason: "Lengkapi qty" }] },
            actor(["purchase:po:local:approve"]),
            approverEmail,
        );
        const result = await detail(slug, actor(["purchase:po:local:read"]));
        expect(result.pending_submission).toBeNull();
        expect(result.approvals?.[0]).toMatchObject({ decision: "CORRECTION_REQUESTED" });
        expect(result.approvals?.[0]?.corrections[0]).toMatchObject({ status: "OPEN", scope: "PO_ITEM", anchor_rm_slug: item.rm.slug });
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
