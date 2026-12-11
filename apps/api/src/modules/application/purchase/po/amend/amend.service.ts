import { Prisma, type PurchaseChargeBilledBy, type PurchaseChargeTreatment } from "@prisma/client";
import { UNIT_PRICE_DECIMALS } from "@erp/shared/lib/unit-price";
import { zDate } from "@erp/shared/lib/boundary";
import { buildPurchaseOrderNumber, isConformingPurchaseOrderNumber, parsePurchaseOrderNumber, type RequestPurchaseOrderNumberChangeDTO } from "@erp/shared/purchase/po/po-number-series";
import { prisma } from "../../../../../config/prisma.js";
import { auditIdentityOf, logActivityForTransaction } from "../../../../../lib/activity-logger.js";
import { BadRequestError, ConflictError, ValidationError } from "../../../../../lib/errors.js";
import type { RequestUser } from "../../../../../types/index.js";
import type { ResponsePurchaseOrderDTO } from "../po.schema.js";
import type { RequestPurchaseOrderAmendDTO } from "./amend.schema.js";
import { jakartaDay, findMasterRate, resolveApprovalRate } from "../../internal/purchase-order.shared.js";
import { makeSlug } from "../../internal/purchase-order.shared.js";
import { resolveDetail, storedChargeChoices } from "../po.service.js";
import { assertChargeChoices, resolveChargeChoices, type ChargeChoices } from "../../internal/purchase-order.shared.js";
import { assertPurchaseOrderPermission, assertPurchaseTotalsWithinBounds, calculatePurchaseOrderTotals, chargeInputsFromRows, isNumberTakenError, isPurchaseOrderNumberHeld, lineSnapshot, lockPurchaseOrder, lockPurchaseOrderItems, lockPurchaseOrderNumberSequence, manualNumberTakenError, recalculatePaymentStatus, resolveChargeCategories, stalePurchaseOrder, supplierFromLockedPo, type ChargeInput, type LockedPurchaseOrderRow } from "../../internal/purchase-order.shared.js";
import { planAmendLineQuantity, resolveAmendPaymentTerms, type AmendQtyPlan, type ResolvedAmendTerm } from "./amend.utils.js";
import { loadSupplierCoverageForItems, purchasePeriodKey } from "../../internal/purchase.coverage.shared.js";
import { derivePurchaseOrderStatusFromDb, lockAllocatedWorkOrders, assertPurchaseOrderDateAllowed, findNumberChangeBlock, NUMBER_CHANGE_BLOCK_MESSAGE, workOrderMonthKey } from "../../internal/purchase-order.shared.js";
import { allocatePurchaseOrderNumber, automaticNumberTakenError, purchaseOrderNumberSeries } from "../../internal/purchase-order-number.shared.js";
import { amendRequestKey, findDecisionReplay, storeDecisionRequest } from "../../internal/purchase-request-replay.shared.js";
import { assertNoActivePoLineForRm } from "../po.service.js";

/** `replayed`: the stored first response of the key (BR17). `auditLogged`: the service wrote the activity log. */
export type AmendPurchaseOrderResult = { data: ResponsePurchaseOrderDTO; activity: string; replayed: boolean; auditLogged: boolean };

const CHOICE_LABELS = { no_additional_charges: "Tanpa biaya tambahan", vat_exempt: "Non-PPN" } as const;
const iso = (value: Date | null): string | null => value?.toISOString() ?? null;
// CODE be r1 BC-1: `zDate` accepts a timestamp, and `@db.Date` stores its UTC day. A request date is read as that
// day, so a timestamp on the stored day is the same date; the number and the series period come from the day.
// CODE be r2 R2B-1: a copy with the UTC time cleared keeps the years 0 to 99, which `Date.UTC` maps to 1900 to 1999.
const utcDay = (value: Date): Date => {
    const day = new Date(value.getTime());
    day.setUTCHours(0, 0, 0, 0);
    return day;
};
const sameDay = (left: Date | null, right: Date | null): boolean =>
    (left === null ? null : utcDay(left).getTime()) === (right === null ? null : utcDay(right).getTime());
// CODE be r2 R2B-1: a timestamp can pass the wire check of its local calendar day while its UTC day cannot be read
// back by the shared wire date (`zDate`, for example the year 99). The change row and the replay would then fail to
// parse, so the amend refuses such a day on its field before any write.
const DATE_NOT_HOLDABLE_MESSAGE = "Tanggal tidak valid";
const requestDay = (field: "po_date" | "expected_delivery_date", value: Date | string): Date => {
    const day = utcDay(new Date(value));
    if (!zDate.safeParse(day.toISOString().slice(0, 10)).success) {
        throw new ValidationError(DATE_NOT_HOLDABLE_MESSAGE, [{ path: [field], message: DATE_NOT_HOLDABLE_MESSAGE }]);
    }
    return day;
};
const numberChangeError = (message: string): ValidationError => new ValidationError(message, [{ path: ["po_number_change"], message }]);

/** `MANUAL`: the user gave the sequence value (BR13). `SERVER`: the server chose the number. `NONE`: no change. */
type AmendNumber = { poNumber: string | null; source: "NONE" | "MANUAL" | "SERVER" };

/** The series of a number that the server built, read back with the shared grammar (data.md → Number grammar). */
function seriesOfBuiltNumber(poNumber: string): { seriesKey: string; sequenceValue: number } {
    const parsed = parsePurchaseOrderNumber(poNumber);
    // A built number always follows the grammar; the check only narrows the type.
    if (parsed === null) throw new ValidationError("Nomor PO tidak valid");
    return parsed;
}

/**
 * flow.md → Change action, number step (BR9–BR14). The caller runs it after every other lock of the amend,
 * so the sequence row is the last row lock (D14, AB10). The target series is the series of the PO with the
 * period of the new PO date. A PO without a series (BR8) gets 409 in every branch that changes the number.
 */
async function resolveAmendNumber(
    tx: Prisma.TransactionClient,
    po: LockedPurchaseOrderRow,
    nextPoDate: Date,
    poDateChanged: boolean,
    change: RequestPurchaseOrderNumberChangeDTO | undefined,
): Promise<AmendNumber> {
    // BR11: no number choice and no move to another day keep the number.
    if (change === undefined && !poDateChanged) return { poNumber: po.po_number, source: "NONE" };
    const series = purchaseOrderNumberSeries(supplierFromLockedPo(po));
    // BR8: the allocation answers 409 PURCHASE_FRAGRANCE_PREFIX_NOT_SET before any read.
    if (series === null) return { poNumber: await allocatePurchaseOrderNumber(tx, series, nextPoDate), source: "SERVER" };
    if (change?.mode === "MANUAL") {
        // BR13, S10: the server builds the number from the PO prefix, the new PO date, and the 3 digits.
        const built = buildPurchaseOrderNumber(series, nextPoDate, Number(change.sequence));
        if (built === po.po_number) return { poNumber: po.po_number, source: "NONE" };
        const { seriesKey, sequenceValue } = seriesOfBuiltNumber(built);
        await lockPurchaseOrderNumberSequence(tx, seriesKey);
        // BR14: another PO holds the value, or the text is a retired number of this PO. last_value stays (BR5).
        if (await isPurchaseOrderNumberHeld(tx, { seriesKey, sequenceValue, poNumber: built, poId: po.id })) throw manualNumberTakenError();
        return { poNumber: built, source: "MANUAL" };
    }
    if (change?.mode === "AUTOMATIC") {
        // BR12: the stored number against the stored PO date; AUTOMATIC never moves the date (AC41).
        if (isConformingPurchaseOrderNumber(po.po_number, series, po.po_date)) throw numberChangeError("Nomor PO sudah sesuai format");
        return { poNumber: await allocatePurchaseOrderNumber(tx, series, po.po_date), source: "SERVER" };
    }
    // BR10: a fragrance number in the format of its prefix keeps its value inside the year, unless another
    // PO holds that value in the year or the new text is a retired number of this PO.
    const stored = po.po_number === null ? null : parsePurchaseOrderNumber(po.po_number);
    if (series.format === "FRAGRANCE" && stored?.format === "FRAGRANCE") {
        const kept = buildPurchaseOrderNumber(series, nextPoDate, stored.sequenceValue);
        const { seriesKey } = seriesOfBuiltNumber(kept);
        if (seriesKey === stored.seriesKey) {
            await lockPurchaseOrderNumberSequence(tx, seriesKey);
            if (!(await isPurchaseOrderNumberHeld(tx, { seriesKey, sequenceValue: stored.sequenceValue, poNumber: kept, poId: po.id }))) {
                return { poNumber: kept, source: "SERVER" };
            }
        }
    }
    // BR9, BR10: the next automatic number of the prefix on the new PO date; last_value moves.
    return { poNumber: await allocatePurchaseOrderNumber(tx, series, nextPoDate), source: "SERVER" };
}

export const amendPurchaseOrder = async (
    slug: string,
    body: RequestPurchaseOrderAmendDTO,
    actor: RequestUser,
    actorEmail: string,
): Promise<AmendPurchaseOrderResult> => {
    return prisma.$transaction(async (tx): Promise<AmendPurchaseOrderResult> => {
        const po = await lockPurchaseOrder(tx, slug);
        assertPurchaseOrderPermission(actor, supplierFromLockedPo(po), "amend");
        // BR17, S11 (flow.md step 2): the replay lookup comes right after the permission check, before any state rule.
        const key = amendRequestKey(po.id, actor, body);
        const replay = await findDecisionReplay(tx, key);
        if (replay) return { data: replay, activity: "", replayed: true, auditLogged: false };
        const numberChange = body.po_number_change;
        if (po.status !== "ORDERED" && po.status !== "PARTIALLY_RECEIVED") {
            // BR15: a date or number change on a PO outside the amendable statuses reports the
            // number-change block on its field (AC15), not the general amend gate.
            if (body.po_date !== undefined || numberChange !== undefined) {
                const path = numberChange !== undefined ? "po_number_change" : "po_date";
                const message = NUMBER_CHANGE_BLOCK_MESSAGE.STATUS;
                throw new ValidationError(message, [{ path: [path], message }]);
            }
            throw new ValidationError("Purchase Order tidak dapat di-amend pada status ini");
        }
        if (po.version !== body.expected_version) stalePurchaseOrder();

        const items = await lockPurchaseOrderItems(tx, po.id);
        // flow.md step 5 (BR15, BR2, BR3): the change block, AUTOMATIC without a date change, and the date rule.
        const requestedPoDate = body.po_date === undefined ? null : requestDay("po_date", body.po_date);
        const poDateChanged = requestedPoDate !== null && !sameDay(po.po_date, requestedPoDate);
        const nextPoDate = poDateChanged && requestedPoDate !== null ? requestedPoDate : po.po_date;
        if (poDateChanged || numberChange !== undefined) {
            // BR15: only an ORDERED PO without a receipt or a QC incoming may change them.
            const block = await findNumberChangeBlock(tx, po);
            if (block !== null) {
                const message = NUMBER_CHANGE_BLOCK_MESSAGE[block];
                throw new ValidationError(message, [{ path: [poDateChanged ? "po_date" : "po_number_change"], message }]);
            }
            // AC41: "Format baru" replaces the number on the stored PO date only.
            if (numberChange?.mode === "AUTOMATIC" && poDateChanged) {
                throw numberChangeError("Format baru hanya bisa dipilih tanpa mengubah Tanggal PO");
            }
            // BR2, BR3: the date rule runs whenever this section runs, so a number-only change cannot
            // skip it on legacy data (CODE be r1 F3).
            const woMonths = (await tx.pOWorkOrderAllocation.findMany({
                where: { po_item: { po_id: po.id } },
                select: { work_order: { select: { month: true, year: true } } },
            })).map((row) => workOrderMonthKey(row.work_order.month, row.work_order.year));
            assertPurchaseOrderDateAllowed(woMonths, nextPoDate);
            if (purchasePeriodKey(nextPoDate) !== purchasePeriodKey(po.po_date) && po.source !== "MANUAL") {
                // po-number-edit BR13: a moved free PO still passes the one-active-PO rule of the new month.
                try {
                    await assertNoActivePoLineForRm(tx, items.map((item) => item.rm_id), nextPoDate, po.id);
                } catch (error) {
                    if (error instanceof ValidationError) {
                        throw new ValidationError(error.message, [{ path: ["po_date"], message: error.message }]);
                    }
                    throw error;
                }
            }
        }
        const existingTerms = await tx.purchaseOrderPaymentTerm.findMany({ where: { po_id: po.id }, orderBy: { sort_order: "asc" } });
        const nextCurrency = body.currency ?? po.currency;
        const currencyChanged = nextCurrency !== po.currency;

        let rate = po.exchange_rate;
        let rateDate = po.exchange_rate_date;
        let historyId = po.exchange_rate_history_id;
        if (nextCurrency === "IDR" && body.exchange_rate !== undefined && body.exchange_rate !== 1) {
            throw new ValidationError("Kurs PO IDR selalu 1", [{ path: ["exchange_rate"], message: "Kurs PO IDR selalu 1" }]);
        }
        if (currencyChanged) {
            if (existingTerms.some((term) => term.status === "PAID")) {
                throw new BadRequestError("Mata uang tidak dapat diganti selama ada termin yang sudah dibayar", "AMEND_CURRENCY_PAID_TERM_EXISTS");
            }
            const priced = new Set((body.items ?? []).filter((item) => item.unit_price !== undefined).map((item) => item.item_slug));
            if (items.some((item) => !priced.has(item.slug))) {
                throw new BadRequestError("Ganti mata uang wajib menyertakan harga baru untuk semua item", "AMEND_CURRENCY_REQUIRES_ALL_PRICES");
            }
            if (body.charges === undefined) {
                throw new BadRequestError("Ganti mata uang wajib menyertakan biaya tambahan", "AMEND_CURRENCY_REQUIRES_CHARGES");
            }
            if (body.exchange_rate !== undefined && nextCurrency !== "IDR") {
                // Negotiated rate (2026-10-23): the master snapshot is kept for comparison only.
                const master = await findMasterRate(tx, nextCurrency);
                rate = new Prisma.Decimal(body.exchange_rate);
                rateDate = jakartaDay(new Date());
                historyId = master?.snapshotId ?? null;
            } else {
                const resolved = await resolveApprovalRate(tx, nextCurrency).catch((error: unknown) => {
                    if (error instanceof BadRequestError && error.code === "PURCHASE_EXCHANGE_RATE_UNAVAILABLE") {
                        throw new BadRequestError(`Kurs master ${nextCurrency} tidak tersedia, amend mata uang tidak bisa dilakukan`, error.code);
                    }
                    throw error;
                });
                if (resolved.snapshotId !== (body.expected_exchange_rate_history_id ?? null)) {
                    throw new ConflictError("Kurs master berubah sejak pratinjau. Muat ulang sebelum menyimpan amend", "PURCHASE_EXCHANGE_RATE_CHANGED");
                }
                rate = resolved.rate;
                rateDate = resolved.fetchedAt ? jakartaDay(resolved.fetchedAt) : null;
                historyId = resolved.snapshotId;
            }
        } else if (body.exchange_rate !== undefined && !rate.equals(body.exchange_rate)) {
            if (existingTerms.some((term) => term.status === "PAID")) {
                throw new BadRequestError("Kurs tidak dapat diganti selama ada termin yang sudah dibayar", "AMEND_RATE_PAID_TERM_EXISTS");
            }
            rate = new Prisma.Decimal(body.exchange_rate);
            rateDate = jakartaDay(new Date());
        }
        const rateChanged = currencyChanged || !rate.equals(po.exchange_rate);

        const itemBySlug = new Map(items.map((item) => [item.slug, item]));
        const lineInputs = (body.items ?? []).map((input, index) => {
            const item = itemBySlug.get(input.item_slug);
            if (!item) throw new ValidationError("Item PO tidak ditemukan", [{ path: ["items", index, "item_slug"], message: "Item bukan milik Purchase Order ini" }]);
            return { item, index, input };
        });
        const priceInputs = lineInputs.flatMap(({ item, index, input }) => input.unit_price === undefined ? []
            : [{ item, index, unitPrice: new Prisma.Decimal(input.unit_price), sync: input.sync_master_price === true }]);

        // Hotfix 2026-11-04: a line quantity can change on an open PO. Lower bound: cancelled + received
        // + legacy missing + quantity still in Incoming documents. Work Order rows never change.
        const qtyInputs = lineInputs.flatMap(({ item, index, input }) => input.ordered_qty === undefined || item.ordered_qty.equals(input.ordered_qty) ? []
            : [{ item, index, orderedQty: new Prisma.Decimal(input.ordered_qty) }]);
        const qtyPlans = new Map<string, AmendQtyPlan>();
        if (qtyInputs.length > 0) {
            // BR12: a writer that moves a reservation holds the WO rows (same order as cancel: PO, items, WOs).
            await lockAllocatedWorkOrders(tx, po.id);
            const coverage = new Map((await loadSupplierCoverageForItems(tx, qtyInputs.map((row) => row.item.id))).map((row) => [row.po_item_id, row]));
            const allocationRows = await tx.pOWorkOrderAllocation.findMany({
                where: { po_item_id: { in: qtyInputs.map((row) => row.item.id) } },
                select: { id: true, po_item_id: true, work_order_id: true, allocated_qty: true, cancelled_qty: true, work_order: { select: { month: true, year: true } } },
            });
            for (const { item, index, orderedQty } of qtyInputs) {
                const line = coverage.get(item.id);
                const floor = item.cancelled_qty
                    .plus(line?.supplier_received_qty ?? 0)
                    .plus(line?.legacy_missing_qty ?? 0)
                    .plus(line?.active_incoming_qty ?? 0)
                    .plus(line?.uncounted_received_qty ?? 0);
                if (orderedQty.lessThan(floor)) {
                    const message = `Qty minimal ${floor.toFixed(2)} (sudah dibatalkan, diterima, atau sedang di Incoming)`;
                    throw new ValidationError(message, [{ path: ["items", index, "ordered_qty"], message }]);
                }
                qtyPlans.set(item.id, planAmendLineQuantity({
                    ordered: item.ordered_qty, cancelled: item.cancelled_qty, manual: item.manual_qty, next: orderedQty,
                    allocations: allocationRows.filter((row) => row.po_item_id === item.id).map((row) => ({
                        id: row.id, workOrderId: row.work_order_id, month: row.work_order.month, year: row.work_order.year,
                        allocated: row.allocated_qty, cancelled: row.cancelled_qty,
                    })),
                }));
            }
        }
        const qtyBySlug = new Map(qtyInputs.map((input) => [input.item.slug, input.orderedQty]));

        const syncInputs = priceInputs.filter((input) => input.sync);
        const syncWrites: Array<{ supplierMaterialId: number; unitPrice: Prisma.Decimal }> = [];
        if (syncInputs.length > 0) {
            const materials = await tx.$queryRaw<Array<{ id: number; raw_material_id: string }>>(Prisma.sql`
                SELECT id, raw_material_id FROM "supplier_materials"
                WHERE supplier_id = ${po.supplier_id} AND raw_material_id IN (${Prisma.join(syncInputs.map((input) => input.item.rm_id))})
                ORDER BY id
                FOR UPDATE
            `);
            const materialByRm = new Map(materials.map((row) => [row.raw_material_id, row.id]));
            for (const input of syncInputs) {
                const path = ["items", input.index, "sync_master_price"];
                const supplierMaterialId = materialByRm.get(input.item.rm_id);
                if (supplierMaterialId === undefined) {
                    throw new ValidationError("Supplier belum terdaftar untuk RM ini", [{ path, message: "Supplier belum terdaftar untuk RM ini" }]);
                }
                syncWrites.push({ supplierMaterialId, unitPrice: input.unitPrice });
            }
        }

        const priceBySlug = new Map(priceInputs.map((input) => [input.item.slug, input.unitPrice]));
        const nextLines = items.map((item) => ({ item, unitPrice: priceBySlug.get(item.slug) ?? item.unit_price, orderedQty: qtyBySlug.get(item.slug) ?? item.ordered_qty }));
        const pricedLines = currencyChanged ? nextLines : nextLines.filter((line) => !line.unitPrice.equals(line.item.unit_price));
        const qtyLines = nextLines.filter((line) => !line.orderedQty.equals(line.item.ordered_qty));
        // The audit lists re-priced and re-quantified lines; a rate change moves every IDR line snapshot.
        const changedLines = nextLines.filter((line) => pricedLines.includes(line) || qtyLines.includes(line));
        const snapshotLines = rateChanged ? nextLines : changedLines;

        const chargeRows = await tx.purchaseOrderCharge.findMany({ where: { po_id: po.id }, orderBy: { sort_order: "asc" } });
        const financialsTouched = rateChanged || body.items !== undefined || body.charges !== undefined || qtyLines.length > 0;
        const chargeInputs: ChargeInput[] = body.charges === undefined
            ? chargeInputsFromRows(chargeRows)
            : await resolveChargeCategories(tx, body.charges, po.id);
        // BR14: an omitted flag keeps its stored value; BR11 is checked on the result.
        const storedChoices = await storedChargeChoices(tx, po.id);
        const choices = resolveChargeChoices(storedChoices, body);
        assertChargeChoices(choices, chargeInputs);
        const choiceChanges = (["no_additional_charges", "vat_exempt"] as const).filter((field) => choices[field] !== storedChoices[field]);
        const computed = financialsTouched
            ? calculatePurchaseOrderTotals(nextLines.map((line) => ({ orderedQty: line.orderedQty.minus(line.item.cancelled_qty), unitPrice: line.unitPrice })), rate, chargeInputs)
            : null;
        if (computed) assertPurchaseTotalsWithinBounds(computed);
        const amounts = computed ?? {
            subtotalAmount: po.subtotal_amount, subtotalAmountIdr: po.subtotal_amount_idr, totalAmount: po.total_amount, totalAmountIdr: po.total_amount_idr,
            supplierPayableAmount: po.supplier_payable_amount, supplierPayableAmountIdr: po.supplier_payable_amount_idr, resolvedCharges: [],
        };
        const totalChanged = !amounts.totalAmount.equals(po.total_amount) || !amounts.totalAmountIdr.equals(po.total_amount_idr);
        // Payment terms are owed to the supplier, so only a supplier-payable change forces a new term schedule.
        const supplierPayableChanged = !amounts.supplierPayableAmount.equals(po.supplier_payable_amount) || !amounts.supplierPayableAmountIdr.equals(po.supplier_payable_amount_idr);
        const chargesChanged = computed !== null && (
            chargeRows.length !== computed.resolvedCharges.length
            || computed.resolvedCharges.some((charge, index) => {
                const old = chargeRows[index];
                return old === undefined || old.label !== charge.label || old.charge_type !== charge.chargeType
                    || (old.percent_value?.toFixed(2) ?? null) !== (charge.percentValue?.toFixed(2) ?? null)
                    || !old.amount.equals(charge.amount) || !old.amount_idr.equals(charge.amountIdr)
                    || old.category_id !== charge.categoryId || old.treatment !== charge.treatment || old.billed_by !== charge.billedBy;
            })
        );

        if (supplierPayableChanged && body.payment_terms === undefined && existingTerms.length > 0) {
            throw new BadRequestError("Tagihan supplier berubah; susunan termin pembayaran wajib dikirim", "AMEND_PAYMENT_TERMS_REQUIRED");
        }
        // A rate change moves every term's IDR split even when the IDR payable rounds to the same value, so the
        // stored terms are re-resolved at the new rate when the client does not resend them.
        const termInputs = body.payment_terms?.map((term) => ({ ...(term.slug === undefined ? {} : { slug: term.slug }), amount: term.amount, due_date: new Date(term.due_date) }))
            ?? (rateChanged && existingTerms.length > 0
                ? existingTerms.map((term) => ({ slug: term.slug, amount: term.amount.toNumber(), due_date: term.due_date }))
                : undefined);
        let resolvedTerms: ResolvedAmendTerm[] | null = null;
        if (termInputs !== undefined) {
            resolvedTerms = resolveAmendPaymentTerms({
                totalAmount: amounts.supplierPayableAmount, totalAmountIdr: amounts.supplierPayableAmountIdr, exchangeRate: rate,
                existing: existingTerms, newSlug: () => makeSlug("pot"), incoming: termInputs,
            });
        }
        const existingBySlug = new Map(existingTerms.map((term) => [term.slug, term]));
        const isUnchangedTerm = (term: ResolvedAmendTerm): boolean => {
            const old = existingBySlug.get(term.slug);
            return old !== undefined && old.sort_order === term.sortOrder && old.amount.equals(term.amount)
                && old.amount_idr.equals(term.amountIdr) && old.percent_of_total.equals(term.percentOfTotal)
                && old.due_date.getTime() === term.dueDate.getTime();
        };
        const termsChanged = resolvedTerms !== null
            && (resolvedTerms.length !== existingTerms.length || resolvedTerms.some((term) => !isUnchangedTerm(term)));

        const nextEta = body.expected_delivery_date === undefined ? po.expected_delivery_date
            : body.expected_delivery_date === null ? null : requestDay("expected_delivery_date", body.expected_delivery_date);
        const etaChanged = !sameDay(po.expected_delivery_date, nextEta);

        // flow.md step 7 (D14, AB10): the number step takes the sequence row, the last row lock of the amend.
        const nextNumber = await resolveAmendNumber(tx, po, nextPoDate, poDateChanged, numberChange);
        const nextPoNumber = nextNumber.poNumber;
        const poNumberChanged = nextPoNumber !== po.po_number;
        const poDateOrNumberChanged = poDateChanged || poNumberChanged;
        if (!etaChanged && !rateChanged && pricedLines.length === 0 && qtyLines.length === 0 && !chargesChanged && !termsChanged
            && choiceChanges.length === 0 && !poDateOrNumberChanged) {
            throw new ValidationError("Tidak ada perubahan pada PO");
        }

        if (snapshotLines.length > 0) {
            const rows = snapshotLines.map((line) => {
                const snap = lineSnapshot(line.orderedQty, line.unitPrice, rate);
                const manualQty = qtyPlans.get(line.item.id)?.manualQty ?? line.item.manual_qty;
                return Prisma.sql`(${line.item.id}, ${line.unitPrice.toFixed(UNIT_PRICE_DECIMALS)}::numeric, ${snap.unit_price_idr.toFixed(UNIT_PRICE_DECIMALS)}::numeric, ${snap.line_total.toFixed(2)}::numeric, ${snap.line_total_idr.toFixed(2)}::numeric, ${line.orderedQty.toFixed(2)}::numeric, ${manualQty.toFixed(2)}::numeric)`;
            });
            await tx.$executeRaw(Prisma.sql`
                UPDATE purchase_order_items AS i
                SET unit_price = v.unit_price, unit_price_idr = v.unit_price_idr, line_total = v.line_total, line_total_idr = v.line_total_idr,
                    ordered_qty = v.ordered_qty, manual_qty = v.manual_qty, updated_at = NOW() AT TIME ZONE 'UTC'
                FROM (VALUES ${Prisma.join(rows)}) AS v(id, unit_price, unit_price_idr, line_total, line_total_idr, ordered_qty, manual_qty)
                WHERE i.id = v.id
            `);
        }
        const allocationWrites = [...qtyPlans.values()].flatMap((plan) => plan.allocations);
        const allocationRemovals = [...qtyPlans.values()].flatMap((plan) => plan.removed);
        if (allocationWrites.length > 0) {
            await tx.$executeRaw(Prisma.sql`
                UPDATE po_work_order_allocations AS a
                SET allocated_qty = v.allocated_qty, updated_by = ${actorEmail}, updated_at = NOW() AT TIME ZONE 'UTC'
                FROM (VALUES ${Prisma.join(allocationWrites.map((row) => Prisma.sql`(${row.id}::text, ${row.allocated.toFixed(2)}::numeric)`))}) AS v(id, allocated_qty)
                WHERE a.id = v.id
            `);
        }
        if (allocationRemovals.length > 0) await tx.pOWorkOrderAllocation.deleteMany({ where: { id: { in: allocationRemovals } } });
        // A cut down to the received quantity can close a line, so the status follows the new coverage.
        const nextStatus = qtyLines.length > 0 ? await derivePurchaseOrderStatusFromDb(tx, po.id) : po.status;
        if (nextStatus === "CANCELLED") {
            throw new ValidationError("Qty baru membatalkan seluruh PO; gunakan Batalkan Sisa PO");
        }
        if (syncWrites.length > 0) {
            await tx.$executeRaw(Prisma.sql`
                UPDATE supplier_materials AS sm
                SET unit_price = v.unit_price, currency = CAST(${nextCurrency} AS "SupplierCurrency"), updated_at = NOW() AT TIME ZONE 'UTC'
                FROM (VALUES ${Prisma.join(syncWrites.map((w) => Prisma.sql`(${w.supplierMaterialId}::integer, ${w.unitPrice.toFixed(UNIT_PRICE_DECIMALS)}::numeric)`))}) AS v(id, unit_price)
                WHERE sm.id = v.id
            `);
        }
        if (chargesChanged && computed) {
            await tx.purchaseOrderCharge.deleteMany({ where: { po_id: po.id } });
            if (computed.resolvedCharges.length > 0) {
                await tx.purchaseOrderCharge.createMany({ data: computed.resolvedCharges.map((charge) => ({
                    slug: makeSlug("poc"), po_id: po.id, label: charge.label, charge_type: charge.chargeType,
                    percent_value: charge.percentValue, amount: charge.amount, amount_idr: charge.amountIdr, sort_order: charge.sortOrder,
                    category_id: charge.categoryId, treatment: charge.treatment, billed_by: charge.billedBy,
                })) });
            }
        }
        let nextPaymentStatus = po.payment_status;
        if (termsChanged && resolvedTerms) {
            // BR13: a term with a payment pinned to it (legacy_term_id, FK Restrict) is never deleted; its amount and due
            // date are locked, so only its display percent and its position can differ.
            const pinnedSlugs = new Set(existingTerms.filter((term) => term.paid_amount.greaterThan(0)).map((term) => term.slug));
            const keep = resolvedTerms.filter((term) => isUnchangedTerm(term) || pinnedSlugs.has(term.slug)).map((term) => term.slug);
            // A term that disappears must not take its documents with it: refuse until they are removed.
            const survivingSlugs = new Set(resolvedTerms.map((term) => term.slug));
            const removedSlugs = existingTerms.map((term) => term.slug).filter((termSlug) => !survivingSlugs.has(termSlug));
            if (removedSlugs.length > 0) {
                const withDocuments = await tx.purchaseOrderPaymentTermDocument.findMany({
                    where: { po_id: po.id, term_slug: { in: removedSlugs }, deleted_at: null },
                    select: { term_slug: true }, distinct: ["term_slug"],
                });
                if (withDocuments.length > 0) {
                    const positions = withDocuments
                        .map((row) => existingTerms.findIndex((term) => term.slug === row.term_slug) + 1)
                        .sort((left, right) => left - right);
                    throw new BadRequestError(`Termin ${positions.join(", ")} masih memiliki dokumen; hapus dokumennya terlebih dahulu`, "PAYMENT_TERM_HAS_DOCUMENTS");
                }
            }
            await tx.purchaseOrderPaymentTerm.deleteMany({ where: { po_id: po.id, slug: { notIn: keep } } });
            // A kept term that changed (percent or position) is updated in place. A position that moves is parked
            // out of the way first, so the unique (po_id, sort_order) never collides with a new or moved term.
            const keptChanged = resolvedTerms.filter((term) => keep.includes(term.slug) && !isUnchangedTerm(term));
            const moved = keptChanged.filter((term) => existingBySlug.get(term.slug)?.sort_order !== term.sortOrder);
            if (moved.length > 0) {
                await tx.purchaseOrderPaymentTerm.updateMany({ where: { po_id: po.id, slug: { in: moved.map((term) => term.slug) } }, data: { sort_order: { increment: 1_000_000 } } });
            }
            const create = resolvedTerms.filter((term) => !keep.includes(term.slug));
            if (create.length > 0) {
                await tx.purchaseOrderPaymentTerm.createMany({ data: create.map((term) => ({
                    slug: term.slug, po_id: po.id, percent_of_total: term.percentOfTotal, due_date: term.dueDate,
                    amount: term.amount, amount_idr: term.amountIdr, status: term.status, paid_at: term.paidAt,
                    paid_by: term.paidBy, sort_order: term.sortOrder,
                    planned_amount: term.amount, planned_amount_idr: term.amountIdr,
                    paid_amount: term.status === "PAID" ? term.amount : 0, paid_amount_idr: term.status === "PAID" ? term.amountIdr : 0,
                })) });
            }
            if (keptChanged.length > 0) {
                await tx.$executeRaw(Prisma.sql`
                    UPDATE purchase_order_payment_terms AS t
                    SET percent_of_total = v.percent_of_total, sort_order = v.sort_order, updated_at = NOW() AT TIME ZONE 'UTC'
                    FROM (VALUES ${Prisma.join(keptChanged.map((term) => Prisma.sql`(${term.slug}::text, ${term.percentOfTotal.toFixed(2)}::numeric, ${term.sortOrder}::integer)`))}) AS v(slug, percent_of_total, sort_order)
                    WHERE t.po_id = ${po.id} AND t.slug = v.slug
                `);
            }
            nextPaymentStatus = recalculatePaymentStatus(resolvedTerms.filter((term) => term.status === "PAID").length, resolvedTerms.length);
        }

        try {
            const updated = await tx.purchaseOrder.updateMany({
                where: { id: po.id, version: po.version },
                data: {
                    expected_delivery_date: nextEta, currency: nextCurrency, exchange_rate: rate,
                    exchange_rate_date: rateDate, exchange_rate_history_id: historyId,
                    subtotal_amount: amounts.subtotalAmount, subtotal_amount_idr: amounts.subtotalAmountIdr,
                    total_amount: amounts.totalAmount, total_amount_idr: amounts.totalAmountIdr,
                    supplier_payable_amount: amounts.supplierPayableAmount, supplier_payable_amount_idr: amounts.supplierPayableAmountIdr,
                    payment_status: nextPaymentStatus, status: nextStatus, version: po.version + 1, updated_by: actorEmail,
                    ...(poDateOrNumberChanged ? { po_date: nextPoDate, po_number: nextPoNumber } : {}),
                    ...choices,
                },
            });
            if (updated.count !== 1) stalePurchaseOrder();
        } catch (error) {
            // D13 (api.md → Error cases): the registry guards are the last guards. A manual value answers at its
            // field; a server-chosen number answers without a field, and a retry takes the next value.
            if (isNumberTakenError(error)) throw nextNumber.source === "MANUAL" ? manualNumberTakenError() : automaticNumberTakenError();
            throw error;
        }

        const auditChanged = etaChanged || rateChanged || changedLines.length > 0 || chargesChanged || choiceChanges.length > 0 || poDateOrNumberChanged;
        // BR17: a changed flag goes into both sides of the AMENDED row; the detail reads it back.
        const choiceSide = (values: ChargeChoices) => Object.fromEntries(choiceChanges.map((field) => [field, values[field]]));
        const hasMoney = changedLines.length > 0 || chargesChanged || totalChanged || supplierPayableChanged;
        if (auditChanged) {
            const categoryIds = [...new Set([...chargeRows.map((row) => row.category_id), ...amounts.resolvedCharges.map((charge) => charge.categoryId)])];
            const categoryNames = new Map((await tx.purchaseChargeCategory.findMany({ where: { id: { in: categoryIds } }, select: { id: true, name: true } }))
                .map((row) => [row.id, row.name]));
            const names = new Map((await tx.purchaseOrderItem.findMany({ where: { id: { in: changedLines.map((line) => line.item.id) } }, select: { id: true, rm_name_snapshot: true } }))
                .map((row) => [row.id, row.rm_name_snapshot]));
            // BR12: a side carries the PO date and number only when the amend changed them.
            const dateNumberSide = (poDate: Date, poNumber: string | null) => ({
                ...(poDateChanged ? { po_date: poDate.toISOString() } : {}),
                ...(poNumberChanged && poNumber !== null ? { po_number: poNumber } : {}),
            });
            const side = (version: number, eta: Date | null, currency: string, exchangeRate: Prisma.Decimal, snapshot: string | null,
                price: (line: (typeof nextLines)[number]) => Prisma.Decimal,
                qty: (line: (typeof nextLines)[number]) => Prisma.Decimal,
                charges: Array<{ label: string; charge_type: "PERCENT" | "FIXED"; percent_value: number | null; amount: number; category_name: string; treatment: PurchaseChargeTreatment; billed_by: PurchaseChargeBilledBy }>,
                totals: { subtotal: Prisma.Decimal; total: Prisma.Decimal; totalIdr: Prisma.Decimal; supplierPayable: Prisma.Decimal; supplierPayableIdr: Prisma.Decimal }) => ({
                version, expected_delivery_date: iso(eta), ...choiceSide(version === po.version ? storedChoices : choices),
                // Money values are only meaningful with their currency, which may change in a later amend.
                ...(rateChanged ? { currency, exchange_rate: exchangeRate.toNumber(), exchange_rate_history_id: snapshot }
                    : hasMoney ? { currency } : {}),
                ...(changedLines.length > 0 ? { items: changedLines.map((line) => ({
                    item_slug: line.item.slug, rm_name: names.get(line.item.id) ?? "", unit_price: price(line).toNumber(),
                    ...(qtyLines.includes(line) ? { ordered_qty: qty(line).toNumber() } : {}),
                })) } : {}),
                ...(chargesChanged ? { charges } : {}),
                ...(totalChanged || supplierPayableChanged ? {
                    subtotal_amount: totals.subtotal.toNumber(), total_amount: totals.total.toNumber(), total_amount_idr: totals.totalIdr.toNumber(),
                    supplier_payable_amount: totals.supplierPayable.toNumber(), supplier_payable_amount_idr: totals.supplierPayableIdr.toNumber(),
                } : {}),
            });
            await tx.purchaseOrderChange.create({ data: {
                po_id: po.id, type: "AMENDED", reason: body.reason, created_by: actorEmail,
                before: {
                    ...side(po.version, po.expected_delivery_date, po.currency, po.exchange_rate, po.exchange_rate_history_id, (line) => line.item.unit_price, (line) => line.item.ordered_qty,
                        chargeRows.map((row) => ({ label: row.label, charge_type: row.charge_type, percent_value: row.percent_value?.toNumber() ?? null, amount: row.amount.toNumber(),
                            category_name: categoryNames.get(row.category_id) ?? "", treatment: row.treatment, billed_by: row.billed_by })),
                        { subtotal: po.subtotal_amount, total: po.total_amount, totalIdr: po.total_amount_idr, supplierPayable: po.supplier_payable_amount, supplierPayableIdr: po.supplier_payable_amount_idr }),
                    ...dateNumberSide(po.po_date, po.po_number),
                },
                after: {
                    ...side(po.version + 1, nextEta, nextCurrency, rate, historyId, (line) => line.unitPrice, (line) => line.orderedQty,
                        amounts.resolvedCharges.map((charge) => ({ label: charge.label, charge_type: charge.chargeType, percent_value: charge.percentValue?.toNumber() ?? null, amount: charge.amount.toNumber(),
                            category_name: categoryNames.get(charge.categoryId) ?? "", treatment: charge.treatment, billed_by: charge.billedBy })),
                        { subtotal: amounts.subtotalAmount, total: amounts.totalAmount, totalIdr: amounts.totalAmountIdr, supplierPayable: amounts.supplierPayableAmount, supplierPayableIdr: amounts.supplierPayableAmountIdr }),
                    ...dateNumberSide(nextPoDate, nextPoNumber),
                },
            } });
        }
        if (termsChanged && resolvedTerms) {
            const auditTerm = (term: { slug: string; percent_of_total: Prisma.Decimal; due_date: Date; amount: Prisma.Decimal; amount_idr: Prisma.Decimal; status: "PAID" | "UNPAID"; paid_at: Date | null; paid_by: string | null; sort_order: number }) => ({
                slug: term.slug, percent_of_total: term.percent_of_total.toNumber(), due_date: term.due_date.toISOString(),
                amount: term.amount.toNumber(), amount_idr: term.amount_idr.toNumber(), status: term.status,
                paid_at: term.paid_at?.toISOString() ?? null, paid_by: term.paid_by, sort_order: term.sort_order,
            });
            await tx.purchaseOrderChange.create({ data: {
                po_id: po.id, type: "PAYMENT_TERMS_AMENDED", reason: body.reason, created_by: actorEmail,
                before: { version: po.version, term_count: existingTerms.length, terms: existingTerms.map(auditTerm) },
                after: { version: po.version + 1, term_count: resolvedTerms.length, terms: resolvedTerms.map((term) => auditTerm({
                    slug: term.slug, percent_of_total: term.percentOfTotal, due_date: term.dueDate, amount: term.amount, amount_idr: term.amountIdr,
                    status: term.status, paid_at: term.paidAt, paid_by: term.paidBy, sort_order: term.sortOrder,
                })) },
            } });
        }

        const parts = [
            etaChanged ? "ETA" : null,
            poDateChanged ? `tanggal ${po.po_date.toISOString().slice(0, 10)}→${nextPoDate.toISOString().slice(0, 10)}` : null,
            poNumberChanged ? `nomor ${po.po_number ?? "-"}→${nextPoNumber ?? "-"}` : null,
            currencyChanged ? `mata uang ${po.currency}→${nextCurrency}` : null,
            !currencyChanged && rateChanged ? `kurs ${po.exchange_rate.toNumber()}→${rate.toNumber()}` : null,
            pricedLines.length > 0 ? `harga ${pricedLines.length} item` : null,
            qtyLines.length > 0 ? `qty ${qtyLines.length} item` : null,
            chargesChanged ? "biaya" : null,
            termsChanged ? "termin" : null,
            ...choiceChanges.map((field) => `${CHOICE_LABELS[field]} ${storedChoices[field]}→${choices[field]}`),
        ].filter((part): part is string => part !== null);
        const activity = `Purchase Order di-amend ${po.slug}: ${parts.join(", ")}`;
        // flow.md step 9 (BR17, S02): the activity log, the response, and the replay row are written in the
        // amend transaction, so a replay returns the first response and writes no second log.
        await logActivityForTransaction(tx, auditIdentityOf(actor), "UPDATE", activity);
        const data = await resolveDetail(po.slug, actor, false, tx);
        await storeDecisionRequest(tx, key, po.id, data);
        return { data, activity, replayed: false, auditLogged: true };
    });
};
