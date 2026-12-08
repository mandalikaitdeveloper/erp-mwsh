import { Prisma } from "@prisma/client";
import { latestClosedPeriod } from "@erp/shared/lib/period-month";
import prisma from "../../../config/prisma.js";
import { integrationBusyError } from "../../../lib/errors.js";
import { isPrismaTransactionStartTimeout } from "../../../lib/prisma-errors.js";
import { GetPagination } from "../../../lib/utils/pagination.js";
import {
    INTEGRATION_FORECAST_GROUP_MEMBERS_MAX,
    type QueryIntegrationForecastGroupPageDTO, type ResponseIntegrationForecastGroupMemberDTO,
    type ResponseIntegrationForecastGroupPageDTO, type ResponseIntegrationForecastGroupSectionDTO,
} from "./forecast-group.schema.js";

// Page budget for members (BR14). Each member is measured as UTF-8 bytes of its JSON (N5).
const PAGE_MEMBERS_MAX = 5000;
const PAGE_MEMBERS_BYTES_MAX = 3 * 1024 * 1024;
const UNGROUPED_KEY = "ungrouped";

type SectionKeyRow = { id: string | null; name: string | null };
type MemberRow = ResponseIntegrationForecastGroupMemberDTO & { member_total: number };
type SectionMembers = { member_count: number; members: ResponseIntegrationForecastGroupMemberDTO[] };
// A row of the LATERAL read: one member plus the live member count of its group.
type GroupMemberRow = ResponseIntegrationForecastGroupMemberDTO & { group_id: string; member_total: number; member_rank: number };

// % _ and \ match as plain text (N6). PostgreSQL ILIKE uses backslash as the default escape.
const likePattern = (search: string): string => `%${search.replace(/[\\%_]/g, "\\$&")}%`;

// A group matches on its own name or on any live member; its members then load unfiltered (BR10).
// The two id sets are joined by UNION, so each side can use its trigram index (D02).
const groupSearch = (pattern: string | undefined): Prisma.Sql => pattern === undefined ? Prisma.empty : Prisma.sql`
    AND g.id IN (
        SELECT sg.id FROM forecast_groups sg WHERE sg.name ILIKE ${pattern}
        UNION
        SELECT mp.forecast_group_id FROM finish_good_forecast_params mp
        JOIN items mf ON mf.id = mp.item_id
        WHERE mp.forecast_group_id IS NOT NULL AND mf.type = 'FG' AND mf.deleted_at IS NULL AND (mf.sku ILIKE ${pattern} OR mf.name ILIKE ${pattern}))`;

// UNGROUPED is not a real group, so a search keeps only the matching FG (BR7, BR10).
const ungroupedSearch = (pattern: string | undefined): Prisma.Sql =>
    pattern === undefined ? Prisma.empty : Prisma.sql`AND (f.sku ILIKE ${pattern} OR f.name ILIKE ${pattern})`;

const ungroupedExists = (pattern: string | undefined): Prisma.Sql => Prisma.sql`EXISTS (
    SELECT 1 FROM items f
    LEFT JOIN finish_good_forecast_params fp ON fp.item_id = f.id
    WHERE f.type = 'FG' AND f.deleted_at IS NULL AND fp.forecast_group_id IS NULL ${ungroupedSearch(pattern)})`;

// Fills members in section order under the section, page, and byte caps. Once the page budget is
// spent, every later section sends no members and keeps its full member_count (BR14).
const fillSections = (keys: SectionKeyRow[], bySection: Map<string, SectionMembers>): ResponseIntegrationForecastGroupSectionDTO[] => {
    // GROUP and UNGROUPED differ only in id and name, so one shape builds both.
    let pageCount = 0;
    let pageBytes = 0;
    let exhausted = false;
    return keys.map((key) => {
        const { member_count, members: candidates } = bySection.get(key.id ?? UNGROUPED_KEY) ?? { member_count: 0, members: [] };
        const members: ResponseIntegrationForecastGroupMemberDTO[] = [];
        for (const member of candidates) {
            if (exhausted || members.length >= INTEGRATION_FORECAST_GROUP_MEMBERS_MAX) break;
            const size = Buffer.byteLength(JSON.stringify(member));
            if (pageCount >= PAGE_MEMBERS_MAX || pageBytes + size > PAGE_MEMBERS_BYTES_MAX) {
                exhausted = true;
                break;
            }
            members.push(member);
            pageCount += 1;
            pageBytes += size;
        }
        return { kind: key.id === null ? "UNGROUPED" : "GROUP", id: key.id, name: key.name, member_count, members };
    });
};

// Role order of BR9, shared by both member reads. Codes follow it in byte order (COLLATE "C"), not the
// database collation: glibc en_US.utf8 is slow on long 4-byte codes, and the 5 s guard cancels that sort (57014).
const roleOrder = (column: Prisma.Sql): Prisma.Sql =>
    Prisma.sql`CASE ${column}::text WHEN 'MAIN_BOTTLE' THEN 0 WHEN 'VIAL' THEN 1 WHEN 'ATOMIZER' THEN 2 WHEN 'SINGLE' THEN 3 ELSE 4 END`;

// One RepeatableRead snapshot with a 5 s statement budget (S22). Queries: the count, the page of
// section keys, the members of the groups on the page (LATERAL, 500 per group, one scan for count and members), and the UNGROUPED
// members when that section is on the page (N4). The row reads are skipped when the offset is past the total.
// A pool that cannot start the transaction is 503 INTEGRATION_BUSY; an expired transaction stays 500 (outlet stock rule).
export const page = async (
    query: QueryIntegrationForecastGroupPageDTO,
    now: Date = new Date(),
): Promise<ResponseIntegrationForecastGroupPageDTO> => {
    const pattern = query.search === undefined ? undefined : likePattern(query.search);
    const { year, month } = latestClosedPeriod(now);
    const { skip, take } = GetPagination(query.page, query.take);

    const { total, items } = await prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SET LOCAL statement_timeout = '5s'`;
        const [counted] = await tx.$queryRaw<Array<{ total: number }>>`
            SELECT (
                (SELECT COUNT(*) FROM forecast_groups g WHERE TRUE ${groupSearch(pattern)})
                + (CASE WHEN ${ungroupedExists(pattern)} THEN 1 ELSE 0 END)
            )::int AS total`;
        const total = counted?.total ?? 0;
        if (skip >= total) return { total, items: [] as ResponseIntegrationForecastGroupSectionDTO[] };

        // Issuance sums come from one grouped aggregate. They only order the sections and never leave the query (BR8, AB5).
        // Equal totals sort by name key in byte order (COLLATE "C"), the same as the member codes (see roleOrder).
        const keys = await tx.$queryRaw<SectionKeyRow[]>`
            SELECT s.id, s.name FROM (
                SELECT g.id::text AS id, g.name AS name, 0 AS section_rank, g.name_key AS name_key,
                    COALESCE(iss.issued, 0)::numeric AS issued
                FROM forecast_groups g
                LEFT JOIN (
                    SELECT ip.forecast_group_id AS group_id, SUM(i.qty) AS issued
                    FROM item_issuances i
                    JOIN finish_good_forecast_params ip ON ip.item_id = i.item_id
                    JOIN items f ON f.id = i.item_id
                    WHERE f.type = 'FG' AND f.deleted_at IS NULL AND ip.forecast_group_id IS NOT NULL
                        AND i.year = ${year} AND i.month = ${month}
                    GROUP BY ip.forecast_group_id
                ) iss ON iss.group_id = g.id
                WHERE TRUE ${groupSearch(pattern)}
                UNION ALL
                SELECT NULL::text, NULL::text, 1, ''::text, 0::numeric WHERE ${ungroupedExists(pattern)}
            ) s
            ORDER BY s.section_rank ASC, s.issued DESC, s.name_key COLLATE "C" ASC, s.id ASC
            LIMIT ${take} OFFSET ${skip}`;

        const groupIds = keys.flatMap((key) => (key.id === null ? [] : [key.id]));
        const bySection = new Map<string, SectionMembers>();

        if (groupIds.length > 0) {
            // Per group, one scan: the first 500 members in role then code order (BR9, BR14) and the live member count.
            // COUNT(*) OVER () runs before ORDER BY and LIMIT, so it counts every live member. A group without members returns no row.
            // Rows past the page member budget are not sent, except the first row of each group, which carries its member_count.
            const rows = await tx.$queryRaw<GroupMemberRow[]>`
                SELECT r.group_id, r.member_total, r.member_rank, r.code, r.name, r.role, r.status
                FROM (
                    SELECT k.group_id, k.ord, m.*, ROW_NUMBER() OVER (ORDER BY k.ord, m.member_rank) AS page_rank
                    FROM unnest(${groupIds}::text[]) WITH ORDINALITY AS k(group_id, ord)
                    CROSS JOIN LATERAL (
                        SELECT (COUNT(*) OVER ())::int AS member_total,
                            (ROW_NUMBER() OVER (ORDER BY ${roleOrder(Prisma.sql`fp.forecast_role`)}, f.sku COLLATE "C"))::int AS member_rank,
                            f.sku AS code, f.name, fp.forecast_role::text AS role, f.status::text AS status
                        FROM finish_good_forecast_params fp
                        JOIN items f ON f.id = fp.item_id
                        WHERE fp.forecast_group_id = k.group_id AND f.type = 'FG' AND f.deleted_at IS NULL
                        ORDER BY member_rank
                        LIMIT ${INTEGRATION_FORECAST_GROUP_MEMBERS_MAX}
                    ) m
                ) r
                WHERE r.page_rank <= ${PAGE_MEMBERS_MAX} OR r.member_rank = 1
                ORDER BY r.ord, r.member_rank`;
            for (const row of rows) {
                const section = bySection.get(row.group_id) ?? { member_count: row.member_total, members: [] };
                bySection.set(row.group_id, section);
                section.members.push({ code: row.code, name: row.name, role: row.role, status: row.status });
            }
        }
        if (keys.some((key) => key.id === null)) {
            // COUNT(*) OVER () counts every matching FG before LIMIT; the sort keeps only the top 500.
            const rows = await tx.$queryRaw<MemberRow[]>`
                SELECT (COUNT(*) OVER ())::int AS member_total,
                    f.sku AS code, f.name, fp.forecast_role::text AS role, f.status::text AS status
                FROM items f
                LEFT JOIN finish_good_forecast_params fp ON fp.item_id = f.id
                WHERE f.type = 'FG' AND f.deleted_at IS NULL AND fp.forecast_group_id IS NULL ${ungroupedSearch(pattern)}
                ORDER BY ${roleOrder(Prisma.sql`fp.forecast_role`)} ASC, f.sku COLLATE "C" ASC
                LIMIT ${INTEGRATION_FORECAST_GROUP_MEMBERS_MAX}`;
            bySection.set(UNGROUPED_KEY, {
                member_count: rows[0]?.member_total ?? 0,
                members: rows.map(({ member_total: _total, ...member }) => member),
            });
        }

        return { total, items: fillSections(keys, bySection) };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead }).catch((err: unknown) => {
        if (isPrismaTransactionStartTimeout(err)) throw integrationBusyError();
        throw err;
    });

    return { items, total, page: query.page, take: query.take };
};
