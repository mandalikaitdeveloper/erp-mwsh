import { Prisma, type Forecast, type RMForecast } from "@prisma/client";
import type { ForecastArchiveRawForecastDTO, ForecastArchiveProvenanceDTO } from "@erp/shared/forecast/history/history.schema";
import { loadBomProjection } from "../recipe/recipe-bom.shared.js";
import { convertFgAllocation } from "../recipe/recipe-bom.utils.js";

/** Persisted engine facts, never the stock-netted or BOM-overlaid display. */
export const captureRawForecast = (row: Forecast | RMForecast): ForecastArchiveRawForecastDTO => ({
    month: row.month, year: row.year,
    base_forecast: Number(row.base_forecast), final_forecast: Number(row.final_forecast),
    need_produce: Number(row.need_produce),
    system_ratio: row.system_ratio == null ? null : Number(row.system_ratio),
    additional_ratio: row.additional_ratio == null ? null : Number(row.additional_ratio),
    trend: row.trend, model_used: row.model_used, status: row.status,
    is_actionable: row.is_actionable,
});

type RecipeProvenance = Pick<ForecastArchiveProvenanceDTO, "recipe_lines" | "rm_contributions">;

/** Monthly contributions reuse the exact live BOM projection/conversion helpers. */
export const captureRmRecipeProvenance = async (
    tx: Prisma.TransactionClient,
    rmIds: string[],
    month: number,
    year: number,
    horizon: number,
): Promise<Map<string, RecipeProvenance>> => {
    const lines = await tx.fGRecipeItem.findMany({
        where: { rm_id: { in: rmIds }, recipe: { fg: { deleted_at: null, status: "ACTIVE" } } },
        include: { rm: true, recipe: { include: { fg: { include: { size: true } } } } },
        orderBy: { id: "asc" },
    });
    const projection = await loadBomProjection(tx, [...new Set(lines.map(line => line.fg_id))], { start_month: month, start_year: year, horizon });
    const result = new Map<string, RecipeProvenance>();
    for (const line of lines) {
        const fg = line.recipe.fg;
        const entry = result.get(line.rm_id) ?? { recipe_lines: [], rm_contributions: [] };
        const capturedLine: NonNullable<RecipeProvenance["recipe_lines"]>[number] = { fg_id: fg.id, fg_slug: fg.slug, use_size_calc: line.use_size_calc, rm_id: line.rm_id, rm_slug: line.rm.slug, rm_code: line.rm.barcode, rm_name: line.rm.name, quantity: Number(line.quantity), size_factor: line.use_size_calc ? fg.size?.size ?? null : 1 };
        entry.recipe_lines?.push(capturedLine);
        const fgProjection = projection.get(line.fg_id);
        if (fgProjection) {
            const allocation = convertFgAllocation([{ quantity: line.quantity.toString(), use_size_calc: line.use_size_calc }], fgProjection.projection, fgProjection.size);
            capturedLine.monthly = [];
            if (allocation.safety_stock.complete) capturedLine.safety_stock = allocation.safety_stock.known.toNumber();
            for (const [index, period] of allocation.monthly.entries()) {
                const net = fgProjection.projection.forecast[index]?.amount;
                if (!period.complete || !net?.available) continue;
                capturedLine.monthly.push({ month: period.month, year: period.year, net_quantity: net.value, rm_need: period.known.toNumber() });
                const existing = entry.rm_contributions?.find(value => value.fg_id === fg.id && value.month === period.month && value.year === period.year);
                const safety = allocation.safety_stock.complete ? allocation.safety_stock.known.toNumber() : undefined;
                if (existing) {
                    existing.rm_need += period.known.toNumber();
                    if (safety !== undefined) existing.safety_stock = (existing.safety_stock ?? 0) + safety;
                } else entry.rm_contributions?.push({ fg_id: fg.id, fg_slug: fg.slug, fg_name: fg.name, month: period.month, year: period.year, net_quantity: net.value, rm_need: period.known.toNumber(), ...(safety !== undefined ? { safety_stock: safety } : {}) });
            }
        }
        result.set(line.rm_id, entry);
    }
    return result;
};

/** Same receipt/reversal/missing semantics as the existing Open PO detail. */
export const captureRmPoProvenance = async (
    tx: Prisma.TransactionClient,
    rmIds: string[],
): Promise<Map<string, NonNullable<ForecastArchiveProvenanceDTO["po_details"]>>> => {
    const lines = await tx.purchaseOrderItem.findMany({
        where: { rm_id: { in: rmIds }, po: { status: { in: ["ORDERED", "PARTIALLY_RECEIVED"] } } },
        include: { po: { include: { supplier: true } }, receipts: true },
        orderBy: [{ po: { po_date: "asc" } }, { id: "asc" }],
    });
    const result = new Map<string, NonNullable<ForecastArchiveProvenanceDTO["po_details"]>>();
    for (const line of lines) {
        const status = line.po.status;
        if (status !== "ORDERED" && status !== "PARTIALLY_RECEIVED") continue;
        let received = new Prisma.Decimal(0);
        let missing = new Prisma.Decimal(0);
        for (const receipt of line.receipts) {
            const sign = receipt.type === "RECEIPT" ? 1 : receipt.type === "REVERSAL" ? -1 : 0;
            received = received.plus(receipt.qty.mul(sign));
            missing = missing.plus(receipt.missing_qty.mul(sign));
        }
        const ordered = line.ordered_qty.minus(line.cancelled_qty);
        const open = Prisma.Decimal.max(ordered.minus(received).minus(missing), 0);
        if (open.lte(0)) continue;
        const values = result.get(line.rm_id) ?? [];
        values.push({ po_slug: line.po.slug, po_number: line.po.po_number, po_status: status, po_date: line.po.po_date, expected_delivery_date: line.expected_delivery_date ?? line.po.expected_delivery_date, supplier_name: line.po.supplier.name, original_ordered_qty: line.ordered_qty.toNumber(), cancelled_qty: line.cancelled_qty.toNumber(), net_missing_qty: missing.toNumber(), ordered_qty: ordered.toNumber(), received_qty: received.toNumber(), open_qty: open.toNumber(), uom: line.rm_uom_snapshot });
        result.set(line.rm_id, values);
    }
    return result;
};
