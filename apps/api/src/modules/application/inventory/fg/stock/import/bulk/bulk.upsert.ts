import { Prisma } from "@prisma/client";
import { prisma } from "../../../../../../../config/prisma.js";
import type { FGStockImportJobResult } from "../import.schema.js";

export type BulkFGStockRow = {
  fg_id: string;
  location_id: string;
  qty: number;
};

type LockedRow = { qty: number; qty_before: number };

function monthYearReason(): string {
  const months = [
    "Januari",
    "Februari",
    "Maret",
    "April",
    "Mei",
    "Juni",
    "Juli",
    "Agustus",
    "September",
    "Oktober",
    "November",
    "Desember",
  ];
  const now = new Date();
  return `Stock Opname ${months[now.getMonth()]} ${now.getFullYear()}`;
}

export async function applyFGStockImport(
  rows: BulkFGStockRow[],
  actorEmail: string,
): Promise<{
  applied: number;
  unchanged: number;
  skipped: number;
  warnings: string[];
}> {
  if (rows.length === 0) {
    return { applied: 0, unchanged: 0, skipped: 0, warnings: [] };
  }

  const grouped = new Map<string, BulkFGStockRow>();
  for (const row of rows) {
    grouped.set(`${row.fg_id}:${row.location_id}`, row);
  }

  const reason = monthYearReason();
  let applied = 0;
  let unchanged = 0;
  let skipped = 0;
  const warnings: string[] = [];

  for (const row of grouped.values()) {
    try {
      await prisma.$transaction(async (tx) => {
        await tx.$executeRaw`
          SELECT pg_advisory_xact_lock(
            hashtext(CONCAT(${row.fg_id}::text, ':', ${row.location_id}::text))::bigint
          )
        `;
        const locked = await tx.$queryRaw<LockedRow[]>`
          SELECT qty, qty_before FROM fg_stocks
          WHERE fg_id = ${row.fg_id} AND location_id = ${row.location_id}
          FOR UPDATE
        `;
        const qtyBefore = locked[0]?.qty ?? 0;
        const qtyAfter = row.qty;

        if (qtyAfter === qtyBefore) {
          unchanged++;
          return;
        }

        await tx.stockMovement.create({
          data: {
            entity_type: "FG",
            entity_id: row.fg_id,
            location_id: row.location_id,
            type: qtyAfter > qtyBefore ? "IN" : "OUT",
            qty: Math.abs(qtyAfter - qtyBefore),
            qty_before: qtyBefore,
            qty_after: qtyAfter,
            reason,
            created_by: actorEmail,
          },
        });

        await tx.fGStock.upsert({
          where: {
            fg_id_location_id: {
              fg_id: row.fg_id,
              location_id: row.location_id,
            },
          },
          create: {
            fg_id: row.fg_id,
            location_id: row.location_id,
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
          `Konflik pada FG ${row.fg_id} @ lokasi ${row.location_id} — baris dilewati`,
        );
      } else {
        throw err;
      }
    }
  }

  return { applied, unchanged, skipped, warnings };
}
