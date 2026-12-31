import { randomUUID } from "node:crypto";
import type { RMWorkOrderPriority, SupplierCurrency } from "@prisma/client";
import type { z } from "zod";
import { currentPeriodMonth } from "@erp/shared/lib/period-month";
import type { RequestSupplierChangePreviewSchema, RequestSupplierChangeSchema } from "@erp/shared/purchase/po/supplier-change/supplier-change.schema";
import prisma from "../../../../config/prisma.js";
import type { RequestUser } from "../../../../types/index.js";
import { poItemFixture, type PoItemRef } from "../po-item.fixture.js";

// The base data of draft-move-panel README → Acceptance criteria: DPO-A of supplier A (IDR) holds Box UK S 7,000 at Rp1,000 and Box UK L
// 2,000 at Rp1,500. Both lines hold a full Recommendation allocation, unless a test asks for `manual` or `legacy`. Supplier B links
// Box UK S at Rp900. Test code only; each suite gives its own prefix and WO year.

export type Allocation = "recommendation" | "legacy" | "manual";
export type Ref = { id: string; slug: string };
export type SupplierRef = { id: number; slug: string; name: string };

export function moveLinesFixture(prefix: string, actorId: string) {
    const fixture = poItemFixture(prefix);
    const actorEmail = `${actorId}@test.local`;
    const signerEmail = `${actorId}-signer@test.local`;
    const actor: RequestUser = { id: actorId, role: "staff", perms: [], email: actorEmail, is_system: true };
    // The PO date rule accepts the first day of the current business month for a draft with and without a WO of that month.
    const [year, month] = currentPeriodMonth().split("-").map(Number) as [number, number];
    const poDate = new Date(Date.UTC(year, month - 1, 1));
    const tagOf = (): string => randomUUID().slice(0, 8);
    const slugOf = (name: string): string => `${prefix}${name}-${tagOf()}`.toLowerCase();

    async function cleanup(): Promise<void> {
        await prisma.purchaseOrderActionRequest.deleteMany({ where: { idempotency_scope: { startsWith: `po-supplier-change:${actorId}` } } });
        await prisma.recommendationUnitEvent.deleteMany({ where: { OR: [{ actor_email: actorEmail }, { sign_off: { signer_email: signerEmail } }] } });
        await prisma.loggingActivity.deleteMany({ where: { email: actorEmail } });
        await fixture.cleanup();
        await prisma.recommendationSignOff.deleteMany({ where: { signer_email: signerEmail } });
        await prisma.rMWorkOrder.deleteMany({ where: { created_by: actorEmail } });
        await prisma.purchaseChargeCategory.deleteMany({ where: { slug: `${prefix}category`.toLowerCase() } });
        await prisma.supplier.deleteMany({ where: { code: { startsWith: `${prefix.toUpperCase()}S-` } } });
    }

    async function makeWorkOrder(itemId: string, quantity: number, source: "GENERAL" | "DISCONTINUE" = "GENERAL"): Promise<number> {
        const row = await prisma.rMWorkOrder.create({
            data: { item_id: itemId, item_type: "RM", month, year, quantity, status: "APPROVED", approved_by: actorEmail, approved_at: new Date(), created_by: actorEmail, source },
        });
        return row.id;
    }

    async function makeSignOff(): Promise<string> {
        const row = await prisma.recommendationSignOff.create({
            data: {
                scope: "RM_GROUP", planning_group: "FFO", month, year, fingerprint: "f".repeat(64), signer_account_id: actorId, signer_email: signerEmail, signer_name: "Signer",
                role: "APPROVER", ended_at: new Date(), ended_by: signerEmail, end_reason: "REVOKED",
            },
        });
        return row.id;
    }

    async function makeDraft(supplier: SupplierRef, name: string, options: { currency?: SupplierCurrency; rate?: number; notes?: string | null } = {}): Promise<Ref> {
        return prisma.purchaseOrder.create({
            data: {
                slug: slugOf(name), supplier_id: supplier.id, source: "MANUAL", status: "DRAFT", currency: options.currency ?? "IDR", exchange_rate: options.rate ?? 1, version: 1,
                po_date: poDate, notes: options.notes ?? null, total_amount: 0, total_amount_idr: 0, supplier_payable_amount: 0, supplier_payable_amount_idr: 0,
                created_by: actorEmail, updated_by: actorEmail,
            },
            select: { id: true, slug: true },
        });
    }

    async function addLine(draft: Ref, item: PoItemRef, name: string, qty: number, price: number, allocation: { woId: number; signOffId: string | null; priority?: RMWorkOrderPriority } | null): Promise<Ref> {
        const unit = await prisma.unit.findUniqueOrThrow({ where: { id: item.unitId } });
        const line = await prisma.purchaseOrderItem.create({
            data: {
                slug: slugOf(`line-${name.replaceAll(" ", "-")}`), po_id: draft.id, item_id: item.id, item_type: "RM", unit_id: item.unitId, item_unit_ratio_n: 1, item_unit_ratio_d: 1,
                rm_code_snapshot: item.sku, rm_name_snapshot: name, rm_uom_snapshot: unit.name, ordered_qty: qty, cancelled_qty: 0, manual_qty: allocation === null ? qty : 0,
                manual_reason: allocation === null ? "Stok" : null, unit_price: price, unit_price_idr: price, line_total: qty * price, line_total_idr: qty * price,
            },
            select: { id: true, slug: true },
        });
        if (allocation !== null) {
            await prisma.pOWorkOrderAllocation.create({
                data: {
                    work_order_id: allocation.woId, po_item_id: line.id, allocated_qty: qty, created_by: actorEmail, recommendation_sign_off_id: allocation.signOffId,
                    work_order_priority: allocation.signOffId === null ? null : allocation.priority ?? "PRIORITY",
                },
            });
        }
        return line;
    }

    /** The header totals and the source of a draft, as a save leaves them. */
    async function settle(draft: Ref): Promise<void> {
        const lines = await prisma.purchaseOrderItem.findMany({ where: { po_id: draft.id }, include: { allocations: true } });
        const total = lines.reduce((sum, line) => sum + line.ordered_qty.toNumber() * line.unit_price.toNumber(), 0);
        const allocated = lines.filter((line) => line.allocations.length > 0).length;
        await prisma.purchaseOrder.update({
            where: { id: draft.id },
            data: {
                source: allocated === 0 ? "MANUAL" : allocated === lines.length ? "FORECAST_WORK_ORDER" : "MIXED",
                subtotal_amount: total, subtotal_amount_idr: total, total_amount: total, total_amount_idr: total, supplier_payable_amount: total, supplier_payable_amount_idr: total,
            },
        });
    }

    async function seedDraftA(kind: Allocation = "recommendation") {
        const a: SupplierRef = await fixture.createSupplier("a");
        const b: SupplierRef = await fixture.createSupplier("b");
        const boxS = await fixture.createItem(`${prefix}box-s`);
        const boxL = await fixture.createItem(`${prefix}box-l`);
        await fixture.linkSupplier(boxS.id, a.id, 1000);
        await fixture.linkSupplier(boxL.id, a.id, 1500);
        await fixture.linkSupplier(boxS.id, b.id, 900);
        const signOffId = kind === "recommendation" ? await makeSignOff() : null;
        const woS = await makeWorkOrder(boxS.id, 7000);
        const woL = await makeWorkOrder(boxL.id, 2000);
        const draft = await makeDraft(a, "dpo-a", { notes: "Catatan asal" });
        const lineS = await addLine(draft, boxS, "Box UK S", 7000, 1000, kind === "manual" ? null : { woId: woS, signOffId });
        const lineL = await addLine(draft, boxL, "Box UK L", 2000, 1500, kind === "manual" ? null : { woId: woL, signOffId });
        await settle(draft);
        return { a, b, boxS, boxL, signOffId, woS, woL, draft, slug: draft.slug, lineS, lineL };
    }

    const setMoq = (item: PoItemRef, supplier: SupplierRef, minBuy: number | null) =>
        prisma.itemSupplier.update({ where: { item_id_supplier_id: { item_id: item.id, supplier_id: supplier.id } }, data: { min_buy: minBuy } });

    const woTotal = async (woId: number): Promise<string> =>
        ((await prisma.pOWorkOrderAllocation.aggregate({ where: { work_order_id: woId }, _sum: { allocated_qty: true } }))._sum.allocated_qty ?? 0).toString();

    /** Every row that a refused request must leave alone. */
    async function snapshot(): Promise<unknown> {
        const mine = { supplier: { code: { startsWith: `${prefix.toUpperCase()}S-` } } };
        return prisma.purchaseOrder.findMany({
            where: mine, orderBy: { id: "asc" },
            include: { items: { orderBy: { id: "asc" }, include: { allocations: { orderBy: { id: "asc" } } } }, charges: true, payment_terms: true, changes: true },
        });
    }

    return { ...fixture, cleanup, actor, actorEmail, makeWorkOrder, makeSignOff, makeDraft, addLine, settle, seedDraftA, setMoq, woTotal, snapshot };
}

export type MoveLine = { line_slug: string; quantity: number };
export type Target = { kind: "NEW" } | { kind: "EXISTING"; slug: string; expected_version: number };
type PreviewBody = z.output<typeof RequestSupplierChangePreviewSchema>;
type WriteBody = z.output<typeof RequestSupplierChangeSchema>;

export const previewOf = (supplier: SupplierRef, lines: MoveLine[], target?: Target): PreviewBody =>
    ({ expected_version: 1, supplier_slug: supplier.slug, lines, ...(target ? { target } : {}) });
export const writeOf = (supplier: SupplierRef, lines: MoveLine[], options: { target?: Target; note?: string; key?: string } = {}): WriteBody =>
    ({ ...previewOf(supplier, lines, options.target), note: options.note ?? "", idempotency_key: options.key ?? randomUUID() });
export const existing = (draft: Ref, expected_version = 1): Target => ({ kind: "EXISTING", slug: draft.slug, expected_version });
