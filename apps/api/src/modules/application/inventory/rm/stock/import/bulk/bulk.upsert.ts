import { Prisma } from "@prisma/client";
import { prisma } from "../../../../../../../config/prisma.js";
import type { RMStockImportJobResult } from "../import.schema.js";

export type BulkRMStockRow = {
  rm_id: string;
  location_id: string;
  qty: number;
};

type LockedRow = { qty: number; qty_before: number };

const MONTH_NAMES = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember",
];

function monthYearReason(periodMonth: Date): string {
  return `Stock Opname ${MONTH_NAMES[periodMonth.getUTCMonth()]} ${periodMonth.getUTCFullYear()}`;
}

async function resolveExactOrAsOf(
  tx: Prisma.TransactionClient,
  rmId: string,
  locationId: string,
  targetMonth: Date,
): Promise<LockedRow> {
  const exact = await tx.$queryRaw<LockedRow[]>`
    SELECT qty, qty_before FROM rm_stocks
    WHERE rm_id = ${rmId} AND location_id = ${locationId} AND period_month = ${targetMonth}
    FOR UPDATE
  `;
  if (exact[0]) return { qty: Number(exact[0].qty), qty_before: Number(exact[0].qty_before) };

  const asOf = await tx.$queryRaw<{ qty: number }[]>`
    SELECT qty FROM rm_stocks
    WHERE rm_id = ${rmId} AND location_id = ${locationId} AND period_month < ${targetMonth}
    ORDER BY period_month DESC
    LIMIT 1
  `;
  return { qty: 0, qty_before: Number(asOf[0]?.qty ?? 0) };
}

export async function applyRMStockImport(
  rows: BulkRMStockRow[],
  actorEmail: string,
  periodMonth: Date,
): Promise<Omit<RMStockImportJobResult, "import_id" | "period_month" | "total">> {
  if (rows.length === 0) {
    return { applied: 0, unchanged: 0, skipped: 0, warnings: [] };
  }

  const grouped = new Map<string, BulkRMStockRow>();
  for (const row of rows) {
    grouped.set(`${row.rm_id}:${row.location_id}`, row);
  }

  const reason = monthYearReason(periodMonth);
  let applied = 0;
  let unchanged = 0;
  let skipped = 0;
  const warnings: string[] = [];

  for (const row of grouped.values()) {
    try {
      await prisma.$transaction(async (tx) => {
        await tx.$executeRaw`
          SELECT pg_advisory_xact_lock(
            hashtext(CONCAT(${row.rm_id}::text, ':', ${row.location_id}::text, ':', ${periodMonth.toISOString()}::text))::bigint
          )
        `;
        const { qty: qtyBefore } = await resolveExactOrAsOf(tx, row.rm_id, row.location_id, periodMonth);
        const qtyAfter = row.qty;

        if (qtyAfter === qtyBefore) {
          unchanged++;
          return;
        }

        await tx.stockMovement.create({
          data: {
            entity_type: "RM",
            entity_id: row.rm_id,
            location_id: row.location_id,
            period_month: periodMonth,
            type: qtyAfter > qtyBefore ? "IN" : "OUT",
            qty: Math.abs(qtyAfter - qtyBefore),
            qty_before: qtyBefore,
            qty_after: qtyAfter,
            reason,
            created_by: actorEmail,
          },
        });

        await tx.rMStock.upsert({
          where: {
            rm_stock_period_unique: {
              rm_id: row.rm_id,
              location_id: row.location_id,
              period_month: periodMonth,
            },
          },
          create: {
            rm_id: row.rm_id,
            location_id: row.location_id,
            period_month: periodMonth,
            qty: qtyAfter,
            qty_before: 0,
            updated_by: actorEmail,
          },
          update: {
            qty: qtyAfter,
            qty_before: qtyBefore,
            updated_by: actorEmail,
          },
        });

        applied++;
      });
    } catch (err) {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === "P2002"
      ) {
        skipped++;
        warnings.push(
          `Konflik pada RM ${row.rm_id} @ lokasi ${row.location_id} — baris dilewati`,
        );
      } else {
        throw err;
      }
    }
  }

  return { applied, unchanged, skipped, warnings };
}
