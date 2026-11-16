import { Prisma, type StockCondition } from "@prisma/client";
import { prisma } from "../../../../../../../config/prisma.js";
import { lockItems } from "../../../../../../../lib/item-lock.js";
import { lockOutletsForStockWrite, lockStockWarehouse } from "../../../../../../../lib/stock-ledger.js";
import type { FGStockImportJobResult } from "../import.schema.js";

// QTY sets the absolute balance of this condition only (spec §7.1); other conditions are untouched.
// Balances live in item_stocks, one per item, location, condition, and period (item-master IM8).
export type BulkFGStockRow = {
  item_id: string;
  location_id: string;
  stock_condition: Exclude<StockCondition, "HOLD">;
  qty: number;
};

const rowKey = (row: Pick<BulkFGStockRow, "item_id" | "location_id" | "stock_condition">) => `${row.item_id}:${row.location_id}:${row.stock_condition}`;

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
  itemId: string,
  locationId: string,
  condition: StockCondition,
  targetMonth: Date,
): Promise<ResolvedRow> {
  const exact = await tx.$queryRaw<Array<{ qty: Prisma.Decimal; qty_before: Prisma.Decimal }>>`
    SELECT qty, qty_before FROM item_stocks
    WHERE item_id = ${itemId} AND location_id = ${locationId} AND stock_condition = ${condition}::"StockCondition" AND period_month = ${targetMonth}
    FOR UPDATE
  `;
  if (exact[0]) return { qty: Number(exact[0].qty), qty_before: Number(exact[0].qty_before), exists: true };

  const asOf = await tx.$queryRaw<{ qty: Prisma.Decimal }[]>`
    SELECT qty FROM item_stocks
    WHERE item_id = ${itemId} AND location_id = ${locationId} AND stock_condition = ${condition}::"StockCondition" AND period_month < ${targetMonth}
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
async function findNoOpZeroKeys(rows: BulkFGStockRow[], periodMonth: Date): Promise<Set<string>> {
  const zeroRows = rows.filter((row) => row.qty === 0);
  const noOp = new Set(zeroRows.map(rowKey));
  for (let index = 0; index < zeroRows.length; index += ZERO_LOOKUP_CHUNK) {
    const chunk = zeroRows.slice(index, index + ZERO_LOOKUP_CHUNK);
    const latest = await prisma.$queryRaw<Array<Omit<BulkFGStockRow, "qty"> & { qty: Prisma.Decimal | number }>>`
      SELECT DISTINCT ON (item_id, location_id, stock_condition) item_id, location_id, stock_condition, qty FROM item_stocks
      WHERE period_month <= ${periodMonth}
        AND (item_id, location_id, stock_condition) IN (${Prisma.join(chunk.map((row) => Prisma.sql`(${row.item_id}, ${row.location_id}, ${row.stock_condition}::"StockCondition")`))})
      ORDER BY item_id, location_id, stock_condition, period_month DESC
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
  const goneRows: BulkFGStockRow[] = [];

  const noOpZeroKeys = await findNoOpZeroKeys([...grouped.values()], periodMonth);
  unchanged += noOpZeroKeys.size;

  for (const [key, row] of grouped) {
    if (noOpZeroKeys.has(key)) continue;
    try {
      await prisma.$transaction(async (tx) => {
        // Lock order (lib/stock-ledger.ts): warehouse share lock and the role committed at lock time
        // (review r1 F2), then the item lock (level 3, IM4), then the balance row (level 4).
        const role = await lockStockWarehouse(tx, row.location_id);
        if (role === "QC_INCOMING") {
          skipped++;
          warnings.push(`Lokasi ${row.location_id} kini gudang QC_INCOMING — baris FG ${row.item_id} (${row.stock_condition}) dilewati`);
          return;
        }
        // Plan 2 (BR6, N5): an outlet that an integration client writes is skipped, inside this row transaction.
        if (role === null && (await lockOutletsForStockWrite(tx, [row.location_id])).get(row.location_id)) {
          skipped++;
          managedRows.push(row);
          return;
        }
        // The role is read after the item lock (N3): an item moved to Trash or without the FG role since the
        // preview is skipped. The schema keeps FG quantities whole (IM9).
        const item = (await lockItems(tx, [row.item_id])).get(row.item_id);
        if (!item || item.deleted_at !== null || !item.fg_role) {
          skipped++;
          goneRows.push(row);
          return;
        }
        const { qty: qtyBefore, exists } = await resolveExactOrAsOf(tx, row.item_id, row.location_id, row.stock_condition, periodMonth);
        const qtyAfter = row.qty;

        if (qtyAfter === qtyBefore) {
          // The stock list reads the exact period month: a confirmed count still writes the month's row (no movement).
          if (!exists) {
            await tx.itemStock.create({
              data: {
                item_id: row.item_id,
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
            entity_id: row.item_id,
            item_id: row.item_id,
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

        await tx.itemStock.upsert({
          where: {
            item_stock_period_unique: {
              item_id: row.item_id,
              location_id: row.location_id,
              stock_condition: row.stock_condition,
              period_month: periodMonth,
            },
          },
          create: {
            item_id: row.item_id,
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
          `Konflik pada FG ${row.item_id} @ lokasi ${row.location_id} (${row.stock_condition}) — baris dilewati`,
        );
      } else {
        throw err;
      }
    }
  }

  warnings.push(...(await skippedRowWarnings(managedRows, goneRows)));
  return { applied, unchanged, skipped, warnings };
}

// Plan 2 N5: the warnings name outlet codes and SKUs, read in two batch queries after the row loop (D09).
async function skippedRowWarnings(managedRows: BulkFGStockRow[], goneRows: BulkFGStockRow[]): Promise<string[]> {
  if (managedRows.length === 0 && goneRows.length === 0) return [];
  const [outlets, items] = await Promise.all([
    prisma.outlet.findMany({ where: { id: { in: [...new Set(managedRows.map((row) => row.location_id))] } }, select: { id: true, code: true } }),
    prisma.item.findMany({ where: { id: { in: [...new Set([...managedRows, ...goneRows].map((row) => row.item_id))] } }, select: { id: true, sku: true } }),
  ]);
  const outletCode = new Map(outlets.map((outlet) => [outlet.id, outlet.code]));
  const sku = new Map(items.map((item) => [item.id, item.sku]));
  return [
    ...managedRows.map((row) =>
      `Outlet ${outletCode.get(row.location_id) ?? row.location_id} dikelola client integrasi — baris FG ${sku.get(row.item_id) ?? row.item_id} (${row.stock_condition}) dilewati`),
    ...goneRows.map((row) =>
      `Barang ${sku.get(row.item_id) ?? row.item_id} tidak lagi aktif dengan peran FG — baris dilewati`),
  ];
}
