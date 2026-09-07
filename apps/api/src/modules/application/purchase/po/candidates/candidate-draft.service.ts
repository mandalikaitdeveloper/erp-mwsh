import { Prisma } from "@prisma/client";
import prisma, { advisoryLockPrisma } from "../../../../../config/prisma.js";
import { ForbiddenError } from "../../../../../lib/errors.js";
import { RequestPurchaseOrderSchema, ResponsePurchaseOrderSchema, type ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { z } from "zod";
import type { RequestPurchaseRmCandidateDraftActionDTO } from "./candidates.schema.js";
import * as poService from "../po.service.js";
import type { RequestUser } from "../../../../../types/index.js";

const DRAFT_LOCK_NAMESPACE = "purchase:po:candidate-draft";
const forbiddenMessage = "Candidate access is not permitted";

const withSupplierDraftLock = <T>(supplierSlug: string, action: () => Promise<T>): Promise<T> =>
  advisoryLockPrisma.$transaction(async (lockTx) => {
    await lockTx.$queryRaw<Array<{ lock_acquired: string }>>(Prisma.sql`
      SELECT pg_advisory_xact_lock(
        hashtext(${DRAFT_LOCK_NAMESPACE}),
        hashtext(${supplierSlug})
      )::text AS lock_acquired
    `);
    // ponytail: The locked outer transaction deliberately delegates PO writes to their existing
    // transactions. They acquire no advisory locks, so lock ordering cannot cycle; the dedicated,
    // capped lock pool also cannot starve the main pool needed by nested PO transactions.
    return action();
  }, { timeout: 30_000 });

export const assertCandidateScope = async (
  tx: Prisma.TransactionClient,
  rmSlug: string,
  supplierWhere: { is_fragrance: boolean; source?: "LOCAL" | "IMPORT" },
): Promise<{ rmId: string }> => {
  const rms = await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`
    SELECT id FROM "raw_materials"
    WHERE slug = ${rmSlug} AND deleted_at IS NULL
    FOR SHARE
  `);
  const rm = rms[0];
  if (!rm) throw new ForbiddenError(forbiddenMessage);

  const preferred = await tx.supplierMaterial.findMany({
    where: { raw_material_id: rm.id, is_preferred: true, supplier: { deleted_at: null } },
    select: { supplier: { select: { is_fragrance: true, source: true } } },
  });
  if (preferred.length !== 1 || preferred[0]?.supplier.is_fragrance !== supplierWhere.is_fragrance
    || (supplierWhere.source !== undefined && preferred[0].supplier.source !== supplierWhere.source)) {
    throw new ForbiddenError(forbiddenMessage);
  }
  return { rmId: rm.id };
};

const assertCandidateSupplierScope = async (
  tx: Prisma.TransactionClient,
  rmSlug: string,
  supplierSlug: string,
  supplierWhere: { is_fragrance: boolean; source?: "LOCAL" | "IMPORT" },
): Promise<void> => {
  const { rmId } = await assertCandidateScope(tx, rmSlug, supplierWhere);
  const selected = await tx.supplierMaterial.findFirst({
    where: {
      raw_material_id: rmId,
      supplier: { slug: supplierSlug, deleted_at: null, ...supplierWhere },
    },
    select: { id: true },
  });
  if (!selected) throw new ForbiddenError(forbiddenMessage);
};

export const addCandidateToDraft = async (
  rmSlug: string,
  body: RequestPurchaseRmCandidateDraftActionDTO,
  actorEmail: string,
  actor: RequestUser,
  supplierWhere: { is_fragrance: boolean; source?: "LOCAL" | "IMPORT" },
): Promise<ResponsePurchaseOrderDTO> =>
  withSupplierDraftLock(body.supplier_slug, async () => {
      const draft = await prisma.purchaseOrder.findFirst({
        where: { status: "DRAFT", supplier: { slug: body.supplier_slug } },
        orderBy: [{ created_at: "desc" }, { id: "asc" }],
        select: { slug: true },
      });
      const exchangeFields = body.currency === "IDR"
        ? {}
        : { exchange_rate: body.exchange_rate, exchange_rate_date: new Date(body.exchange_rate_date) };

      if (!draft) {
        const createBody = RequestPurchaseOrderSchema.pick({ supplier_slug: true, po_date: true, expected_delivery_date: true, exchange_rate: true, exchange_rate_date: true, notes: true, items: true, charges: true, payment_terms: true })
          .required({ supplier_slug: true, po_date: true, items: true }).parse({
          supplier_slug: body.supplier_slug,
          po_date: new Date(),
          ...exchangeFields,
          items: [{
            rm_slug: rmSlug,
            ordered_qty: body.qty,
            manual_qty: body.qty,
            unit_price: body.unit_price,
            allocations: [],
          }],
        });
        return ResponsePurchaseOrderSchema.parse(await poService.createDraft(createBody, actor, (tx) => assertCandidateSupplierScope(tx, rmSlug, body.supplier_slug, supplierWhere), actorEmail));
      }

      const detail = await poService.detailForWrite(draft.slug, actor);
      const currentItems = detail.items ?? [];
      const existing = currentItems.find((item) => item.rm.slug === rmSlug);
      const items: NonNullable<z.output<typeof RequestPurchaseOrderSchema>["items"]> = currentItems.map((item) => ({
        item_slug: item.slug,
        rm_slug: item.rm.slug,
        ordered_qty: item.ordered_qty + (item.rm.slug === rmSlug ? body.qty : 0),
        manual_qty: item.manual_qty + (item.rm.slug === rmSlug ? body.qty : 0),
        unit_price: item.unit_price,
        expected_delivery_date: item.expected_delivery_date,
        notes: item.notes,
        override_reason: item.override_reason,
        allocations: item.allocations.map((allocation) => ({
          work_order_id: allocation.work_order_id,
          allocated_qty: allocation.allocated_qty,
        })),
      }));
      if (!existing) {
        items.push({
          rm_slug: rmSlug,
          ordered_qty: body.qty,
          manual_qty: body.qty,
          unit_price: body.unit_price,
          expected_delivery_date: null,
          notes: null,
          override_reason: null,
          allocations: [],
        });
      }

    const replaceBody = RequestPurchaseOrderSchema.pick({ supplier_slug: true, po_date: true, expected_delivery_date: true, exchange_rate: true, exchange_rate_date: true, notes: true, expected_version: true, charges: true, payment_terms: true, items: true })
      .required({ supplier_slug: true, po_date: true, expected_version: true, items: true }).parse({
        supplier_slug: detail.supplier.slug,
        po_date: detail.po_date,
        expected_delivery_date: detail.expected_delivery_date,
        exchange_rate: detail.exchange_rate,
        exchange_rate_date: detail.exchange_rate_date,
        notes: detail.notes,
        expected_version: detail.version,
        charges: (detail.charges ?? []).map((charge) => charge.percent_value === null
          ? { label: charge.label, charge_type: "FIXED" as const, fixed_amount: charge.amount }
          : { label: charge.label, charge_type: "PERCENT" as const, percent_value: charge.percent_value }),
        payment_terms: (detail.payment_terms ?? []).map((term) => ({
          percent_of_total: term.percent_of_total,
          due_date: term.due_date,
        })),
        items,
    });
    return ResponsePurchaseOrderSchema.parse(await poService.replaceDraft(draft.slug, replaceBody, actor, (tx) => assertCandidateSupplierScope(tx, rmSlug, body.supplier_slug, supplierWhere), actorEmail));
  });
