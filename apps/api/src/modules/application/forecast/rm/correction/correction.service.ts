import { Prisma } from "@prisma/client";
import prisma from "../../../../../config/prisma.js";
import { ConflictError, NotFoundError } from "../../../../../lib/errors.js";
import type {
  RequestRmWorkOrderCorrectionDTO,
  ResponseRmWorkOrderDTO,
} from "@erp/shared/forecast/rm/work-order.schema";

export const saveCorrection = async (
  rmSlug: string,
  body: RequestRmWorkOrderCorrectionDTO,
  actorEmail: string,
): Promise<ResponseRmWorkOrderDTO["correction"]> => prisma.$transaction(async (tx) => {
  const rms = await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`
    SELECT id FROM "raw_materials"
    WHERE slug = ${rmSlug} AND deleted_at IS NULL AND is_others = false
    FOR UPDATE
  `);
  const rm = rms[0];
  if (!rm) throw new NotFoundError("RM tidak ditemukan");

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
});
