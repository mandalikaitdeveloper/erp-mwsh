import { ResponseRecommendationApproveSchema } from "@erp/shared/forecast/recommendation/recommendation-approval.schema";
import app from "../../../../app.js";
import prisma from "../../../../config/prisma.js";
import { discontinueUnit } from "../../../forecast/sign-off/recommendation-flow.fixtures.js";
import { dataOf, postJson } from "../../../forecast/sign-off/sign-off.route-helpers.js";
import { createSupplier, SUPPLIER_PREFIX } from "../../../fixtures/legacy-move.fixture.js";
import { cleanupApproveFlow, only, waitingUnit } from "./recommendation-approval.fixtures.js";

// Fixtures of the draft delete tests (T38): a Draft PO that a real approve made, and the DELETE request. The files keep their own years.

export const APPROVE_URL = "/api/app/purchase/po/recommendation-approval/approve";

/** The delete audit rows of the Draft POs of these tests restrict the supplier, so they go before the approve flow cleanup. */
export async function cleanupDeleteFlow() {
    const suppliers = await prisma.supplier.findMany({ where: { slug: { startsWith: SUPPLIER_PREFIX } }, select: { id: true } });
    await prisma.purchaseOrderDeletionAudit.deleteMany({ where: { supplier_id: { in: suppliers.map((supplier) => supplier.id) } } });
    await cleanupApproveFlow();
}

export const deleteDraftRequest = async (slug: string, body: Record<string, unknown>, token: string): Promise<Response> =>
    app.request(`/api/app/purchase/po/${slug}`, {
        method: "DELETE",
        headers: { "content-type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(body),
    });

/** A Draft PO that the approve made from one Discontinue unit per month (the months of one supplier merge into one draft). */
export async function makeRecommendationDraft(options: { year: number; months: number[]; approveToken: string }) {
    const supplier = await createSupplier("d", "LOCAL");
    const units = [];
    for (const month of options.months) {
        units.push(await waitingUnit(discontinueUnit(month, options.year), [{ suffix: `D${month}`, quantity: 5, supplierId: supplier.id }]));
    }
    const res = await postJson(APPROVE_URL, { idempotency_key: crypto.randomUUID(), grouping: "MERGE", units: units.map((unit) => unit.entry) }, options.approveToken);
    if (res.status !== 200) throw new Error(`The approve answered ${res.status}`);
    const po = only(await prisma.purchaseOrder.findMany({ where: { supplier_id: supplier.id } }));
    return { supplier, po, units, approveResponse: ResponseRecommendationApproveSchema.parse(await dataOf(res)) };
}
