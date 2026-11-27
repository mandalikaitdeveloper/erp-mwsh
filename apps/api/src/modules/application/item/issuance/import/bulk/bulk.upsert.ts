import { Prisma } from "@prisma/client";
import type { ITEM_TYPE } from "@erp/shared/enums";

// One batch of the import worker: a fixed number of statements, none per entry (D09, N5). The caller
// runs it inside one transaction (D14). The statements are raw SQL, so the batch holds the row locks it needs.

export const ISSUANCE_IMPORT_BATCH_SIZE = 500;

export type IssuanceImportEntry = {
    source_row: number;
    sku: string;
    item_id: string;
    channel_code: string;
    qty: number;
};

export type IssuanceImportWarning = { row: number; sku: string; channel_code: string; message: string };

export type IssuanceImportBatchResult = {
    written: number;
    unchanged: number;
    skipped_locked: number;
    failed: number;
    warnings: IssuanceImportWarning[];
};

type LockedItem = { id: string; is_others: boolean };
type ChannelRow = { id: number; code: string; is_active: boolean };
type ExistingRecord = { item_id: string; channel_id: number; qty: string; locked: boolean };

const ITEM_GONE_MESSAGE = "Item sudah tidak bisa menerima pengeluaran (dihapus, bukan Others, atau tipe berbeda)";
const CHANNEL_GONE_MESSAGE = "Channel tidak ditemukan atau sudah tidak aktif";
const LOCKED_MESSAGE = "Dilewati: data periode ini sudah terkunci";
const RACE_LOCKED_MESSAGE = "Dilewati: data terkunci saat import diproses";

export const applyIssuanceImportBatch = async (
    tx: Prisma.TransactionClient,
    type: (typeof ITEM_TYPE)[number],
    period: { year: number; month: number },
    entries: readonly IssuanceImportEntry[],
    actorEmail: string,
): Promise<IssuanceImportBatchResult> => {
    const result: IssuanceImportBatchResult = { written: 0, unchanged: 0, skipped_locked: 0, failed: 0, warnings: [] };
    if (entries.length === 0) return result;
    const fail = (entry: IssuanceImportEntry, message: string): void => {
        result.failed++;
        result.warnings.push({ row: entry.source_row, sku: entry.sku, channel_code: entry.channel_code, message });
    };

    // 1. Lock the items in id order. A parallel Trash, Others change, or permanent delete waits for this batch.
    const itemIds = [...new Set(entries.map((entry) => entry.item_id))].sort();
    const items = await tx.$queryRaw<LockedItem[]>`
        SELECT id, is_others FROM items
        WHERE id = ANY(${itemIds}::text[]) AND type = ${type}::"ItemType" AND deleted_at IS NULL
        ORDER BY id
        FOR SHARE
    `;
    const itemById = new Map(items.map((item) => [item.id, item]));

    // 2. Read and lock the channels of the batch, in id order (BR6, D14). A parallel deactivation waits for
    // this batch; one that committed first shows `is_active = false` here. The FK of the insert takes only a key lock.
    const codes = [...new Set(entries.map((entry) => entry.channel_code))];
    const channels = await tx.$queryRaw<ChannelRow[]>`
        SELECT id, code, is_active FROM issuance_channels
        WHERE code = ANY(${codes}::text[])
        ORDER BY id
        FOR SHARE
    `;
    const channelByCode = new Map(channels.map((channel) => [channel.code, channel]));

    const candidates: Array<{ entry: IssuanceImportEntry; channelId: number }> = [];
    for (const entry of entries) {
        const item = itemById.get(entry.item_id);
        if (!item || (type === "RM" && !item.is_others)) { fail(entry, ITEM_GONE_MESSAGE); continue; }
        const channel = channelByCode.get(entry.channel_code);
        if (!channel || !channel.is_active) { fail(entry, CHANNEL_GONE_MESSAGE); continue; }
        candidates.push({ entry, channelId: channel.id });
    }
    if (candidates.length === 0) return result;

    // 3. Read and lock the existing records of the batch keys, in key order.
    const keyItems = candidates.map(({ entry }) => entry.item_id);
    const keyChannels = candidates.map(({ channelId }) => channelId);
    const existing = await tx.$queryRaw<ExistingRecord[]>`
        SELECT iss.item_id, iss.channel_id, iss.qty::text AS qty, (iss.locked_at IS NOT NULL) AS locked
        FROM item_issuances iss
        INNER JOIN unnest(${keyItems}::text[], ${keyChannels}::int[]) AS k(item_id, channel_id)
                ON iss.item_id = k.item_id AND iss.channel_id = k.channel_id
        WHERE iss.year = ${period.year} AND iss.month = ${period.month}
        ORDER BY iss.item_id, iss.channel_id
        FOR UPDATE OF iss
    `;
    const existingByKey = new Map(existing.map((record) => [`${record.item_id}:${record.channel_id}`, record]));

    // Classify again against the locked rows (flow.md → Import).
    const writes: Array<{ entry: IssuanceImportEntry; channelId: number }> = [];
    for (const candidate of candidates) {
        const { entry, channelId } = candidate;
        const current = existingByKey.get(`${entry.item_id}:${channelId}`);
        if (current?.locked) {
            result.skipped_locked++;
            result.warnings.push({ row: entry.source_row, sku: entry.sku, channel_code: entry.channel_code, message: LOCKED_MESSAGE });
        } else if (current ? new Prisma.Decimal(current.qty).equals(entry.qty) : entry.qty === 0) {
            result.unchanged++;
        } else {
            writes.push(candidate);
        }
    }
    if (writes.length === 0) return result;

    // 4. One INSERT … SELECT. The WHERE guard keeps a record that a parallel lock took after step 3 (BR7).
    writes.sort((a, b) => (a.entry.item_id < b.entry.item_id ? -1 : a.entry.item_id > b.entry.item_id ? 1 : a.channelId - b.channelId));
    const writeItems = writes.map(({ entry }) => entry.item_id);
    const writeChannels = writes.map(({ channelId }) => channelId);
    const writeQtys = writes.map(({ entry }) => entry.qty);
    const affected = await tx.$executeRaw`
        INSERT INTO item_issuances
            (item_id, item_type, channel_id, year, month, qty, created_by, updated_by, created_at, updated_at)
        SELECT k.item_id, ${type}::"ItemType", k.channel_id, ${period.year}, ${period.month}, k.qty,
               ${actorEmail}, ${actorEmail}, NOW() AT TIME ZONE 'UTC', NOW() AT TIME ZONE 'UTC'
        FROM unnest(${writeItems}::text[], ${writeChannels}::int[], ${writeQtys}::numeric[]) AS k(item_id, channel_id, qty)
        ORDER BY k.item_id, k.channel_id
        ON CONFLICT (item_id, channel_id, year, month)
        DO UPDATE SET
            qty = EXCLUDED.qty,
            updated_by = EXCLUDED.updated_by,
            updated_at = NOW() AT TIME ZONE 'UTC'
        WHERE item_issuances.locked_at IS NULL
    `;
    result.written += affected;
    const raced = writes.length - affected;
    if (raced > 0) {
        // A record that did not exist at step 3 was locked and filled by a parallel writer: count it, do not guess which.
        result.skipped_locked += raced;
        const first = writes[0]!.entry;
        result.warnings.push({ row: first.source_row, sku: first.sku, channel_code: first.channel_code, message: `${RACE_LOCKED_MESSAGE} (${raced} entry)` });
    }
    return result;
};
