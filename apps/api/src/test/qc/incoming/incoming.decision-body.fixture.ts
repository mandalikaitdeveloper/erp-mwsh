import { QC_DECISION_PAYLOAD_FIELD, QC_DECISION_PHOTOS_FIELD } from "@erp/shared/qc/incoming/incoming-decision.schema";
import app from "../../../app.js";
import type { DecideIncomingInput } from "../../../modules/application/qc/incoming/incoming.decision.service.js";
import { fakeS3Storage } from "./incoming.fixture.js";

// The request of a quality check (Cek Kualitas). A test that only needs a decided lot uses `recordSplit` of
// incoming.split-decision.fixture.ts, so a change of the check body stays in this file and in the check tests.

export type DecisionItem = DecideIncomingInput["decision_items"][number];
export type DefectItem = NonNullable<DecisionItem["defects"]>[number];
export type SpecialTestItem = NonNullable<DecisionItem["special_tests"]>[number];
/** Without `total_reject_qty`, Total Reject is the sum of the lines. Without `result`, the lot is released. */
export type CheckRow = Omit<Partial<DecisionItem>, "lot_slug" | "expected_lot_version">;

/** The smallest content that the server accepts as a JPEG. `tag` gives another content, so another SHA-256. */
export const photoFile = (tag = "foto", name = `${tag}.jpg`): File =>
    new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0]), tag], name, { type: "image/jpeg" });

/** One baris reject with the new photos at the given positions of the part `photos`. */
export const defectItem = (defect_qty: number, reason = "Kemasan rusak", positions: number[] = [1]): DefectItem => ({
    defect_qty, reason, photos: positions.map((file_position) => ({ file_position })),
});

/**
 * One special test (special-test api.md → Special test item) on the given special plan key: "Uji Bocor", not destructive, and
 * without `total_issue_qty` its Total Issue is the sum of its lines.
 */
export const specialTestItem = (sampling_plan_key: string, row: Partial<SpecialTestItem> = {}): SpecialTestItem => ({
    name: "Uji Bocor", destructive: false, sampling_plan_key,
    total_issue_qty: (row.defects ?? []).reduce((total, defect) => total + defect.defect_qty, 0), ...row,
});

/** "Uji merusak sampel" with 0 issues: it destroys its units and stays below its Re, so it allows every end of the check. */
export const destroyingTestItem = (sampling_plan_key: string, row: Partial<SpecialTestItem> = {}): SpecialTestItem =>
    specialTestItem(sampling_plan_key, { destructive: true, ...row });

/** A Cek ulang needs a reason and stays below every Re (full-inspection BR15). Without `defects` it has one visual issue. */
export const recheckRow = (row: CheckRow = {}): CheckRow => ({ result: "RECHECK", deviation_reason: "Sampel salah ambil", defects: [defectItem(1, "Penyok", [1])], ...row });
/** The reason of a new sample that replaces an open HOLD (full-inspection BR16). */
export const NEW_SAMPLE = { recheck_reason: "Diganti supplier" } satisfies CheckRow;
/** A Release against the recommendation (final-decision BR12). */
export const RELEASE_WITH_REASON = { deviation_reason: "Disetujui kepala QC" } satisfies CheckRow;

export const checkItem = (lot: { slug: string; version: number }, row: CheckRow = {}): DecisionItem => ({
    lot_slug: lot.slug, expected_lot_version: lot.version, result: "RELEASED",
    total_reject_qty: (row.defects ?? []).reduce((total, defect) => total + defect.defect_qty, 0), ...row,
});

/** Every baris of one item: the visual lines, then the lines of special tests 1 to 3 (special-test N2). */
const linesOf = (item: DecisionItem): DefectItem[] => [...(item.defects ?? []), ...(item.special_tests ?? []).flatMap((test) => test.defects ?? [])];

/**
 * A check body for the version of the given Incoming, with a new idempotency key and one photo per named position. The
 * positions of the special-test lines count too.
 */
export const decisionBody = (incoming: { version: number }, decision_items: DecisionItem[]): DecideIncomingInput => {
    // A test file that restored its own spies still stores its photos without S3 (same as receiveForm).
    fakeS3Storage();
    const positions = decision_items.flatMap((item) => linesOf(item).flatMap((defect) => defect.photos.flatMap((photo) => ("file_position" in photo ? [photo.file_position] : []))));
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
