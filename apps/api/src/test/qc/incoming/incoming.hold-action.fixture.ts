import prisma from "../../../config/prisma.js";
import type { RequestUser } from "../../../types/index.js";
import * as attachmentService from "../../../modules/application/qc/attachment/attachment.service.js";
import { changeHoldAction, type HoldActionInput, type HoldActionTarget } from "../../../modules/application/qc/incoming/incoming.hold-action.service.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import { attachReceiveDocuments, type HoldKind } from "../qc.fixture.js";
import { boxEntry, countBody } from "./incoming.count-body.fixture.js";
import { decide, requestOf, THREE } from "./incoming.decision-lot.fixture.js";
import { createInput, jakartaDate, pdfFile, seedQcContext, SYSTEM_ACTOR } from "./incoming.fixture.js";

// One received lot of 1.000 pcs with a HOLD that the services wrote, for the write of the Berita Acara texts (docs/modules/qc/
// form-templates; plan 2026-12-22 T14). A quality HOLD needs no count (final-decision BR28), so each lot has one check kind.

export const HOLD_KINDS = ["decision", "count"] as const satisfies readonly HoldKind[];
const OWNER_TYPES = { decision: "DECISION", count: "COUNT" } as const;
const CORRECTION_KINDS = { decision: "DECISION", count: "COUNT" } as const;

export type HeldLot = Awaited<ReturnType<typeof seedHeldLot>>;
type Lot = { slug: string; lot_slugs: string[] };

const seedReceivedLot = async () => {
    const ctx = await seedQcContext({ ordered: [1_000] });
    const po_item_slug = ctx.po.po_item_slugs[0]!;
    const { incoming } = await incomingService.create(createInput(ctx, { items: [{ po_item_slug, delivery_note_qty: 1_000 }] }), SYSTEM_ACTOR);
    await attachReceiveDocuments(incoming.slug);
    await incomingService.receive(incoming.slug, {
        expected_version: 1, expected_po_version: 1, idempotency_key: crypto.randomUUID(), received_on: jakartaDate(),
        items: [{ po_item_slug, received_qty: 1_000, supplier_batch: "B-1" }],
    }, SYSTEM_ACTOR);
    // A lot in pcs of the new flow, as in incoming.count-outcome.test.ts.
    await prisma.qCIncomingItem.updateMany({ where: { incoming: { slug: incoming.slug } }, data: { uom_snapshot: "PCS" } });
    const { id } = await prisma.qCIncoming.update({ where: { slug: incoming.slug }, data: { coverage_rule: "DIRECT" }, select: { id: true } });
    const lot = await prisma.qCLot.findFirstOrThrow({ where: { incoming_id: id }, select: { id: true, slug: true } });
    return { incomingId: id, slug: incoming.slug, poId: ctx.po.po_id, rmId: ctx.po.rm_ids[0]!, lotId: lot.id, lot_slugs: [lot.slug] };
};

export const readLot = async (lot: Lot) => {
    const view = await incomingService.detail(lot.slug, SYSTEM_ACTOR);
    return { view, row: view.items![0]!.lots[0]! };
};
const checksOf = async (lot: Lot, kind: HoldKind) => {
    const { row } = await readLot(lot);
    return kind === "decision" ? row.decisions : row.counts;
};

type Outcome = "HOLD" | "RECHECK" | "RELEASED";
/** Prepares a count of 40 box @ 25 with one box of 23: 998 against 1.000, so the count can be held. `write` can run again as a replay. */
export const countOf = async (lot: Lot, outcome: Outcome) => {
    const { view, row } = await readLot(lot);
    const entry = boxEntry(row, {
        box_lines: [{ box_content_qty: 25, box_count: 40, has_remainder_box: false }], opened_box_count: 8,
        findings: [{ line_position: 1, box_count: 1, content_qty: 23 }],
    });
    const body = countBody(view, [{ ...entry, outcome, ...(outcome === "RELEASED" && { release_reason: "Diterima apa adanya" }) }]);
    return { key: body.idempotency_key, write: () => incomingService.recordCounts(lot.slug, body, SYSTEM_ACTOR) };
};
const count = async (lot: Lot, outcome: Outcome): Promise<void> => {
    await (await countOf(lot, outcome)).write();
};

/** A lot with one open HOLD of the kind, without texts and without a signed file. `recheck` saves a "Cek ulang" before the HOLD. */
export const seedHeldLot = async (kind: HoldKind, { recheck = false } = {}) => {
    const lot = await seedReceivedLot();
    if (recheck && kind === "count") await count(lot, "RECHECK");
    if (recheck && kind === "decision") await decide(lot, await requestOf(lot, { result: "RECHECK", total_reject_qty: 3, defects: THREE, deviation_reason: "Sampel salah ambil" }));
    if (kind === "count") await count(lot, "HOLD");
    else await decide(lot, await requestOf(lot, { result: "HOLD", total_reject_qty: 3, defects: THREE, deviation_reason: "Perlu sortir" }));
    const hold = (await checksOf(lot, kind)).at(-1);
    return { ...lot, kind, hold: { slug: hold!.slug, ba_number: hold!.ba_number! } };
};

/** A Release of the same check ends the HOLD. */
export const endHold = async (lot: HeldLot): Promise<void> => {
    if (lot.kind === "count") await count(lot, "RELEASED");
    else await decide(lot, await requestOf(lot, { result: "RELEASED", total_reject_qty: 0, deviation_reason: "Sudah disortir" }));
};

/**
 * Prepares the correction of the newest active check of the kind of the HOLD, or of the receipt of the lot. The versions are read
 * now, so a race test can start `write` later.
 */
export const correctionOf = async (lot: HeldLot, target: "check" | "receipt" = "check") => {
    const { view } = await readLot(lot);
    const newest = (await checksOf(lot, lot.kind)).filter((check) => !check.reversed).at(-1);
    const source = target === "receipt"
        ? { correction_kind: "RECEIVE" as const, source_event_slug: lot.lot_slugs[0]! }
        : { correction_kind: CORRECTION_KINDS[lot.kind], source_event_slug: newest!.slug };
    const request = { ...source, expected_version: view.version, expected_po_version: view.po.version, idempotency_key: crypto.randomUUID(), reason: "Salah input" };
    return { key: request.idempotency_key, write: () => incomingService.correct(lot.slug, request, SYSTEM_ACTOR) };
};
export const correct = async (lot: HeldLot, target?: "check" | "receipt"): Promise<void> => {
    await (await correctionOf(lot, target)).write();
};

export const lotVersion = async (lot: HeldLot): Promise<number> =>
    (await prisma.qCLot.findUniqueOrThrow({ where: { id: lot.lotId }, select: { version: true } })).version;

export const NO_TEXTS = { root_cause: null, corrective_action: null, preventive_action: null, conclusion: null };
export const FOUR_TEXTS = { root_cause: "Segel box rusak", corrective_action: "Sortir ulang", preventive_action: "Ganti lakban", conclusion: "Baris satu\nBaris dua" };

/** A change with a new key on the current lot version. An absent text is null. */
export const textsOf = async (lot: HeldLot, over: Partial<HoldActionInput> = {}): Promise<HoldActionInput> =>
    ({ ...NO_TEXTS, idempotency_key: crypto.randomUUID(), expected_lot_version: await lotVersion(lot), ...over });
export const send = (lot: HeldLot, input: HoldActionInput, actor: RequestUser = SYSTEM_ACTOR, target: Partial<HoldActionTarget> = {}) =>
    changeHoldAction({ slug: lot.slug, type: OWNER_TYPES[lot.kind], hold_slug: lot.hold.slug, ...target }, input, actor);
export const change = async (lot: HeldLot, over: Partial<HoldActionInput> = {}) => send(lot, await textsOf(lot, over));

/** Prepares a signed BA upload with the lot version of now, as the open dialog "Unggah BA" keeps it. */
export const uploadOf = async (lot: HeldLot): Promise<() => ReturnType<typeof attachmentService.upload>> => {
    const input = { document_type: "BERITA_ACARA" as const, title: "BA", expected_version: await lotVersion(lot), idempotency_key: crypto.randomUUID(), keeps_opening_version: true };
    return () => attachmentService.upload(OWNER_TYPES[lot.kind], lot.hold.slug, input, pdfFile("ba.pdf"), SYSTEM_ACTOR);
};
export const upload = async (lot: HeldLot): Promise<string> => (await (await uploadOf(lot))()).attachment.slug;
export const removeFile = async (lot: HeldLot, file: string) => attachmentService.remove(OWNER_TYPES[lot.kind], lot.hold.slug, file, {
    expected_version: await lotVersion(lot), idempotency_key: crypto.randomUUID(), reason: "Salah file",
}, SYSTEM_ACTOR);

/** The id of the HOLD row, for a revision that a test writes itself. */
export const holdRow = (lot: HeldLot): Promise<{ id: string }> => {
    const query = { where: { slug: lot.hold.slug }, select: { id: true } };
    return lot.kind === "decision" ? prisma.qCDecision.findUniqueOrThrow(query) : prisma.qCCount.findUniqueOrThrow(query);
};
const ownerOf = (lot: HeldLot) => (lot.kind === "decision" ? { decision: { slug: lot.hold.slug } } : { count: { slug: lot.hold.slug } });
export const revisionsOf = (lot: HeldLot) => prisma.qCHoldAction.findMany({ where: ownerOf(lot), orderBy: { revision: "asc" } });
export const activeFiles = (lot: HeldLot) => prisma.qCAttachment.count({ where: { ...ownerOf(lot), deleted_at: null } });

/** The quantities, the statuses, and the stock that a change of the texts never touches (AC2, AC8). */
export const stockOf = async (lot: HeldLot) => ({
    lot: await prisma.qCLot.findUniqueOrThrow({
        where: { id: lot.lotId },
        select: { received_qty: true, accepted_qty: true, hold_qty: true, good_qty: true, reject_qty: true, counted_at: true, stock_place: true },
    }),
    incoming: await prisma.qCIncoming.findUniqueOrThrow({ where: { id: lot.incomingId }, select: { status: true, version: true } }),
    po: await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: lot.poId }, select: { status: true, version: true } }),
    movements: await prisma.stockMovement.count({ where: { entity_type: "RM", entity_id: lot.rmId } }),
    balances: await prisma.rMStock.findMany({ where: { rm_id: lot.rmId }, orderBy: { id: "asc" }, select: { location_id: true, stock_condition: true, qty: true } }),
    decisions: await prisma.qCDecision.findMany({ where: { lot_id: lot.lotId }, orderBy: { slug: "asc" } }),
    counts: await prisma.qCCount.findMany({ where: { lot_id: lot.lotId }, orderBy: { slug: "asc" } }),
});

/** Every row that a change of the texts could write, so "changes no row" compares two reads. */
export const rowsOf = async (lot: HeldLot) => ({
    ...await stockOf(lot),
    version: await lotVersion(lot),
    revisions: await revisionsOf(lot),
    events: await prisma.qCAuditEvent.count({ where: { incoming_id: lot.incomingId } }),
    files: await activeFiles(lot),
});
