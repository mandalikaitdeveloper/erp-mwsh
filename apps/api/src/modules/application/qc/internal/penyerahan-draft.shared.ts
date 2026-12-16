import type { QCDestinationKind } from "@prisma/client";
import type { QCClient } from "./qc.shared.js";

// S4-2b T16, BR40: the system keeps one `Penyerahan` DRAFT per QC incoming and destination type in step with its item lots. A lot with
// remaining GOOD above 0 has a line in the open DRAFT of its incoming and type; a lot with 0 has none; a DRAFT without a line goes. A sync
// that touches a line raises the DRAFT version, so a submit from a stale screen answers 409 STALE_VERSION (D12).
// Callers (N7): decision, decision correction, goods issue and its reversal, `Penyerahan` submit and its reversal. The caller holds the
// incoming row lock and the lot locks (lock order of flow.md → Locks (S4-2)), so no other writer changes the DRAFT of this incoming.

type DraftKey = { incoming_id: string; destination_kind: QCDestinationKind };
const keyOf = (key: DraftKey) => `${key.incoming_id}:${key.destination_kind}`;

/**
 * Brings the DRAFT lines of the given item lots in step with their `good_qty`, read after the caller's lot update. Old lots (no item key)
 * never have a line. A statement count that depends on the number of groups (incoming and type), never on the number of lots (D09).
 */
export async function syncPenyerahanDrafts(tx: QCClient, lotIds: readonly string[]): Promise<void> {
    const unique = [...new Set(lotIds)];
    if (unique.length === 0) return;
    const lots = await tx.qCLot.findMany({
        where: { id: { in: unique }, item_id: { not: null } },
        select: {
            id: true, incoming_id: true, qc_warehouse_id: true, good_qty: true,
            incoming_item: { select: { destination_kind: true } },
            incoming: { select: { destination_kind: true } },
        },
        orderBy: { id: "asc" },
    });
    if (lots.length === 0) return;
    const groups = new Map<string, { key: DraftKey; qc_warehouse_id: string; lots: Array<{ id: string; wanted: boolean }> }>();
    for (const lot of lots) {
        const key: DraftKey = { incoming_id: lot.incoming_id, destination_kind: lot.incoming_item?.destination_kind ?? lot.incoming.destination_kind ?? "RM" };
        const group = groups.get(keyOf(key)) ?? { key, qc_warehouse_id: lot.qc_warehouse_id, lots: [] };
        group.lots.push({ id: lot.id, wanted: lot.good_qty.gt(0) });
        groups.set(keyOf(key), group);
    }
    const drafts = await tx.qCPenyerahan.findMany({
        where: { status: "DRAFT", OR: [...groups.values()].map(({ key }) => key) },
        select: { id: true, incoming_id: true, destination_kind: true, lines: { select: { id: true, lot_id: true } } },
    });
    const draftOf = new Map(drafts.map((draft) => [keyOf(draft), draft]));

    const newHeaders: Array<{ slug: string; incoming_id: string; qc_warehouse_id: string; destination_kind: QCDestinationKind; lotIds: string[] }> = [];
    const addLines: Array<{ penyerahan_id: string; qc_warehouse_id: string; lot_id: string }> = [];
    const removeLineIds: string[] = [];
    const bumpIds: string[] = [];
    const emptyIds: string[] = [];
    for (const [key, group] of groups) {
        const draft = draftOf.get(key);
        const wanted = group.lots.filter((lot) => lot.wanted).map((lot) => lot.id);
        if (!draft) {
            if (wanted.length > 0) newHeaders.push({ slug: `qcp-${crypto.randomUUID()}`, ...group.key, qc_warehouse_id: group.qc_warehouse_id, lotIds: wanted });
            continue;
        }
        const lineOfLot = new Map(draft.lines.map((line) => [line.lot_id, line.id]));
        let remaining = draft.lines.length;
        let touched = false;
        for (const lot of group.lots) {
            const lineId = lineOfLot.get(lot.id);
            if (lot.wanted && lineId === undefined) {
                addLines.push({ penyerahan_id: draft.id, qc_warehouse_id: group.qc_warehouse_id, lot_id: lot.id });
                remaining += 1;
                touched = true;
            } else if (!lot.wanted && lineId !== undefined) {
                removeLineIds.push(lineId);
                remaining -= 1;
                touched = true;
            } else if (lot.wanted) {
                // The line stays and its lot quantity changed: the screen read an old remaining GOOD.
                touched = true;
            }
        }
        if (remaining === 0) emptyIds.push(draft.id);
        else if (touched) bumpIds.push(draft.id);
    }

    if (removeLineIds.length > 0) await tx.qCPenyerahanLine.deleteMany({ where: { id: { in: removeLineIds } } });
    if (emptyIds.length > 0) await tx.qCPenyerahan.deleteMany({ where: { id: { in: emptyIds }, status: "DRAFT" } });
    if (bumpIds.length > 0) await tx.qCPenyerahan.updateMany({ where: { id: { in: bumpIds }, status: "DRAFT" }, data: { version: { increment: 1 } } });
    if (newHeaders.length > 0) {
        const created = await tx.qCPenyerahan.createManyAndReturn({
            data: newHeaders.map(({ lotIds: _lotIds, ...header }) => ({ ...header, status: "DRAFT" as const })),
            select: { id: true, incoming_id: true, destination_kind: true, qc_warehouse_id: true },
        });
        const bySlugKey = new Map(created.map((draft) => [keyOf(draft), draft]));
        for (const header of newHeaders) {
            const draft = bySlugKey.get(keyOf(header))!;
            for (const lotId of header.lotIds) addLines.push({ penyerahan_id: draft.id, qc_warehouse_id: draft.qc_warehouse_id, lot_id: lotId });
        }
    }
    if (addLines.length > 0) {
        await tx.qCPenyerahanLine.createMany({ data: addLines.map((line) => ({ ...line, slug: `qcpl-${crypto.randomUUID()}` })) });
    }
}
