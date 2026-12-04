import type { MovementEntityType, StockDomain } from "@prisma/client";
import { randomUUID } from "node:crypto";
import prisma from "../../../../../config/prisma.js";
import { AppError, ForbiddenError } from "../../../../../lib/errors.js";
import { isPrismaUniqueError } from "../../../../../lib/prisma-errors.js";
import { lockItemStockItems, lockItemStockWarehouse, postItemStockOpname, type ItemStockOpnameEntry } from "../../../../../lib/item-stock-ledger.js";
import { lockStockWarehouse, openStockPeriods, postStockEntries, stockRequestHash, type StockPostingEntry } from "../../../../../lib/stock-ledger.js";
import type { WarehouseScope } from "../../warehouse.shared.js";
import {
    OPNAME_APPROVE_KEY, OPNAME_WRITE_KEY, assertPj, hasKey, idempotencyConflict, isActiveStatus, legacyLines, legacyPeriod, loadDetail, lockOpname,
    statusConflict,
    type OpnameActor, type OpnameClient,
} from "../stock-opname.shared.js";
import type {
    RequestApproveStockOpnameDTO, RequestCancelStockOpnameDTO, RequestPostStockOpnameDTO, RequestReturnStockOpnameDTO,
    ResponsePostStockOpnameDTO, ResponseStockOpnameDTO,
} from "./decision.schema.js";

type PostKind = "post" | "approve";
type LockedOpname = Awaited<ReturnType<typeof lockOpname>>;

// S14: the keys of an approve, a return, and a cancel are read from the database inside the transaction.
// The token may be older than the Role: an Account that lost the key, or is no longer ACTIVE, is refused.
async function currentAuthority(tx: OpnameClient, actor: OpnameActor): Promise<OpnameActor> {
    const account = await tx.account.findUnique({
        where: { id: actor.id },
        select: { status: true, role: { select: { permissions: true, position: { select: { is_system: true } } } } },
    });
    if (!account || account.status !== "ACTIVE") throw new ForbiddenError("Akun tidak aktif");
    return { ...actor, is_system: account.role.position.is_system, perms: account.role.permissions };
}

// BR18: the approver is any approve-key holder except the PJ account, a system position included (AB5).
// "Kembalikan" always uses this rule (BR60: the return stays not-PJ for both domains).
function assertApprover(authority: OpnameActor, opname: { pj_account_id: string }): void {
    if (!hasKey(authority, OPNAME_APPROVE_KEY)) throw new ForbiddenError(`Permission required: ${OPNAME_APPROVE_KEY}`);
    if (authority.id === opname.pj_account_id) throw new ForbiddenError("PJ tidak dapat menyetujui atau mengembalikan stock opname sendiri");
}

// BR60: an ITEM opname may be approved by its own PJ when the PJ holds the approve key (an S14 exception that the user approved,
// AB26 accepted risk). The key is read from `authority`, which the caller loaded inside the transaction. LEGACY keeps BR18.
function assertCanApprove(authority: OpnameActor, opname: { pj_account_id: string; stock_domain: StockDomain }): void {
    if (opname.stock_domain === "ITEM") {
        if (!hasKey(authority, OPNAME_APPROVE_KEY)) throw new ForbiddenError(`Permission required: ${OPNAME_APPROVE_KEY}`);
        return;
    }
    assertApprover(authority, opname);
}

const requestHashOf = (slug: string, kind: PostKind, actor: OpnameActor): string =>
    stockRequestHash({ slug, action: kind, actor_id: actor.id });

// BR20, BR58, BR61 (item-stock flow.md → S7c2 Opname post). The counted quantity minus the line's system quantity, as GOOD entries of
// one call. A zero difference writes nothing, and the post never changes a reservation. The opname id is the posting group (the ledger).
async function postItemDifferences(tx: OpnameClient, opname: LockedOpname, actor: OpnameActor): Promise<void> {
    // Lock order: the opname row (taken), the Warehouse FOR SHARE (level 2), then the items FOR UPDATE.
    await lockItemStockWarehouse(tx, opname.warehouse_id);
    const lines = await tx.stockOpnameItem.findMany({
        where: { stock_opname_id: opname.id },
        select: { item_id: true, item_type: true, system_qty: true, counted_qty: true },
    });
    const entries: ItemStockOpnameEntry[] = [];
    const itemIds: string[] = [];
    for (const line of lines) {
        if (line.item_id === null || line.item_type === null) throw new Error("An ITEM stock opname line has no item identity");
        itemIds.push(line.item_id);
        if (line.counted_qty === null) throw statusConflict("Ada item yang belum dihitung");
        const delta = line.counted_qty.minus(line.system_qty);
        if (delta.isZero()) continue;
        entries.push({ item_id: line.item_id, item_type: line.item_type, warehouse_id: opname.warehouse_id, stock_condition: "GOOD", delta });
    }
    await lockItemStockItems(tx, itemIds);
    // The ledger refuses an empty list; a difference of 0 on every line posts nothing (BR20).
    if (entries.length > 0) {
        await postItemStockOpname(tx, opname.id, entries, { actor: actor.email, reason: `Stock Opname ${opname.document_number}` });
    }
}

// BR20, BR21 (flow.md → Posting). Runs inside the transaction of post and approve, after the opname row lock.
async function postDifferences(tx: OpnameClient, opname: LockedOpname, actor: OpnameActor, postingGroupId: string): Promise<void> {
    if (opname.stock_domain === "ITEM") return postItemDifferences(tx, opname, actor);
    if (!opname.count_month) throw statusConflict("Stock opname belum dimulai");
    // Lock order level 2: the Warehouse share lock, like every other stock writer.
    await lockStockWarehouse(tx, opname.warehouse_id);
    const items = legacyLines(await tx.stockOpnameItem.findMany({
        where: { stock_opname_id: opname.id },
        select: { entity_type: true, entity_id: true, system_qty: true, counted_qty: true },
    }));
    const entries: StockPostingEntry[] = [];
    for (const item of items) {
        if (item.counted_qty === null) throw statusConflict("Ada item yang belum dihitung");
        const delta = item.counted_qty.minus(item.system_qty);
        if (delta.isZero()) continue;
        entries.push({
            entity_type: item.entity_type, entity_id: item.entity_id, location_id: opname.warehouse_id,
            stock_condition: "GOOD", period_month: opname.count_month, delta,
        });
    }
    // A difference of 0 writes no movement; the ledger refuses an empty list, so skip it (BR20).
    if (entries.length > 0) {
        await postStockEntries(tx, entries, {
            posting_group_id: postingGroupId, actor: actor.email, reason: `Stock Opname ${opname.document_number}`, stock_opname_id: opname.id,
        });
    }
    // BR21: the count month and the period month of every item get a row at the ledger balance.
    if (items.length > 0) {
        const months = [...new Map([opname.count_month, legacyPeriod(opname.stock_period)].map((month) => [month.getTime(), month])).values()];
        const locations = items.map((item): { entity_type: MovementEntityType; entity_id: string; location_id: string } =>
            ({ entity_type: item.entity_type, entity_id: item.entity_id, location_id: opname.warehouse_id }));
        await openStockPeriods(tx, locations, months, actor.email);
    }
}

// Post (PJ, status COUNTED) and approve (approver, status WAITING_APPROVAL) share one posting and one S11 key pair.
async function postOpname(
    slug: string,
    key: string,
    kind: PostKind,
    actor: OpnameActor,
    scope: WarehouseScope,
): Promise<ResponsePostStockOpnameDTO> {
    const requestHash = requestHashOf(slug, kind, actor);
    try {
        const outcome = await prisma.$transaction(async (tx) => {
            const opname = await lockOpname(tx, slug, scope);
            // S14: the approver is checked before the replay answer, so a revoked key gets no result back.
            // BR60: for an ITEM opname the PJ may approve with the key; the key is the one the Role holds now (S14).
            if (kind === "approve") assertCanApprove(await currentAuthority(tx, actor), opname);
            // A replay is read after the lock: an identical request that held it has committed its key (S11).
            if (opname.post_idempotency_key === key) {
                if (opname.post_request_hash !== requestHash) throw idempotencyConflict();
                return { id: opname.id, replayed: true };
            }
            if (kind === "post") assertPj(actor, opname);
            const expected = kind === "post" ? "COUNTED" : "WAITING_APPROVAL";
            if (opname.status !== expected) {
                throw statusConflict(kind === "post"
                    ? "Posting hanya untuk stock opname yang selesai dihitung tanpa selisih di luar toleransi"
                    : "Persetujuan hanya untuk stock opname yang menunggu persetujuan");
            }
            const taken = await tx.stockOpname.findFirst({ where: { post_idempotency_key: key, id: { not: opname.id } }, select: { id: true } });
            if (taken) throw idempotencyConflict();

            // An ITEM post uses the opname id as the posting group, so the movements and the header name the same group (the ledger).
            const postingGroupId = opname.stock_domain === "ITEM" ? opname.id : randomUUID();
            await postDifferences(tx, opname, actor, postingGroupId);
            if (kind === "approve") {
                await tx.stockOpnameDecision.create({ data: { stock_opname_id: opname.id, type: "APPROVE", round: opname.count_round, decided_by_id: actor.id } });
            }
            await tx.stockOpname.update({
                where: { id: opname.id },
                data: {
                    status: "POSTED", posted_by_id: actor.id, posted_at: new Date(), posting_group_id: postingGroupId,
                    post_idempotency_key: key, post_request_hash: requestHash,
                },
            });
            return { id: opname.id, replayed: false };
        }, { maxWait: 10_000, timeout: 30_000 });
        return { ...(await loadDetail(prisma, outcome.id)), replayed: outcome.replayed };
    } catch (err) {
        // The same key on another opname hit the unique column: that is another payload.
        if (!(err instanceof AppError) && isPrismaUniqueError(err)) throw idempotencyConflict();
        throw err;
    }
}

export const post = (slug: string, data: RequestPostStockOpnameDTO, actor: OpnameActor, scope: WarehouseScope): Promise<ResponsePostStockOpnameDTO> =>
    postOpname(slug, data.idempotency_key, "post", actor, scope);

export const approve = (slug: string, data: RequestApproveStockOpnameDTO, actor: OpnameActor, scope: WarehouseScope): Promise<ResponsePostStockOpnameDTO> =>
    postOpname(slug, data.idempotency_key, "approve", actor, scope);

// BR19: back to counting with a note; the freeze stays and the PJ counts again.
export const returnToCounting = async (slug: string, data: RequestReturnStockOpnameDTO, actor: OpnameActor, scope: WarehouseScope): Promise<ResponseStockOpnameDTO> => {
    const id = await prisma.$transaction(async (tx) => {
        const opname = await lockOpname(tx, slug, scope);
        assertApprover(await currentAuthority(tx, actor), opname);
        if (opname.status !== "WAITING_APPROVAL") throw statusConflict("Kembalikan hanya untuk stock opname yang menunggu persetujuan");
        await tx.stockOpnameDecision.create({ data: { stock_opname_id: opname.id, type: "RETURN", round: opname.count_round, note: data.note, decided_by_id: actor.id } });
        await tx.stockOpname.update({ where: { id: opname.id }, data: { status: "COUNTING", count_round: { increment: 1 } } });
        return opname.id;
    });
    return loadDetail(prisma, id);
};

// BR5, BR23: a plan is cancelled by a write-key holder; a started opname by its PJ or an approver. Nothing posts and the freeze ends.
export const cancel = async (slug: string, data: RequestCancelStockOpnameDTO, actor: OpnameActor, scope: WarehouseScope): Promise<ResponseStockOpnameDTO> => {
    const id = await prisma.$transaction(async (tx) => {
        const opname = await lockOpname(tx, slug, scope);
        const authority = await currentAuthority(tx, actor);
        if (opname.status === "PLANNED") {
            if (!hasKey(authority, OPNAME_WRITE_KEY)) throw new ForbiddenError(`Permission required: ${OPNAME_WRITE_KEY}`);
        } else if (isActiveStatus(opname.status)) {
            if (!authority.is_system && authority.id !== opname.pj_account_id && !hasKey(authority, OPNAME_APPROVE_KEY)) {
                throw new ForbiddenError("Hanya PJ atau penyetuju yang dapat membatalkan stock opname yang berjalan");
            }
        } else {
            throw statusConflict("Stock opname yang sudah diposting atau dibatalkan tidak dapat dibatalkan");
        }
        await tx.stockOpname.update({
            where: { id: opname.id },
            data: { status: "CANCELLED", cancelled_by_id: actor.id, cancelled_at: new Date(), cancel_reason: data.reason },
        });
        return opname.id;
    });
    return loadDetail(prisma, id);
};
