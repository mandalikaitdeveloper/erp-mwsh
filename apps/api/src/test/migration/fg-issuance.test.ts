import { describe, it, expect } from "bun:test";
import prisma from "../../config/prisma.js";

describe("Migration: fg_issuance tables", () => {
    it("should have fg_issuance_channels table", async () => {
        const rows = await prisma.$queryRaw<{ cnt: number }[]>`
            SELECT COUNT(*)::int AS cnt FROM information_schema.tables
            WHERE table_name = 'fg_issuance_channels'`;
        expect(rows[0]!.cnt).toBe(1);
    });

    it("fg_issuance_channels should have correct columns", async () => {
        const rows = await prisma.$queryRaw<{ column_name: string }[]>`
            SELECT column_name FROM information_schema.columns
            WHERE table_name = 'fg_issuance_channels' ORDER BY ordinal_position`;
        const cols = rows.map((r) => r.column_name);
        for (const name of ["id", "code", "name", "is_active", "created_by", "updated_by", "created_at", "updated_at"]) {
            expect(cols).toContain(name);
        }
    });

    it("fg_issuance_channels.code should be unique", async () => {
        const rows = await prisma.$queryRaw<{ cnt: number }[]>`
            SELECT COUNT(*)::int AS cnt FROM pg_indexes
            WHERE tablename = 'fg_issuance_channels'
              AND indexname = 'fg_issuance_channels_code_key'
              AND indexdef LIKE '%UNIQUE%'`;
        expect(rows[0]!.cnt).toBe(1);
    });

    it("fg_issuance_channels should have index on (is_active, name)", async () => {
        const rows = await prisma.$queryRaw<{ cnt: number }[]>`
            SELECT COUNT(*)::int AS cnt FROM pg_indexes
            WHERE tablename = 'fg_issuance_channels' AND indexname LIKE '%is_active%name%'`;
        expect(rows[0]!.cnt).toBe(1);
    });

    it("should have fg_issuances table", async () => {
        const rows = await prisma.$queryRaw<{ cnt: number }[]>`
            SELECT COUNT(*)::int AS cnt FROM information_schema.tables
            WHERE table_name = 'fg_issuances'`;
        expect(rows[0]!.cnt).toBe(1);
    });

    it("fg_issuances should have correct columns", async () => {
        const rows = await prisma.$queryRaw<{ column_name: string }[]>`
            SELECT column_name FROM information_schema.columns
            WHERE table_name = 'fg_issuances' ORDER BY ordinal_position`;
        const cols = rows.map((r) => r.column_name);
        for (const name of ["id", "fg_id", "channel_id", "year", "month", "qty", "locked_at", "locked_by", "created_by", "updated_by", "created_at", "updated_at"]) {
            expect(cols).toContain(name);
        }
    });

    it("fg_issuances should have unique constraint on (fg_id, channel_id, year, month)", async () => {
        const rows = await prisma.$queryRaw<{ cnt: number }[]>`
            SELECT COUNT(*)::int AS cnt FROM pg_indexes
            WHERE tablename = 'fg_issuances'
              AND indexname = 'fg_issuances_fg_id_channel_id_year_month_key'
              AND indexdef LIKE '%UNIQUE%'
              AND indexdef LIKE '%fg_id%channel_id%year%month%'`;
        expect(rows[0]!.cnt).toBe(1);
    });

    it("fg_issuances should have CHECK constraint qty >= 0", async () => {
        const rows = await prisma.$queryRaw<{ cnt: number }[]>`
            SELECT COUNT(*)::int AS cnt FROM information_schema.check_constraints cc
            JOIN information_schema.table_constraints tc ON cc.constraint_name = tc.constraint_name
            WHERE tc.table_name = 'fg_issuances' AND cc.check_clause LIKE '%qty%>= 0%'`;
        expect(rows[0]!.cnt).toBe(1);
    });

    it("fg_issuances should have index on (year, month)", async () => {
        const rows = await prisma.$queryRaw<{ cnt: number }[]>`
            SELECT COUNT(*)::int AS cnt FROM pg_indexes
            WHERE tablename = 'fg_issuances' AND indexname LIKE '%fg_issuances_year_month%'`;
        expect(rows[0]!.cnt).toBe(1);
    });

    it("fg_issuances should have index on (fg_id, year, month)", async () => {
        const rows = await prisma.$queryRaw<{ cnt: number }[]>`
            SELECT COUNT(*)::int AS cnt FROM pg_indexes
            WHERE tablename = 'fg_issuances' AND indexname LIKE '%fg_issuances_fg_id_year_month%'`;
        expect(rows[0]!.cnt).toBe(1);
    });

    it("fg_issuances has a channel_id index", async () => {
        const rows = await prisma.$queryRaw<Array<{ indexname: string }>>`
            SELECT indexname FROM pg_indexes
            WHERE tablename = 'fg_issuances' AND indexname = 'fg_issuances_channel_id_idx'
        `;
        expect(rows).toHaveLength(1);
    });

    it("finish_goods has a trigram index on name", async () => {
        const rows = await prisma.$queryRaw<Array<{ indexname: string }>>`
            SELECT indexname FROM pg_indexes
            WHERE tablename = 'finish_goods' AND indexname = 'finish_goods_name_trgm'
        `;
        expect(rows).toHaveLength(1);
    });

    it("fg_issuances.fg_id FK should reference finish_goods (CASCADE)", async () => {
        const rows = await prisma.$queryRaw<{ cnt: number }[]>`
            SELECT COUNT(*)::int AS cnt FROM pg_constraint
            WHERE conrelid = 'fg_issuances'::regclass
              AND confrelid = 'finish_goods'::regclass
              AND contype = 'f'
              AND confdeltype = 'c'`;
        expect(rows[0]!.cnt).toBe(1);
    });

    it("fg_issuances.channel_id FK should reference fg_issuance_channels (RESTRICT)", async () => {
        const rows = await prisma.$queryRaw<{ cnt: number }[]>`
            SELECT COUNT(*)::int AS cnt FROM pg_constraint
            WHERE conrelid = 'fg_issuances'::regclass
              AND confrelid = 'fg_issuance_channels'::regclass
              AND contype = 'f'
              AND confdeltype = 'r'`;
        expect(rows[0]!.cnt).toBe(1);
    });

    it("cascade migration should be applied and retire persisted delete permission", async () => {
        const migrations = await prisma.$queryRaw<{ cnt: number }[]>`
            SELECT COUNT(*)::int AS cnt FROM "_prisma_migrations"
            WHERE migration_name = '20260722000000_fg_issuance_fg_cascade'
              AND finished_at IS NOT NULL
              AND rolled_back_at IS NULL`;
        expect(migrations[0]!.cnt).toBe(1);

        const positions = await prisma.$queryRaw<{ cnt: number }[]>`
            SELECT COUNT(*)::int AS cnt FROM positions
            WHERE 'inventory:fg-issuance:delete' = ANY(permissions)`;
        expect(positions[0]!.cnt).toBe(0);
    });
});
