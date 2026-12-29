import prisma from "../../../../config/prisma.js";
import type { RequestUser } from "../../../../types/index.js";
import { cleanupRecipientAccounts } from "../payment/payment.fixture.js";
import { poItemFixture } from "../po-item.fixture.js";

// T40 (be-return-revise): the draft fixture of the WO return suites. A draft with lines that hold a Recommendation allocation each,
// in one unit (one APPROVER sign-off row), so a return writes one unit event and one bell per holder.
// Test code only. Every row carries the PREFIX, so `cleanupReturnFixtures` is scoped.

export const RETURN_PREFIX = "WOR-";
export const RETURN_ACTOR = "wo-return@test.local";
export const RETURN_SIGNER = "wo-return-signer@test.local";
export const RETURN_ACCOUNT_PREFIX = "wor";
export const RETURN_ACTOR_USER: RequestUser = { id: "wor-svc", role: "staff", perms: [], email: RETURN_ACTOR, is_system: true };
export const RETURN_OTHER_USER: RequestUser = { id: "wor-other", role: "staff", perms: [], email: "wo-return-other@test.local", is_system: true };
/** The WOs and the sign-off of these suites sit in 2059, far from the periods of the other files. */
export const RETURN_YEAR = 2059;
export const RETURN_MONTH = 3;

export const returnFixture = poItemFixture(RETURN_PREFIX);

export async function cleanupReturnFixtures(): Promise<void> {
    await prisma.purchaseOrderActionRequest.deleteMany({ where: { idempotency_scope: { startsWith: "po-wo-return:wor-" } } });
    await cleanupRecipientAccounts(RETURN_ACCOUNT_PREFIX);
    await prisma.recommendationUnitEvent.deleteMany({ where: { sign_off: { signer_email: RETURN_SIGNER } } });
    await prisma.rMWorkOrderChange.deleteMany({ where: { created_by: RETURN_ACTOR } });
    await prisma.purchaseOrderDeletionAudit.deleteMany({ where: { actor_email: RETURN_ACTOR } });
    await returnFixture.cleanup();
    await prisma.recommendationSignOff.deleteMany({ where: { signer_email: RETURN_SIGNER } });
    await prisma.rMWorkOrder.deleteMany({ where: { created_by: RETURN_ACTOR } });
    await prisma.supplier.deleteMany({ where: { code: { startsWith: `${RETURN_PREFIX}S-` } } });
}

/** The APPROVER sign-off row of the unit. It is ended, so the unit keys of other rows stay free. */
export async function createReturnSignOff(): Promise<string> {
    const row = await prisma.recommendationSignOff.create({
        data: {
            scope: "RM_GROUP", planning_group: "FFO", month: RETURN_MONTH, year: RETURN_YEAR, fingerprint: "f".repeat(64), signer_account_id: "wor-signer",
            signer_email: RETURN_SIGNER, signer_name: "WOR signer", role: "APPROVER", ended_at: new Date(), ended_by: RETURN_SIGNER, end_reason: "REVOKED",
        },
    });
    return row.id;
}

export type ReturnLineSeed = {
    /** The WO quantity and the allocated quantity (item unit). */
    qty: number;
    /** The line quantity in the line unit; default `qty` (ratio 1:1). */
    ordered?: number;
    manual?: number;
    ratio?: [number, number];
    /** `false` gives a legacy allocation (no sign-off) instead of a Recommendation allocation. */
    recommendation?: boolean;
};

export type SeededReturnDraft = {
    poId: string;
    slug: string;
    supplierId: number;
    signOffId: string;
    lines: Array<{ id: string; slug: string; workOrderId: number; allocationId: string; itemId: string }>;
};

/** A DRAFT PO of one line per seed, each with its own item and WO and one allocation. */
export async function seedReturnDraft(lines: readonly ReturnLineSeed[], options: { version?: number; signOffId?: string; supplierId?: number } = {}): Promise<SeededReturnDraft> {
    const tag = crypto.randomUUID().slice(0, 8);
    const supplierId = options.supplierId ?? (await returnFixture.createSupplier(tag)).id;
    const signOffId = options.signOffId ?? (await createReturnSignOff());
    const po = await prisma.purchaseOrder.create({
        data: {
            slug: `${RETURN_PREFIX}po-${tag}`.toLowerCase(), supplier_id: supplierId, source: "FORECAST_WORK_ORDER", status: "DRAFT", currency: "IDR", exchange_rate: 1,
            version: options.version ?? 1, po_date: new Date(), total_amount: 0, total_amount_idr: 0, supplier_payable_amount: 0, supplier_payable_amount_idr: 0,
            created_by: RETURN_ACTOR, updated_by: RETURN_ACTOR,
        },
    });
    const made: SeededReturnDraft["lines"] = [];
    for (const [index, seed] of lines.entries()) {
        const item = await returnFixture.createItem(`${RETURN_PREFIX}${tag}-${index}`);
        const wo = await prisma.rMWorkOrder.create({
            data: { item_id: item.id, item_type: "RM", month: RETURN_MONTH, year: RETURN_YEAR, quantity: seed.qty, status: "APPROVED", approved_by: RETURN_ACTOR, approved_at: new Date(), created_by: RETURN_ACTOR },
        });
        const line = await prisma.purchaseOrderItem.create({
            data: {
                slug: `${RETURN_PREFIX}line-${tag}-${index}`.toLowerCase(), po_id: po.id, item_id: item.id, item_type: "RM", unit_id: item.unitId,
                item_unit_ratio_n: seed.ratio?.[0] ?? 1, item_unit_ratio_d: seed.ratio?.[1] ?? 1, rm_code_snapshot: item.sku, rm_name_snapshot: `${RETURN_PREFIX}${tag}-${index}`,
                rm_uom_snapshot: "KG", ordered_qty: seed.ordered ?? seed.qty, manual_qty: seed.manual ?? 0, manual_reason: seed.manual ? "Tambahan manual" : null, unit_price: 1000,
            },
        });
        const allocation = await prisma.pOWorkOrderAllocation.create({
            data: {
                work_order_id: wo.id, po_item_id: line.id, allocated_qty: seed.qty, created_by: RETURN_ACTOR,
                ...(seed.recommendation === false ? {} : { recommendation_sign_off_id: signOffId, work_order_priority: "NON_PRIORITY" as const }),
            },
        });
        made.push({ id: line.id, slug: line.slug, workOrderId: wo.id, allocationId: allocation.id, itemId: item.id });
    }
    return { poId: po.id, slug: po.slug, supplierId, signOffId, lines: made };
}
