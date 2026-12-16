import { QC_DECISION_PAYLOAD_FIELD, QC_DECISION_PHOTOS_FIELD } from "@erp/shared/qc/incoming/incoming-decision.schema";
import app from "../../../app.js";
import type { DecideIncomingInput } from "../../../modules/application/qc/incoming/incoming.decision.service.js";
import { fakeS3Storage } from "./incoming.fixture.js";

// The request of a quality decision. Every test that only needs a decided lot builds it here, so a change of the
// decision body stays in this file and in the decision tests.

export type DecisionItem = DecideIncomingInput["decision_items"][number];
export type DefectItem = NonNullable<DecisionItem["defects"]>[number];
/** `reason` is the reason of the one baris cacat that covers the REJECT. */
export type DecisionRow = { good: number; reject: number; reason?: string | undefined } & Partial<Omit<DecisionItem, "lot_slug" | "expected_lot_version" | "good_qty" | "reject_qty">>;
type DecidedLot = { slug: string; version: number; decisions?: ReadonlyArray<{ reversed: boolean }> };

/** The smallest content that the server accepts as a JPEG. `tag` gives another content, so another SHA-256. */
export const photoFile = (tag = "foto", name = `${tag}.jpg`): File =>
    new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0]), tag], name, { type: "image/jpeg" });

/** One baris cacat with the new photos at the given positions of the part `photos`. */
export const defectItem = (defect_qty: number, reason = "Kemasan rusak", positions: number[] = [1], source: DefectItem["source"] = "SAMPLE"): DefectItem => ({
    source, defect_qty, reason, photos: positions.map((file_position) => ({ file_position })),
});

/**
 * A decided item. A first decision without `defects` gets one cacat sampel for its REJECT, or the tick "Tidak ada cacat". A lot
 * with an active decision gets a cacat sortir for its REJECT (lot-inspection BR44, BR47).
 */
export const decisionItem = (lot: DecidedLot, { good, reject, reason, ...rest }: DecisionRow): DecisionItem => {
    const isLater = (lot.decisions ?? []).some((decision) => !decision.reversed);
    const cover: Pick<DecisionItem, "defects" | "no_defects"> = reject > 0
        ? { defects: [defectItem(reject, reason, [1], isLater ? "SORTING" : "SAMPLE")] }
        : isLater ? {} : { no_defects: true };
    return {
        lot_slug: lot.slug, expected_lot_version: lot.version, result: "DECIDED", good_qty: good, reject_qty: reject,
        ...(rest.defects === undefined && rest.no_defects === undefined && cover), ...rest,
    };
};

/** A decision body for the version of the given Incoming, with a new idempotency key and one photo per named position. */
export const decisionBody = (incoming: { version: number }, decision_items: DecisionItem[]): DecideIncomingInput => {
    // A test file that restored its own spies still stores its photos without S3 (same as receiveForm).
    fakeS3Storage();
    const positions = decision_items.flatMap((item) => (item.defects ?? []).flatMap((defect) => defect.photos.flatMap((photo) => ("file_position" in photo ? [photo.file_position] : []))));
    return {
        expected_version: incoming.version, idempotency_key: crypto.randomUUID(), decision_items,
        photos: Array.from({ length: Math.max(0, ...positions) }, (_value, index) => photoFile(`foto-${index + 1}`)),
    };
};

/** The multipart form of the route: the part `payload`, then the photos in their order. */
export const decisionForm = ({ photos = [], ...payload }: Record<string, unknown> & { photos?: File[] | undefined }): FormData => {
    const form = new FormData();
    form.append(QC_DECISION_PAYLOAD_FIELD, JSON.stringify(payload));
    for (const photo of photos) form.append(QC_DECISION_PHOTOS_FIELD, photo);
    return form;
};

export const sendDecision = (token: string, path: string, body: Parameters<typeof decisionForm>[0]) =>
    app.request(path, { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: decisionForm(body) });
