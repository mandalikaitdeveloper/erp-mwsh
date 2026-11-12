import { Prisma, type StockCondition } from "@prisma/client";
import { prisma } from "../../../../../../../config/prisma.js";
import { lockStockWarehouse } from "../../../../../../../lib/stock-ledger.js";
import type { RMStockImportJobResult } from "../import.schema.js";

// QTY sets the absolute balance of this condition only (spec §7.1); other conditions are untouched.
export type BulkRMStockRow = {
  rm_id: string;
  location_id: string;
  stock_condition: StockCondition;
  qty: number;
};

const rowKey = (row: Pick<BulkRMStockRow, "rm_id" | "location_id" | "stock_condition">) => `${row.rm_id}:${row.location_id}:${row.stock_condition}`;

type LockedRow = { qty: number; qty_before: number };
// `exists` is false when the period month has no row of its own and the qty is carried forward.
type ResolvedRow = LockedRow & { exists: boolean };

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
  condition: StockCondition,
  targetMonth: Date,
): Promise<ResolvedRow> {
  const exact = await tx.$queryRaw<LockedRow[]>`
    SELECT qty, qty_before FROM rm_stocks
    WHERE rm_id = ${rmId} AND location_id = ${locationId} AND stock_condition = ${condition}::"StockCondition" AND period_month = ${targetMonth}
    FOR UPDATE
  `;
  if (exact[0]) return { qty: Number(exact[0].qty), qty_before: Number(exact[0].qty_before), exists: true };

  const asOf = await tx.$queryRaw<{ qty: number }[]>`
    SELECT qty FROM rm_stocks
    WHERE rm_id = ${rmId} AND location_id = ${locationId} AND stock_condition = ${condition}::"StockCondition" AND period_month < ${targetMonth}
    ORDER BY period_month DESC
    LIMIT 1
  `;
  // Carry-forward: a month without its own row opens at the latest earlier month's qty.
  const carried = Number(asOf[0]?.qty ?? 0);
  return { qty: carried, qty_before: carried, exists: false };
}

const ZERO_LOOKUP_CHUNK = 1000;

// QTY 0 where the stock as of the period is already 0 (or never existed) changes nothing;
// resolve those with one batched read instead of a locked transaction per row.
async function findNoOpZeroKeys(rows: BulkRMStockRow[], periodMonth: Date): Promise<Set<string>> {
  const zeroRows = rows.filter((row) => row.qty === 0);
  const noOp = new Set(zeroRows.map(rowKey));
  for (let index = 0; index < zeroRows.length; index += ZERO_LOOKUP_CHUNK) {
    const chunk = zeroRows.slice(index, index + ZERO_LOOKUP_CHUNK);
    const latest = await prisma.$queryRaw<Array<Omit<BulkRMStockRow, "qty"> & { qty: Prisma.Decimal | number }>>`
      SELECT DISTINCT ON (rm_id, location_id, stock_condition) rm_id, location_id, stock_condition, qty FROM rm_stocks
      WHERE period_month <= ${periodMonth}
        AND (rm_id, location_id, stock_condition) IN (${Prisma.join(chunk.map((row) => Prisma.sql`(${row.rm_id}, ${row.location_id}, ${row.stock_condition}::"StockCondition")`))})
      ORDER BY rm_id, location_id, stock_condition, period_month DESC
    `;
    for (const stock of latest) {
      if (Number(stock.qty) !== 0) noOp.delete(rowKey(stock));
    }
  }
  return noOp;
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
    grouped.set(rowKey(row), row);
  }

  const reason = monthYearReason(periodMonth);
  let applied = 0;
  let unchanged = 0;
  let skipped = 0;
  const warnings: string[] = [];

  const noOpZeroKeys = await findNoOpZeroKeys([...grouped.values()], periodMonth);
  unchanged += noOpZeroKeys.size;

  for (const [key, row] of grouped) {
    if (noOpZeroKeys.has(key)) continue;
    try {
      await prisma.$transaction(async (tx) => {
        // Lock order (lib/stock-ledger.ts): warehouse share lock and the role committed at lock time
        // (review r1 F2), then the parent row lock, as in the stock ledger, adjustments, and receipts.
        if ((await lockStockWarehouse(tx, row.location_id)) === "QC_INCOMING") {
          skipped++;
          warnings.push(`Lokasi ${row.location_id} kini gudang QC_INCOMING — baris RM ${row.rm_id} (${row.stock_condition}) dilewati`);
          return;
        }
        await tx.$queryRaw`SELECT id FROM raw_materials WHERE id = ${row.rm_id} FOR UPDATE`;
        const { qty: qtyBefore, exists } = await resolveExactOrAsOf(tx, row.rm_id, row.location_id, row.stock_condition, periodMonth);
        const qtyAfter = row.qty;

        if (qtyAfter === qtyBefore) {
          // The stock list reads the exact period month: a confirmed count still writes the month's row (no movement).
          if (!exists) {
            await tx.rMStock.create({
              data: {
                rm_id: row.rm_id,
                location_id: row.location_id,
                stock_condition: row.stock_condition,
                period_month: periodMonth,
                qty: qtyAfter,
                qty_before: qtyBefore,
                updated_by: actorEmail,
              },
            });
          }
          unchanged++;
          return;
        }

        await tx.stockMovement.create({
          data: {
            entity_type: "RM",
            entity_id: row.rm_id,
            location_id: row.location_id,
            stock_condition: row.stock_condition,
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
              stock_condition: row.stock_condition,
              period_month: periodMonth,
            },
          },
          create: {
            rm_id: row.rm_id,
            location_id: row.location_id,
            stock_condition: row.stock_condition,
            period_month: periodMonth,
            qty: qtyAfter,
            qty_before: qtyBefore,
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
          `Konflik pada RM ${row.rm_id} @ lokasi ${row.location_id} (${row.stock_condition}) — baris dilewati`,
        );
      } else {
        throw err;
      }
    }
  }

  return { applied, unchanged, skipped, warnings };
}
