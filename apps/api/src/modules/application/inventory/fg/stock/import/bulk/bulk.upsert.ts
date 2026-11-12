import { Prisma, type StockCondition } from "@prisma/client";
import { prisma } from "../../../../../../../config/prisma.js";
import { lockOutletsForStockWrite, lockStockWarehouse } from "../../../../../../../lib/stock-ledger.js";
import type { FGStockImportJobResult } from "../import.schema.js";

// QTY sets the absolute balance of this condition only (spec §7.1); other conditions are untouched.
export type BulkFGStockRow = {
  fg_id: string;
  location_id: string;
  stock_condition: Exclude<StockCondition, "HOLD">;
  qty: number;
};

const rowKey = (row: Pick<BulkFGStockRow, "fg_id" | "location_id" | "stock_condition">) => `${row.fg_id}:${row.location_id}:${row.stock_condition}`;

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
  fgId: string,
  locationId: string,
  condition: StockCondition,
  targetMonth: Date,
): Promise<ResolvedRow> {
  const exact = await tx.$queryRaw<LockedRow[]>`
    SELECT qty, qty_before FROM fg_stocks
    WHERE fg_id = ${fgId} AND location_id = ${locationId} AND stock_condition = ${condition}::"StockCondition" AND period_month = ${targetMonth}
    FOR UPDATE
  `;
  if (exact[0]) return { ...exact[0], exists: true };

  const asOf = await tx.$queryRaw<{ qty: number }[]>`
    SELECT qty FROM fg_stocks
    WHERE fg_id = ${fgId} AND location_id = ${locationId} AND stock_condition = ${condition}::"StockCondition" AND period_month < ${targetMonth}
    ORDER BY period_month DESC
    LIMIT 1
  `;
  // Carry-forward: a month without its own row opens at the latest earlier month's qty.
  const carried = asOf[0]?.qty ?? 0;
  return { qty: carried, qty_before: carried, exists: false };
}

const ZERO_LOOKUP_CHUNK = 1000;

// QTY 0 where the stock as of the period is already 0 (or never existed) changes nothing;
// resolve those with one batched read instead of a locked transaction per row.
async function findNoOpZeroKeys(rows: BulkFGStockRow[], periodMonth: Date): Promise<Set<string>> {
  const zeroRows = rows.filter((row) => row.qty === 0);
  const noOp = new Set(zeroRows.map(rowKey));
  for (let index = 0; index < zeroRows.length; index += ZERO_LOOKUP_CHUNK) {
    const chunk = zeroRows.slice(index, index + ZERO_LOOKUP_CHUNK);
    const latest = await prisma.$queryRaw<Array<Omit<BulkFGStockRow, "qty"> & { qty: Prisma.Decimal | number }>>`
      SELECT DISTINCT ON (fg_id, location_id, stock_condition) fg_id, location_id, stock_condition, qty FROM fg_stocks
      WHERE period_month <= ${periodMonth}
        AND (fg_id, location_id, stock_condition) IN (${Prisma.join(chunk.map((row) => Prisma.sql`(${row.fg_id}, ${row.location_id}, ${row.stock_condition}::"StockCondition")`))})
      ORDER BY fg_id, location_id, stock_condition, period_month DESC
    `;
    for (const stock of latest) {
      if (Number(stock.qty) !== 0) noOp.delete(rowKey(stock));
    }
  }
  return noOp;
}

export async function applyFGStockImport(
  rows: BulkFGStockRow[],
  actorEmail: string,
  periodMonth: Date,
): Promise<Omit<FGStockImportJobResult, "import_id" | "period_month" | "total">> {
  if (rows.length === 0) {
    return { applied: 0, unchanged: 0, skipped: 0, warnings: [] };
  }

  const grouped = new Map<string, BulkFGStockRow>();
  for (const row of rows) {
    grouped.set(rowKey(row), row);
  }

  const reason = monthYearReason(periodMonth);
  let applied = 0;
  let unchanged = 0;
  let skipped = 0;
  const warnings: string[] = [];
  const managedRows: BulkFGStockRow[] = [];

  const noOpZeroKeys = await findNoOpZeroKeys([...grouped.values()], periodMonth);
  unchanged += noOpZeroKeys.size;

  for (const [key, row] of grouped) {
    if (noOpZeroKeys.has(key)) continue;
    try {
      await prisma.$transaction(async (tx) => {
        // Lock order (lib/stock-ledger.ts): warehouse share lock and the role committed at lock time
        // (review r1 F2), then the parent row lock, as in the stock ledger, adjustments, and receipts.
        const role = await lockStockWarehouse(tx, row.location_id);
        if (role === "QC_INCOMING") {
          skipped++;
          warnings.push(`Lokasi ${row.location_id} kini gudang QC_INCOMING — baris FG ${row.fg_id} (${row.stock_condition}) dilewati`);
          return;
        }
        // Plan 2 (BR6, N5): an outlet that an integration client writes is skipped, inside this row transaction.
        if (role === null && (await lockOutletsForStockWrite(tx, [row.location_id])).get(row.location_id)) {
          skipped++;
          managedRows.push(row);
          return;
        }
        await tx.$queryRaw`SELECT id FROM finish_goods WHERE id = ${row.fg_id} FOR UPDATE`;
        const { qty: qtyBefore, exists } = await resolveExactOrAsOf(tx, row.fg_id, row.location_id, row.stock_condition, periodMonth);
        const qtyAfter = row.qty;

        if (qtyAfter === qtyBefore) {
          // The stock list reads the exact period month: a confirmed count still writes the month's row (no movement).
          if (!exists) {
            await tx.fGStock.create({
              data: {
                fg_id: row.fg_id,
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
            entity_type: "FG",
            entity_id: row.fg_id,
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

        await tx.fGStock.upsert({
          where: {
            fg_stock_period_unique: {
              fg_id: row.fg_id,
              location_id: row.location_id,
              stock_condition: row.stock_condition,
              period_month: periodMonth,
            },
          },
          create: {
            fg_id: row.fg_id,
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
          `Konflik pada FG ${row.fg_id} @ lokasi ${row.location_id} (${row.stock_condition}) — baris dilewati`,
        );
      } else {
        throw err;
      }
    }
  }

  warnings.push(...(await managedOutletWarnings(managedRows)));
  return { applied, unchanged, skipped, warnings };
}

// Plan 2 N5: the warnings name outlet and FG codes, read in two batch queries after the row loop.
async function managedOutletWarnings(rows: BulkFGStockRow[]): Promise<string[]> {
  if (rows.length === 0) return [];
  const [outlets, finishGoods] = await Promise.all([
    prisma.outlet.findMany({ where: { id: { in: [...new Set(rows.map((row) => row.location_id))] } }, select: { id: true, code: true } }),
    prisma.finishGood.findMany({ where: { id: { in: [...new Set(rows.map((row) => row.fg_id))] } }, select: { id: true, code: true } }),
  ]);
  const outletCode = new Map(outlets.map((outlet) => [outlet.id, outlet.code]));
  const fgCode = new Map(finishGoods.map((fg) => [fg.id, fg.code]));
  return rows.map((row) =>
    `Outlet ${outletCode.get(row.location_id) ?? row.location_id} dikelola client integrasi — baris FG ${fgCode.get(row.fg_id) ?? row.fg_id} (${row.stock_condition}) dilewati`);
}
