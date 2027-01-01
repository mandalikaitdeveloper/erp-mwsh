import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { PrismaPg } from "@prisma/adapter-pg";
import { Prisma, PrismaClient } from "@prisma/client";
import type { Client } from "pg";
import { env } from "../../config/env.js";
import { reallocatePurchaseOrderTerms } from "../../modules/application/purchase/internal/purchase-order.shared.js";
import { createReplayDatabase, insertRow, migrationNames, readMigration, refusal, type ReplayDatabase } from "./qc-migration-replay.js";

// bun run --cwd apps/api test:migration
// po-payment-term AC14, BR10: the real SQL of the _po_payment_term_choice folder runs on a disposable database that holds
// every predecessor folder and the payments and terms that the code before the release stored. The test database itself
// is never changed.
// PO_PAYMENT_TERM_MIGRATION_SQL (mutation checks only): a path to a mutated copy of the SQL. It replaces the real file.
const MIGRATIONS_DIR = fileURLToPath(new URL("../../../prisma/migrations/", import.meta.url));
const SLOW = 600_000;

const FOLDERS = readdirSync(MIGRATIONS_DIR).filter((name) => /^\d{14}_po_payment_term_choice$/.test(name));
const FOLDER = FOLDERS[0] ?? "";
const CUTOFF = migrationNames().filter((name) => name < FOLDER).at(-1) ?? "";
const SQL_PATH = process.env.PO_PAYMENT_TERM_MIGRATION_SQL ?? `${MIGRATIONS_DIR}${FOLDER}/migration.sql`;

const ACTOR = "ptt-migration@test.local";
// PO A: a LEGACY payment closes Termin 2, so a MANUAL underpayment leaves Termin 1 open and partly paid.
const PO_A = "ptt-mig-po-a";
// PO B: a MANUAL underpayment closes Termin 1 and moves the rest to Termin 2 (the rule before the release).
const PO_B = "ptt-mig-po-b";
const at = (hour: number): string => `2026-12-01T${String(hour).padStart(2, "0")}:00:00.000`;

type OldTerm = { po: string; sort: 0 | 1; amount: number; paid: number; percent: number; paid_at: string | null };
const OLD_TERMS: OldTerm[] = [
    { po: PO_A, sort: 0, amount: 10_000_000, paid: 4_000_000, percent: 50, paid_at: null },
    { po: PO_A, sort: 1, amount: 10_000_000, paid: 10_000_000, percent: 50, paid_at: at(8) },
    { po: PO_B, sort: 0, amount: 4_000_000, paid: 4_000_000, percent: 20, paid_at: at(11) },
    { po: PO_B, sort: 1, amount: 16_000_000, paid: 1_000_000, percent: 80, paid_at: null },
];
const termId = (po: string, sort: number): string => `${po}-term-${sort + 1}`;

type OldPayment = { id: string; po: string; amount: number; hour: number; source: "MANUAL" | "LEGACY"; status: "ACTIVE" | "CANCELLED" };
const OLD_PAYMENTS: OldPayment[] = [
    { id: "ptt-mig-legacy", po: PO_A, amount: 10_000_000, hour: 8, source: "LEGACY", status: "ACTIVE" },
    // Cancelled: a replay that counts it closes Termin 1 of PO A.
    { id: "ptt-mig-cancelled", po: PO_A, amount: 6_000_000, hour: 9, source: "MANUAL", status: "CANCELLED" },
    { id: "ptt-mig-partial", po: PO_A, amount: 4_000_000, hour: 10, source: "MANUAL", status: "ACTIVE" },
    { id: "ptt-mig-moved", po: PO_B, amount: 4_000_000, hour: 11, source: "MANUAL", status: "ACTIVE" },
    { id: "ptt-mig-second", po: PO_B, amount: 1_000_000, hour: 12, source: "MANUAL", status: "ACTIVE" },
];

/** The rows as the code before the release stored them. Every CHECK stays on; only the parent FKs and triggers are off. */
async function writeOldRows(client: Client): Promise<void> {
    await client.query("SET session_replication_role = replica");
    try {
        for (const term of OLD_TERMS) {
            const paid = term.paid === term.amount;
            await insertRow(client, "purchase_order_payment_terms", {
                id: termId(term.po, term.sort), slug: termId(term.po, term.sort), po_id: term.po, sort_order: term.sort,
                due_date: term.sort === 0 ? "2027-01-15" : "2027-02-15", percent_of_total: term.percent,
                planned_amount: 10_000_000, planned_amount_idr: 10_000_000, amount: term.amount, amount_idr: term.amount,
                paid_amount: term.paid, paid_amount_idr: term.paid, status: paid ? "PAID" : "UNPAID",
                paid_at: term.paid_at, paid_by: paid ? ACTOR : null,
            });
        }
        for (const payment of OLD_PAYMENTS) {
            const legacy = payment.source === "LEGACY";
            await insertRow(client, "purchase_order_payments", {
                id: payment.id, slug: payment.id, po_id: payment.po, amount: payment.amount, amount_idr: payment.amount, paid_on: "2026-12-01",
                source: payment.source, status: payment.status, created_by: ACTOR, created_at: at(payment.hour),
                legacy_term_id: legacy ? termId(payment.po, 1) : null, idempotency_key: legacy ? null : randomUUID(),
                ...(payment.status === "CANCELLED" && { cancelled_by: ACTOR, cancelled_at: at(payment.hour), cancel_note: "Salah input" }),
            });
        }
    } finally {
        await client.query("SET session_replication_role = origin");
    }
}

type Row = Record<string, unknown>;

/** Every column of every row. `without` drops the column that the migration adds. */
async function rowsOf(client: Client, table: string, order: string, without = ""): Promise<Row[]> {
    const { rows } = await client.query<{ row: Row }>(`SELECT to_jsonb(t) - $1::text AS row FROM "${table}" AS t ORDER BY ${order}`, [without]);
    return rows.map((result) => result.row);
}

const termsOf = (client: Client, without?: string) => rowsOf(client, "purchase_order_payment_terms", `t."po_id", t."sort_order"`, without);
const paymentsOf = (client: Client, without?: string) => rowsOf(client, "purchase_order_payments", `t."id"`, without);

/** The term values of AC14. `updated_at` is not a term value: the reallocation stamps it. */
const values = (terms: Row[]) => terms.map(({ updated_at: _updatedAt, created_by_payment_id: _link, ...term }) => term);

beforeAll(() => {
    if (!new URL(env.DATABASE_URL).pathname.includes("_test")) throw new Error("the po-payment-term migration test needs a _test database");
    if (FOLDERS.length !== 1) throw new Error(`expected exactly one migration folder that ends in _po_payment_term_choice, found ${FOLDERS.length}`);
});

describe("the real SQL on a database with payments from before the release (AC14, BR10)", () => {
    let replay: ReplayDatabase;
    let before: { terms: Row[]; payments: Row[] };
    let after: { terms: Row[]; payments: Row[] };

    beforeAll(async () => {
        replay = await createReplayDatabase("ptt", CUTOFF);
        await writeOldRows(replay.client);
        before = { terms: await termsOf(replay.client), payments: await paymentsOf(replay.client) };
        await replay.client.query(readFileSync(SQL_PATH, "utf8"));
        after = {
            terms: await termsOf(replay.client, "created_by_payment_id"),
            payments: await paymentsOf(replay.client, "remainder_choice"),
        };
    }, SLOW);

    afterAll(async () => {
        await replay?.drop();
    }, SLOW);

    test("the old rows hold an open partly paid term, closed terms, and a cancelled and a legacy payment", () => {
        expect(before.terms.map((term) => [term.po_id, term.amount, term.paid_amount, term.status, term.due_date, term.sort_order])).toEqual([
            [PO_A, 10_000_000, 4_000_000, "UNPAID", "2027-01-15", 0],
            [PO_A, 10_000_000, 10_000_000, "PAID", "2027-02-15", 1],
            [PO_B, 4_000_000, 4_000_000, "PAID", "2027-01-15", 0],
            [PO_B, 16_000_000, 1_000_000, "UNPAID", "2027-02-15", 1],
        ]);
        expect(before.payments.map((payment) => `${payment.source} ${payment.status}`).sort()).toEqual([
            "LEGACY ACTIVE", "MANUAL ACTIVE", "MANUAL ACTIVE", "MANUAL ACTIVE", "MANUAL CANCELLED",
        ]);
    });

    test("the migration changes no stored column and no row count", () => {
        expect(after.terms).toEqual(before.terms);
        expect(after.payments).toEqual(before.payments);
    });

    test("every old payment has no remainder choice and every old term has no creating payment", async () => {
        expect((await paymentsOf(replay.client)).map((payment) => payment.remainder_choice)).toEqual(OLD_PAYMENTS.map(() => null));
        expect((await termsOf(replay.client)).map((term) => term.created_by_payment_id)).toEqual(OLD_TERMS.map(() => null));
    });

    // The stored values are what the detail shows. The reallocation of the service then reads the same stored rows with its
    // own input mapping: a later write on the PO must give the same result and must not create or delete a term.
    test("the service reallocation of the stored payments gives the same terms", async () => {
        // The Prisma client follows the current schema, so a later migration folder applies first.
        for (const name of migrationNames().filter((migration) => migration > FOLDER)) await replay.client.query(readMigration(name));
        const stored = values(await termsOf(replay.client));
        const url = new URL(env.DATABASE_URL);
        const { rows } = await replay.client.query<{ name: string }>("SELECT current_database() AS name");
        url.pathname = `/${rows[0]!.name}`;
        const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url.toString() }) });
        try {
            for (const id of [PO_A, PO_B]) {
                const result = await prisma.$transaction((tx) => reallocatePurchaseOrderTerms(tx, { id, exchange_rate: new Prisma.Decimal(1) }));
                expect(result.removedTerms).toEqual([]);
            }
        } finally {
            await prisma.$disconnect();
        }

        expect(values(await termsOf(replay.client))).toEqual(stored);
        expect(stored).toHaveLength(OLD_TERMS.length);
    }, SLOW);

    const insertPayment = (source: "MANUAL" | "LEGACY"): string => {
        const legacy = source === "LEGACY";
        return `INSERT INTO "purchase_order_payments" ("id", "slug", "po_id", "amount", "amount_idr", "paid_on", "source", "legacy_term_id", "idempotency_key", "created_by", "remainder_choice")
                VALUES ('ptt-mig-new', 'ptt-mig-new', '${PO_B}', 1, 1, '2027-01-02', '${source}', ${legacy ? `'${termId(PO_B, 0)}'` : "NULL"}, ${legacy ? "NULL" : `'${randomUUID()}'`}, '${ACTOR}', 'KEEP')`;
    };

    /** The refusal of one insert in a transaction that always rolls back. The parent PO rows do not exist, so FKs are off. */
    async function insertRefusal(source: "MANUAL" | "LEGACY") {
        await replay.client.query("BEGIN");
        try {
            await replay.client.query("SET LOCAL session_replication_role = replica");
            return await refusal(replay.client, insertPayment(source));
        } finally {
            await replay.client.query("ROLLBACK");
        }
    }

    test("BR7: the new CHECK refuses a LEGACY payment with a remainder choice and accepts a MANUAL one", async () => {
        expect(await insertRefusal("LEGACY")).toMatchObject({ code: "23514", constraint: "purchase_order_payments_remainder_choice_check" });
        expect(await insertRefusal("MANUAL")).toBeNull();
    });
});
