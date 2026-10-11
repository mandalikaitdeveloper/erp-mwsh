import { Prisma } from "@prisma/client";
import { BadRequestError, ConflictError, NotFoundError } from "../../../../../lib/errors.js";
import type { ResponseForecastRmWorkOrderDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import type { RequestRmWorkOrderCorrectionDTO, ResponseRmWorkOrderDTO } from "@erp/shared/forecast/rm/work-order.schema";

/**
 * Work Order approval and correction writers shared by Forecast RM and Purchase
 * Candidates. The caller owns the transaction and must already hold the RM row
 * lock, so bucket-scope checks and the write cannot be split.
 */
export const mapWorkOrder = (row: { id: number; version: number; status: "DRAFT" | "APPROVED"; quantity: { toNumber(): number }; approved_by: string | null; approved_at: Date | null }): ResponseForecastRmWorkOrderDTO => ({
    id: row.id,
    version: row.version,
    status: row.status,
    quantity: row.quantity.toNumber(),
    approved_by: row.approved_by,
    approved_at: row.approved_at,
});

export type WorkOrderApproveInput = { month: number; year: number; work_order_id: number; expected_version: number };

export const approveWorkOrderWithClient = async (
    tx: Prisma.TransactionClient,
    rm: { id: string },
    body: WorkOrderApproveInput,
    actorEmail: string,
): Promise<ResponseForecastRmWorkOrderDTO> => {
    {
        const rows = await tx.$queryRaw<Array<{ id: number; version: number; quantity: Prisma.Decimal; status: "DRAFT" | "APPROVED"; approved_by: string | null; approved_at: Date | null }>>(Prisma.sql`
          SELECT id, version, quantity, status, approved_by, approved_at FROM "rm_work_orders"
          WHERE rm_id = ${rm.id} AND month = ${body.month} AND year = ${body.year} FOR UPDATE
        `);
        const current = rows[0];
        if (!current) throw new NotFoundError("Workorder tidak ditemukan");
        if (current.id !== body.work_order_id || current.version !== body.expected_version) throw new ConflictError("Work Order berubah. Muat ulang sebelum approve", "STALE_RM_WORK_ORDER");
        if (current.status !== "DRAFT") throw new BadRequestError("Work Order harus DRAFT untuk di-approve");
        const updated = await tx.rMWorkOrder.update({ where: { id: current.id }, data: {
            status: "APPROVED", approved_by: actorEmail, approved_at: new Date(),
            version: { increment: 1 }, updated_by: actorEmail,
        } });
        await tx.rMWorkOrderChange.create({ data: {
            rm_id: rm.id, month: body.month, year: body.year, work_order_id: current.id,
            type: "APPROVED", before: { quantity: current.quantity.toNumber(), status: current.status, version: current.version },
            after: { quantity: updated.quantity.toNumber(), status: updated.status, version: updated.version, approved_by: actorEmail, approved_at: updated.approved_at?.toISOString() ?? null }, created_by: actorEmail,
        } });
        return mapWorkOrder(updated);
    }
};

export const saveCorrectionWithClient = async (
  tx: Prisma.TransactionClient,
  rm: { id: string },
  body: RequestRmWorkOrderCorrectionDTO,
  actorEmail: string,
): Promise<ResponseRmWorkOrderDTO["correction"]> => {
  const current = await tx.rMRecommendationCorrection.findUnique({
    where: { rm_id_month_year: { rm_id: rm.id, month: body.month, year: body.year } },
  });
  const version = current?.version ?? 0;
  if (version !== body.expected_version) {
    throw new ConflictError("Correction berubah. Muat ulang sebelum menyimpan", "STALE_RM_CORRECTION");
  }
  if ((current?.quantity?.toString() ?? null) === (body.quantity?.toString() ?? null)
    && (current?.reason ?? null) === (body.reason ?? null)) {
    return current ? {
      quantity: current.quantity?.toNumber() ?? null, reason: current.reason,
      version: current.version, updated_by: current.updated_by, updated_at: current.updated_at,
    } : null;
  }

  const nextVersion = version + 1;
  const correction = current
    ? await tx.rMRecommendationCorrection.update({
        where: { id: current.id },
        data: { quantity: body.quantity, reason: body.reason ?? null, version: nextVersion, updated_by: actorEmail },
      })
    : await tx.rMRecommendationCorrection.create({
        data: { rm_id: rm.id, month: body.month, year: body.year, quantity: body.quantity,
          reason: body.reason ?? null, version: nextVersion, created_by: actorEmail, updated_by: actorEmail },
      });
  const type = body.quantity === null ? "CORRECTION_CLEARED" : "CORRECTION_UPDATED";
  await tx.rMWorkOrderChange.create({
    data: {
      rm_id: rm.id, month: body.month, year: body.year, type,
      before: current ? { quantity: current.quantity?.toNumber() ?? null, reason: current.reason, version: current.version } : Prisma.JsonNull,
      after: { quantity: correction.quantity?.toNumber() ?? null, reason: correction.reason, version: correction.version },
      reason: body.reason ?? null, created_by: actorEmail,
    },
  });
  return {
    quantity: correction.quantity?.toNumber() ?? null, reason: correction.reason,
    version: correction.version, updated_by: correction.updated_by, updated_at: correction.updated_at,
  };
};

/** Hard-deletes the proposal row (version restarts at 0) and records CORRECTION_CLEARED with `after.deleted`. */
export const deleteCorrectionWithClient = async (
  tx: Prisma.TransactionClient,
  rm: { id: string },
  body: { month: number; year: number; expected_version: number },
  actorEmail: string,
): Promise<void> => {
  const current = await tx.rMRecommendationCorrection.findUnique({
    where: { rm_id_month_year: { rm_id: rm.id, month: body.month, year: body.year } },
  });
  if (!current) throw new NotFoundError("Usulan koreksi tidak ditemukan");
  if (current.version !== body.expected_version) {
    throw new ConflictError("Correction berubah. Muat ulang sebelum menghapus", "STALE_RM_CORRECTION");
  }
  await tx.rMRecommendationCorrection.delete({ where: { id: current.id } });
  await tx.rMWorkOrderChange.create({
    data: {
      rm_id: rm.id, month: body.month, year: body.year, type: "CORRECTION_CLEARED",
      before: { quantity: current.quantity?.toNumber() ?? null, reason: current.reason, version: current.version },
      after: { quantity: null, reason: null, version: 0, deleted: true },
      reason: null, created_by: actorEmail,
    },
  });
};
