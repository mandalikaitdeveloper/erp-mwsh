import prisma from "../../../../../config/prisma.js";
import { AppError, ForbiddenError, ValidationError } from "../../../../../lib/errors.js";
import { isPrismaUniqueError } from "../../../../../lib/prisma-errors.js";
import { lockItemStockItems, lockItemStockWarehouse, postItemStockOpname, type ItemStockOpnameEntry } from "../../../../../lib/item-stock-ledger.js";
import { stockRequestHash } from "../../../../../lib/stock-lock.js";
import type { WarehouseScope } from "../../warehouse.shared.js";
import {
    OPNAME_APPROVE_KEY, OPNAME_WRITE_KEY, assertPic, hasKey, idempotencyConflict, isActiveStatus, isExtremeDifference, loadDetail, lockOpname,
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

// BR18: the approver is any approve-key holder except the PIC account, a system position included (AB5).
// "Kembalikan" always uses this rule (BR60: the return stays not-PIC for both domains).
function assertApprover(authority: OpnameActor, opname: { pic_account_id: string }): void {
    if (!hasKey(authority, OPNAME_APPROVE_KEY)) throw new ForbiddenError(`Permission required: ${OPNAME_APPROVE_KEY}`);
    if (authority.id === opname.pic_account_id) throw new ForbiddenError("PJ tidak dapat menyetujui atau mengembalikan stock opname sendiri");
}

// BR60: an ITEM opname may be approved by its own PJ when the PJ holds the approve key (an S14 exception that the user approved,
// AB26 accepted risk). The key is read from `authority`, which the caller loaded inside the transaction.
function assertCanApprove(authority: OpnameActor): void {
    if (!hasKey(authority, OPNAME_APPROVE_KEY)) throw new ForbiddenError(`Permission required: ${OPNAME_APPROVE_KEY}`);
}

// S11: an approve with another confirmed count is another payload. A missing count and 0 mean the same, and neither changes the
// hash, so the key of an approve stored before BR32 still replays.
const requestHashOf = (slug: string, kind: PostKind, actor: OpnameActor, confirmedCount = 0): string =>
    stockRequestHash({ slug, action: kind, actor_id: actor.id, ...(kind === "approve" && confirmedCount > 0 ? { extreme_confirmed_count: confirmedCount } : {}) });

const extremeUnconfirmed = (extremeCount: number) =>
    new ValidationError(
        `Konfirmasi item selisih ekstrem tidak cocok. Muat ulang dan periksa ${extremeCount} item.`, undefined, 422, "STOCK_OPNAME_EXTREME_UNCONFIRMED",
    );

// BR29, BR30, BR32: the extreme items of the locked opname, counted again from the lines inside the transaction.
async function countExtremeItems(tx: OpnameClient, opnameId: string): Promise<number> {
    const lines = await tx.stockOpnameItem.findMany({ where: { stock_opname_id: opnameId }, select: { system_qty: true, counted_qty: true } });
    return lines.filter((line) => isExtremeDifference(line.system_qty, line.counted_qty)).length;
}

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

// Post (PJ, status COUNTED) and approve (approver, status WAITING_APPROVAL) share one posting and one S11 key pair.
async function postOpname(
    slug: string,
    key: string,
    kind: PostKind,
    actor: OpnameActor,
    scope: WarehouseScope,
    confirmedCount = 0,
): Promise<ResponsePostStockOpnameDTO> {
    const requestHash = requestHashOf(slug, kind, actor, confirmedCount);
    try {
        const outcome = await prisma.$transaction(async (tx) => {
            const opname = await lockOpname(tx, slug, scope);
            // S14: the approver is checked before the replay answer, so a revoked key gets no result back.
            // BR60: for an ITEM opname the PJ may approve with the key; the key is the one the Role holds now (S14).
            if (kind === "approve") assertCanApprove(await currentAuthority(tx, actor));
            // A replay is read after the lock: an identical request that held it has committed its key (S11).
            if (opname.post_idempotency_key === key) {
                if (opname.post_request_hash !== requestHash) throw idempotencyConflict();
                return { id: opname.id, replayed: true };
            }
            if (kind === "post") assertPic(actor, opname);
            const expected = kind === "post" ? "COUNTED" : "WAITING_APPROVAL";
            if (opname.status !== expected) {
                throw statusConflict(kind === "post"
                    ? "Posting hanya untuk stock opname yang selesai dihitung tanpa selisih di luar toleransi"
                    : "Persetujuan hanya untuk stock opname yang menunggu persetujuan");
            }
            const taken = await tx.stockOpname.findFirst({ where: { post_idempotency_key: key, id: { not: opname.id } }, select: { id: true } });
            if (taken) throw idempotencyConflict();

            // BR30, BR32 (N3): the extreme count is read after the lock and the status check. A post never carries an extreme item;
            // an approve carries only the number the approver confirmed.
            const extremeCount = await countExtremeItems(tx, opname.id);
            if (kind === "post" && extremeCount > 0) throw statusConflict("Stock opname memiliki item selisih ekstrem dan harus disetujui penyetuju");
            if (kind === "approve" && extremeCount !== confirmedCount) throw extremeUnconfirmed(extremeCount);

            // An ITEM post uses the opname id as the posting group, so the movements and the header name the same group (the ledger).
            const postingGroupId = opname.id;
            await postItemDifferences(tx, opname, actor);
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
    postOpname(slug, data.idempotency_key, "approve", actor, scope, data.extreme_confirmed_count ?? 0);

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
            if (!authority.is_system && authority.id !== opname.pic_account_id && !hasKey(authority, OPNAME_APPROVE_KEY)) {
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
