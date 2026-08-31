import { Prisma } from "@prisma/client";
import prisma, { advisoryLockPrisma } from "../../../../../../config/prisma.js";
import { ForbiddenError } from "../../../../../../lib/errors.js";
import { ResponsePurchaseOrderSchema, type ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { listCandidatesForSupplierWhere } from "../candidates.bucket.service.js";
import { listSuppliersForRmWithClient } from "../../suppliers/suppliers.service.js";
import * as poService from "../../po.service.js";
import type { PurchaseOrderDraftInput } from "../../po.service.js";
import type {
  QueryPurchaseRmCandidateDTO,
  RequestPurchaseRmCandidateDraftActionDTO,
  ResponsePurchaseRmCandidateBucketDTO,
  ResponsePurchaseRmSupplierCompareDTO,
} from "./fragrance.schema.js";

const FRAGRANCE_DRAFT_LOCK_NAMESPACE = "purchase:po:fragrance-draft";
const forbiddenMessage = "Fragrance candidate access is not permitted";

const withSupplierDraftLock = <T>(supplierSlug: string, action: () => Promise<T>): Promise<T> =>
  advisoryLockPrisma.$transaction(async (lockTx) => {
    await lockTx.$queryRaw<Array<{ lock_acquired: string }>>(Prisma.sql`
      SELECT pg_advisory_xact_lock(
        hashtext(${FRAGRANCE_DRAFT_LOCK_NAMESPACE}),
        hashtext(${supplierSlug})
      )::text AS lock_acquired
    `);
    // ponytail: The locked outer transaction deliberately delegates PO writes to their existing
    // transactions. They acquire no advisory locks, so lock ordering cannot cycle; the dedicated,
    // capped lock pool also cannot starve the main pool needed by nested PO transactions.
    return action();
  }, { timeout: 30_000 });

export const listFragranceCandidates = (
  query: QueryPurchaseRmCandidateDTO,
): Promise<ResponsePurchaseRmCandidateBucketDTO[]> =>
  listCandidatesForSupplierWhere(query, { is_fragrance: true });

const assertFragranceCandidateScope = async (
  tx: Prisma.TransactionClient,
  rmSlug: string,
): Promise<{ rmId: string }> => {
  const rms = await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`
    SELECT id FROM "raw_materials"
    WHERE slug = ${rmSlug} AND deleted_at IS NULL
    FOR SHARE
  `);
  const rm = rms[0];
  if (!rm) throw new ForbiddenError("Fragrance candidate access is not permitted");

  const preferred = await tx.$queryRaw<Array<{ is_fragrance: boolean }>>(Prisma.sql`
    SELECT s.is_fragrance
    FROM "supplier_materials" sm
    JOIN "suppliers" s ON s.id = sm.supplier_id
    WHERE sm.raw_material_id = ${rm.id}
      AND sm.is_preferred = TRUE
      AND s.deleted_at IS NULL
    FOR SHARE OF sm, s
  `);
  if (preferred.length !== 1 || preferred[0]?.is_fragrance !== true) {
    throw new ForbiddenError("Fragrance candidate access is not permitted");
  }
  return { rmId: rm.id };
};

export const listFragranceSuppliers = (rmSlug: string): Promise<ResponsePurchaseRmSupplierCompareDTO> =>
  prisma.$transaction(async (tx) => {
    await assertFragranceCandidateScope(tx, rmSlug);
    return listSuppliersForRmWithClient(tx, rmSlug);
  });

export const addFragranceCandidateToDraft = async (
  rmSlug: string,
  body: RequestPurchaseRmCandidateDraftActionDTO,
  actorEmail: string,
): Promise<ResponsePurchaseOrderDTO> =>
  withSupplierDraftLock(body.supplier_slug, async () => {
    try {
      await prisma.$transaction(async (tx) => {
        const { rmId } = await assertFragranceCandidateScope(tx, rmSlug);
        const selected = await tx.supplierMaterial.findFirst({
          where: {
            raw_material_id: rmId,
            supplier: { slug: body.supplier_slug, deleted_at: null, is_fragrance: true },
          },
          select: { id: true },
        });
        if (!selected) throw new ForbiddenError(forbiddenMessage);
      });

      const draft = await prisma.purchaseOrder.findFirst({
        where: { status: "DRAFT", supplier: { slug: body.supplier_slug } },
        orderBy: [{ created_at: "desc" }, { id: "asc" }],
        select: { slug: true },
      });
      const exchangeFields = body.currency === "IDR"
        ? {}
        : { exchange_rate: body.exchange_rate, exchange_rate_date: new Date(body.exchange_rate_date) };

      if (!draft) {
        return ResponsePurchaseOrderSchema.parse(await poService.createDraft({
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
        }, actorEmail, "FRAGRANCE_ONLY"));
      }

      const detail = await poService.detail(draft.slug);
      const currentItems = detail.items ?? [];
      const existing = currentItems.find((item) => item.rm.slug === rmSlug);
      const items: PurchaseOrderDraftInput["items"] = currentItems.map((item) => ({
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

      return ResponsePurchaseOrderSchema.parse(await poService.replaceDraft(draft.slug, {
        supplier_slug: detail.supplier.slug,
        po_date: detail.po_date,
        expected_delivery_date: detail.expected_delivery_date,
        exchange_rate: detail.exchange_rate,
        exchange_rate_date: detail.exchange_rate_date,
        notes: detail.notes,
        expected_version: detail.version,
        items,
      }, actorEmail, "FRAGRANCE_ONLY"));
    } catch (error) {
      if (error instanceof ForbiddenError) throw new ForbiddenError(forbiddenMessage);
      throw error;
    }
  });
