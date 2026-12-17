import type { ControlTotal } from "./control-totals.js";
import { asTotal, type Stage } from "./stage.js";

type Month = { period: string; qty: string };

/**
 * Stage 4 (data.md §2, BR10): each `fg_issuances` and `rm_issuances` row becomes one `item_issuances` row with the same
 * channel, year, month, quantity, and lock state. A paired RM row goes to the FG item (BR2). One FG row and its paired
 * RM row on one channel and month would share a key; that is a blocker of the dry run (Q20), so the INSERT never meets it.
 * The item ids come from the map that stage 3 left in `itemMap`.
 */
export const issuanceStage: Stage = {
    name: "issuance",

    async run({ tx, itemMap }) {
        const typeOf = new Map((await tx.item.findMany({ select: { id: true, type: true } })).map((item) => [item.id, item.type] as const));
        const mapOf = (source: "FG" | "RM") => {
            const entries = itemMap.filter((entry) => entry.source === source);
            return { old: entries.map((entry) => entry.old_id), item: entries.map((entry) => entry.item_id), type: entries.map((entry) => typeOf.get(entry.item_id)!) };
        };
        const fg = mapOf("FG");
        const rm = mapOf("RM");
        await tx.$executeRaw`
            INSERT INTO item_issuances (item_id, item_type, channel_id, year, month, qty, locked_at, locked_by, created_by, updated_by, created_at, updated_at)
            SELECT m.item_id, m.item_type::"ItemType", s.channel_id, s.year, s.month, s.qty::numeric, s.locked_at, s.locked_by, s.created_by, s.updated_by, s.created_at, s.updated_at
            FROM fg_issuances s
            JOIN unnest(${fg.old}::text[], ${fg.item}::text[], ${fg.type}::text[]) AS m(old_id, item_id, item_type) ON m.old_id = s.fg_id
            UNION ALL
            SELECT m.item_id, m.item_type::"ItemType", s.channel_id, s.year, s.month, s.qty, s.locked_at, s.locked_by, s.created_by, s.updated_by, s.created_at, s.updated_at
            FROM rm_issuances s
            JOIN unnest(${rm.old}::text[], ${rm.item}::text[], ${rm.type}::text[]) AS m(old_id, item_id, item_type) ON m.old_id = s.rm_id`;
    },

    async totals({ tx }) {
        const [source] = await tx.$queryRaw<Array<{ rows: number }>>`
            SELECT ((SELECT count(*) FROM fg_issuances) + (SELECT count(*) FROM rm_issuances))::int AS rows`;
        const [target] = await tx.$queryRaw<Array<{ rows: number }>>`SELECT count(*)::int AS rows FROM item_issuances`;
        const sourceMonths = await tx.$queryRaw<Month[]>`
            SELECT period, sum(qty)::numeric(30, 2)::text AS qty FROM (
                SELECT year::text || '-' || lpad(month::text, 2, '0') AS period, qty::numeric AS qty FROM fg_issuances
                UNION ALL SELECT year::text || '-' || lpad(month::text, 2, '0'), qty FROM rm_issuances
            ) legacy GROUP BY period`;
        const targetMonths = await tx.$queryRaw<Month[]>`
            SELECT year::text || '-' || lpad(month::text, 2, '0') AS period, sum(qty)::numeric(30, 2)::text AS qty
            FROM item_issuances GROUP BY 1`;

        const sourceByPeriod = new Map(sourceMonths.map((row) => [row.period, row.qty] as const));
        const targetByPeriod = new Map(targetMonths.map((row) => [row.period, row.qty] as const));
        const periods = [...new Set([...sourceByPeriod.keys(), ...targetByPeriod.keys()])].sort();
        return [
            { name: "issuance_rows", source: asTotal(source!.rows), target: asTotal(target!.rows) },
            ...periods.map((period): ControlTotal => ({ name: `issuance_qty:${period}`, source: sourceByPeriod.get(period) ?? "0.00", target: targetByPeriod.get(period) ?? "0.00" })),
        ];
    },
};
