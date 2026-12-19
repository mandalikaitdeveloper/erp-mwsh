import { Prisma } from "@prisma/client";

/**
 * The RM → FG pairs of PAIR mapping rows (Q42), kept in a transaction-local setting as a JSON object `{ "<rm id>": "<fg id>" }`.
 * The script never writes `raw_materials.paired_fg_id`. Every SQL statement of the migration reads the pair through `pairedFgSql`,
 * so a PAIR row acts like a legacy pair in every stage and in every control total. The setting lives until the transaction ends.
 */
export const PAIRS_SETTING = "item_migration.pairs";

type Tx = Pick<Prisma.TransactionClient, "$executeRaw">;

/**
 * The paired FG id of the RM with the alias `alias`: its own `paired_fg_id`, else the PAIR row. NULL when the RM is not paired.
 * The alias is a constant of the calling query, never input. Without the setting the expression equals the column.
 */
export const pairedFgSql = (alias = "rm"): Prisma.Sql => {
    const rm = Prisma.raw(alias);
    return Prisma.sql`COALESCE(${rm}.paired_fg_id, NULLIF(current_setting(${Prisma.raw(`'${PAIRS_SETTING}'`)}, true), '')::jsonb ->> ${rm}.id::text)`;
};

/** Sets the pairs for the rest of the transaction. Allowed in a READ ONLY transaction (`set_config` writes no row). */
export async function setPairSetting(tx: Tx, pairs: ReadonlyMap<string, string>): Promise<void> {
    if (pairs.size === 0) return;
    await tx.$executeRaw`SELECT set_config(${PAIRS_SETTING}, ${JSON.stringify(Object.fromEntries(pairs))}, true)`;
}
