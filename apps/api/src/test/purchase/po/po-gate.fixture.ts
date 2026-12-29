import { createHash, randomUUID } from "node:crypto";
import { afterAll, spyOn } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as s3Lib from "../../../lib/s3.js";
import * as approvalService from "../../../modules/application/purchase/po/approval/approval.service.js";
import type { ParsedSignedDocument } from "../../../modules/application/purchase/po/signed-document/signed-document.upload.shared.js";
import type { RequestPurchaseOrderApproveDTO } from "@erp/shared/purchase/approval/approval.schema";
import { resolveDetail } from "../../../modules/application/purchase/po/po.service.js";
import { readEffectiveApprovalPolicy } from "../../../modules/application/purchase/internal/purchase-approval-policy.shared.js";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import type { RequestUser } from "../../../types/index.js";

// What completeDraftForGate added per PO slug, so clearChargeChoices can restore the legacy shape
// (no header date, no terms) that suites written before the gate rely on after publish.
const added = new Map<string, { date: boolean; terms: boolean }>();

/**
 * Make a DRAFT pass the completeness gate (BR5, BR6, BR10): a header delivery date, the explicit
 * "no charges" and "non-VAT" choices when the draft has no such charge, one 100% term equal to
 * the supplier payable, and a reason on WO lines. Suites that test other rules call it before submit.
 */
export async function completeDraftForGate(slug: string): Promise<void> {
    const po = await prisma.purchaseOrder.findUniqueOrThrow({
        where: { slug },
        select: { id: true, expected_delivery_date: true, supplier_payable_amount: true, supplier_payable_amount_idr: true, charges: { select: { treatment: true } }, payment_terms: { select: { id: true } } },
    });
    added.set(slug, { date: po.expected_delivery_date === null, terms: po.payment_terms.length === 0 });
    await prisma.purchaseOrder.update({
        where: { id: po.id },
        data: {
            expected_delivery_date: po.expected_delivery_date ?? new Date(Date.now() + 14 * 86_400_000),
            no_additional_charges: po.charges.length === 0,
            vat_exempt: !po.charges.some((charge) => charge.treatment === "INPUT_VAT"),
        },
    });
    await prisma.purchaseOrderItem.updateMany({
        where: { po_id: po.id, manual_reason: null, allocations: { some: {} } },
        data: { manual_reason: "Fixture: qty beda WO" },
    });
    if (po.payment_terms.length === 0) {
        await prisma.purchaseOrderPaymentTerm.create({
            data: {
                slug: `pot-gate-${po.id}`, po_id: po.id, percent_of_total: 100, due_date: new Date(Date.now() + 30 * 86_400_000),
                amount: po.supplier_payable_amount, amount_idr: po.supplier_payable_amount_idr, sort_order: 1,
            },
        });
    }
}

/**
 * After publish: clear the explicit choices (so a later charge does not hit the BR11 trigger) and
 * remove the date and term that completeDraftForGate added. For suites that test amend, not the gate.
 */
export async function clearChargeChoices(slug: string): Promise<void> {
    const fixture = added.get(slug);
    await prisma.purchaseOrder.update({
        where: { slug },
        data: { no_additional_charges: false, vat_exempt: false, ...(fixture?.date ? { expected_delivery_date: null } : {}) },
    });
    if (fixture?.terms) await prisma.purchaseOrderPaymentTerm.deleteMany({ where: { po: { slug } } });
    added.delete(slug);
}

/**
 * T18: `idempotency_key` is required on submit and approve (BR13). Suites that test other rules than BR13 may
 * leave it out; the helpers below send a fresh key per call, which is what one dialog open does.
 */
type WithOptionalKey<B> = Omit<B, "idempotency_key"> & { idempotency_key?: string };
export const withDecisionKey = <B extends object>(body: B & { idempotency_key?: string }): B & { idempotency_key: string } =>
    ({ ...body, idempotency_key: body.idempotency_key ?? randomUUID() });

type Decision<T extends (slug: string, body: never, ...rest: never[]) => unknown> = T extends (slug: string, body: infer B, ...rest: infer R) => unknown
    ? (slug: string, body: WithOptionalKey<B>, ...rest: R) => Promise<ResponsePurchaseOrderDTO>
    : never;

/** Submit and return the PO detail, not the replay envelope; for suites that test other rules than BR13. */
export const submitPurchaseOrderData: Decision<typeof approvalService.submitPurchaseOrder> = async (slug, body, actor, actorEmail) =>
    (await submitWithFixtureDocument(slug, withDecisionKey(body), actor, actorEmail)).data;

/**
 * PU3 BR6 (L673): with the approval setting off, the submit publishes and needs the signed document; with it on, a document
 * is refused. This helper reads the setting and attaches the fixture document only when it is off, so an old test keeps its
 * meaning. A test of the document rule itself calls the service with its own arguments.
 */
export const submitWithFixtureDocument = async (...args: [slug: string, body: Parameters<typeof approvalService.submitPurchaseOrder>[1], actor: RequestUser, actorEmail: string]) => {
    stubSignedDocumentStorage();
    const policy = await readEffectiveApprovalPolicy(prisma);
    return approvalService.submitPurchaseOrder(...args, policy.po_approval_enabled ? undefined : fixtureSignedDocument());
};

/**
 * The request init of `POST /:slug/submit`. With the setting off (PU3 BR6) it is multipart with the text fields and the fixture
 * document; with the setting on it is the JSON body of today. `token` null sends no Authorization header. `as` forces the form
 * (a test that replays an earlier JSON request after the setting changed sends the same body again).
 */
export const submitRequestInit = async (token: string | null, body: Record<string, unknown>, as?: "json" | "form"): Promise<RequestInit> => {
    const authorization: Record<string, string> = token === null ? {} : { Authorization: `Bearer ${token}` };
    if (as === "json" || (as === undefined && (await readEffectiveApprovalPolicy(prisma)).po_approval_enabled)) {
        return { method: "POST", headers: { "content-type": "application/json", ...authorization }, body: JSON.stringify(body) };
    }
    return { method: "POST", headers: authorization, body: approveForm(body) };
};

const FIXTURE_PDF = Buffer.concat([Buffer.from("%PDF-1.7\n"), Buffer.alloc(55, 0x61)]);

/**
 * PU3 BR2 (L673): the approve needs a signed document. This is the checked file that a test attaches when it needs an
 * Ordered PO and tests another rule. A test of the document itself builds its own file.
 */
export const fixtureSignedDocument = (): ParsedSignedDocument => ({
    buffer: FIXTURE_PDF, mime: "application/pdf", extension: "pdf", size_bytes: FIXTURE_PDF.length,
    sha256: createHash("sha256").update(FIXTURE_PDF).digest("hex"), original_name: "po-signed.pdf",
});

/**
 * The approve puts the document in S3, and CI has no S3 credentials (L666). The helpers below stub `putObject` and
 * `deleteObject` on first use unless the test file already did. `--isolate` keeps the spy inside this file (L617).
 */
const ownedStorageSpies: Array<{ mockRestore: () => void }> = [];
function stubSignedDocumentStorage(): void {
    if (!("mock" in s3Lib.putObject)) ownedStorageSpies.push(spyOn(s3Lib, "putObject").mockImplementation(async () => {}));
    if (!("mock" in s3Lib.deleteObject)) ownedStorageSpies.push(spyOn(s3Lib, "deleteObject").mockImplementation(async () => {}));
}
// `test:serial` runs every file in one process, so the spies that this fixture made are restored when the importing file ends (L617).
afterAll(() => {
    for (const spy of ownedStorageSpies.splice(0)) spy.mockRestore();
});

/** The approve service with the fixture document: the helpers below call it, so no old test changes its call. */
export const approveWithFixtureDocument = (slug: string, body: WithOptionalKey<RequestPurchaseOrderApproveDTO>, actor: RequestUser, actorEmail: string) => {
    stubSignedDocumentStorage();
    return approvalService.approvePurchaseOrder(slug, withDecisionKey(body), fixtureSignedDocument(), actor, actorEmail);
};

/**
 * The request init of `POST /:slug/approve` (PU3 BR2): multipart, the fixture document, and the two text parts.
 * A test that needs another body sends its own form. The old body fields that the approve ignores are dropped here.
 */
export const approveRequestInit = (token: string, body: { expected_version: number; idempotency_key?: string }): RequestInit =>
    ({ method: "POST", headers: { Authorization: `Bearer ${token}` }, body: approveForm({ ...body, idempotency_key: body.idempotency_key ?? randomUUID() }) });

/** The multipart body of an approve: each text field that is set, then the fixture document. */
export function approveForm(fields: Record<string, unknown>): FormData {
    stubSignedDocumentStorage();
    const form = new FormData();
    for (const [name, value] of Object.entries(fields)) if (value !== undefined && value !== null) form.append(name, String(value));
    const document = fixtureSignedDocument();
    form.append("document", new File([new Uint8Array(document.buffer)],document.original_name, { type: document.mime }));
    return form;
}

/** Approve and return the PO detail, not the replay envelope. */
export const approvePurchaseOrderData = async (slug: string, body: WithOptionalKey<RequestPurchaseOrderApproveDTO>, actor: RequestUser, actorEmail: string): Promise<ResponsePurchaseOrderDTO> =>
    (await approveWithFixtureDocument(slug, body, actor, actorEmail)).data;

/** Request a correction and return the PO detail, not the replay envelope (S11: a fresh key per call). */
export const requestCorrectionData: Decision<typeof approvalService.requestPurchaseOrderCorrection> = async (slug, body, actor, actorEmail) =>
    (await approvalService.requestPurchaseOrderCorrection(slug, withDecisionKey(body), actor, actorEmail)).data;

/** Submit after completeDraftForGate; for suites that test other rules than the gate. */
export const submitCompleteDraft: Decision<typeof approvalService.submitPurchaseOrder> = async (slug, body, actor, actorEmail) => {
    await completeDraftForGate(slug);
    return submitPurchaseOrderData(slug, body, actor, actorEmail);
};

/** Approve, then clearChargeChoices. */
export const approveAndClearChoices = async (slug: string, body: WithOptionalKey<RequestPurchaseOrderApproveDTO>, actor: RequestUser, actorEmail: string): Promise<ResponsePurchaseOrderDTO> => {
    await approveWithFixtureDocument(slug, body, actor, actorEmail);
    await clearChargeChoices(slug);
    return resolveDetail(slug, actor, false);
};
