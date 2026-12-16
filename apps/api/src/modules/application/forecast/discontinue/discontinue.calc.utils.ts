import { Prisma } from "@prisma/client";
import { quantityInItemUnit, type RatioText } from "@erp/shared/lib/unit-ratio";
import { multiplyRatio, parseRatio } from "../../../../lib/unit-ratio.js";

/**
 * D07: a line product, a sum of lines, and a quotient keep 40 significant digits until the one final rounding of the
 * need. The global `Prisma.Decimal` keeps 20 and would round 1 ÷ 232 before the need is multiplied back. This clone
 * keeps every digit that matters; the global setting stays.
 */
const PreciseDecimal = Prisma.Decimal.clone({ precision: 40 });

const ZERO = new Prisma.Decimal(0);
/** Final need scale (BR5): the anchor quantity scale, DECIMAL(24,8). The response also shows the equivalent FG at it. */
export const NEED_DECIMALS = 8;
/** Money scale of the loss values. */
const VALUE_DECIMALS = 2;
/** Unit price scale of `item_suppliers.unit_price`. */
const PRICE_DECIMALS = 4;

export type DiscontinueRecipeLine = {
    item_id: string;
    /** Line quantity in the line unit, as a decimal text (`DECIMAL(18,6)`). */
    quantity: string;
    use_size_calc: boolean;
    /** FG size; null when the FG has none. */
    fg_size: number | null;
    /** Line unit to stock unit ratio of the component (1/1 for the stock unit itself). */
    ratio: RatioText;
};

/**
 * BR3: effective recipe quantity per component item of one FG item, in the component stock unit. A line counts
 * quantity × line-unit ratio × (FG size when `use_size_calc`, else 1), as an exact fraction, converted once to a
 * decimal. A size line of an FG without a size counts 0, as the item BOM does. Lines of one item are summed.
 */
export const effectiveQuantityByItem = (lines: DiscontinueRecipeLine[]): Map<string, Prisma.Decimal> => {
    const result = new Map<string, Prisma.Decimal>();
    for (const line of lines) {
        const exact = multiplyRatio(quantityInItemUnit(line.quantity, line.ratio), parseRatio(line.use_size_calc ? (line.fg_size ?? 0) : 1));
        const effective = new PreciseDecimal(exact.n.toString()).div(exact.d.toString());
        result.set(line.item_id, new PreciseDecimal(result.get(line.item_id) ?? ZERO).add(effective));
    }
    return result;
};

export type AnchorNeeds = { valid: boolean; equivalentFg: Prisma.Decimal; needs: Map<string, Prisma.Decimal> };

/**
 * BR5: equivalent FG = anchor quantity ÷ effective quantity of the anchor item; need per component = equivalent FG ×
 * its effective quantity. The need multiplies before it divides and rounds once, half-up, to 8 decimals.
 * The equivalent FG keeps full precision; only the response rounds it.
 * No anchor, or an anchor item that is not a counted recipe item with effective quantity > 0, is invalid.
 */
export const computeAnchorNeeds = (
    anchor: { item_id: string; quantity: Prisma.Decimal } | null,
    effective: Map<string, Prisma.Decimal>,
): AnchorNeeds => {
    const anchorEffective = anchor ? effective.get(anchor.item_id) : undefined;
    if (!anchor || !anchorEffective || anchorEffective.lte(0)) {
        return { valid: false, equivalentFg: ZERO, needs: new Map([...effective.keys()].map((itemId) => [itemId, ZERO])) };
    }
    const quantity = new PreciseDecimal(anchor.quantity);
    const needs = new Map([...effective].map(([itemId, itemEffective]) => [
        itemId,
        quantity.mul(itemEffective).div(anchorEffective).toDecimalPlaces(NEED_DECIMALS, Prisma.Decimal.ROUND_HALF_UP),
    ]));
    return { valid: true, equivalentFg: quantity.div(anchorEffective), needs };
};

export type DiscontinueLossValues = {
    stock: number;
    open_po: number;
    need: number;
    need_to_buy: number;
    remaining: number;
    unit_price: number | null;
    remaining_value: number | null;
    purchase_value: number | null;
};

const value = (quantity: Prisma.Decimal, unitPrice: Prisma.Decimal | null): number | null =>
    unitPrice === null ? null : quantity.mul(unitPrice).toDecimalPlaces(VALUE_DECIMALS, Prisma.Decimal.ROUND_HALF_UP).toNumber();

/**
 * BR6: one loss row. `stock` is the live GOOD total of every live Warehouse, QC included (ID2). Negative stock or Open PO
 * counts as 0; a missing price gives null values (BR7).
 */
export const computeLossRow = (input: { stock: number; openPo: number; need: Prisma.Decimal; unitPrice: Prisma.Decimal | null }): DiscontinueLossValues => {
    const stock = Prisma.Decimal.max(0, input.stock);
    const openPo = Prisma.Decimal.max(0, input.openPo);
    const needToBuy = Prisma.Decimal.max(0, input.need.sub(stock).sub(openPo));
    const remaining = Prisma.Decimal.max(0, stock.sub(input.need));
    return {
        stock: stock.toNumber(),
        open_po: openPo.toNumber(),
        need: input.need.toNumber(),
        need_to_buy: needToBuy.toNumber(),
        remaining: remaining.toNumber(),
        unit_price: input.unitPrice?.toNumber() ?? null,
        remaining_value: value(remaining, input.unitPrice),
        purchase_value: value(needToBuy, input.unitPrice),
    };
};

/** BR6 totals: the sum of the row values; a row without a price counts in `missing_prices`. */
export const sumLoss = (rows: DiscontinueLossValues[]): { remaining_value: number; purchase_value: number; missing_prices: number } => ({
    remaining_value: rows.reduce((total, row) => total.add(row.remaining_value ?? 0), ZERO).toNumber(),
    purchase_value: rows.reduce((total, row) => total.add(row.purchase_value ?? 0), ZERO).toNumber(),
    missing_prices: rows.filter((row) => row.unit_price === null).length,
});

/** Work Order quantity scale, DECIMAL(18,2). */
const WORK_ORDER_DECIMALS = 2;

/** BR8: recommendation = max(0, total need − stock − Open PO), rounded half-up to the Work Order scale. Negative supply counts as 0. */
export const recommendationOf = (totalNeed: Prisma.Decimal, stock: number, openPo: number): Prisma.Decimal =>
    Prisma.Decimal.max(0, totalNeed.sub(Math.max(0, stock)).sub(Math.max(0, openPo)))
        .toDecimalPlaces(WORK_ORDER_DECIMALS, Prisma.Decimal.ROUND_HALF_UP);

export type DiscontinueRates = { usd_sell: Prisma.Decimal; cny_sell: Prisma.Decimal; eur_sell: Prisma.Decimal; jpy_sell: Prisma.Decimal | null };

/** BR7: the supplier unit price in IDR; a foreign currency without a valid snapshot has no price (N4). */
export const priceInIdr = (
    unitPrice: Prisma.Decimal,
    currency: "IDR" | "USD" | "CNY" | "EUR" | "JPY",
    rates: DiscontinueRates | null,
): Prisma.Decimal | null => {
    if (currency === "IDR") return unitPrice;
    if (!rates) return null;
    const rate = { USD: rates.usd_sell, CNY: rates.cny_sell, EUR: rates.eur_sell, JPY: rates.jpy_sell }[currency];
    return rate ? unitPrice.mul(rate).toDecimalPlaces(PRICE_DECIMALS, Prisma.Decimal.ROUND_HALF_UP) : null;
};
