import { Prisma } from "@prisma/client";
import { latestClosedPeriod } from "@erp/shared/lib/period-month";
import prisma from "../../../config/prisma.js";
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
type MemberRow = ResponseIntegrationForecastGroupMemberDTO & { group_id: string | null; member_total: number };

// % _ and \ match as plain text (N6). PostgreSQL ILIKE uses backslash as the default escape.
const likePattern = (search: string): string => `%${search.replace(/[\\%_]/g, "\\$&")}%`;

// A group matches on its own name or on any live member; its members then load unfiltered (BR10).
const groupSearch = (pattern: string | undefined): Prisma.Sql => pattern === undefined ? Prisma.empty : Prisma.sql`
    AND (g.name ILIKE ${pattern} OR EXISTS (
        SELECT 1 FROM finish_good_forecast_params mp
        JOIN finish_goods mf ON mf.id = mp.fg_id
        WHERE mp.forecast_group_id = g.id AND mf.deleted_at IS NULL AND (mf.code ILIKE ${pattern} OR mf.name ILIKE ${pattern})))`;

// UNGROUPED is not a real group, so a search keeps only the matching FG (BR7, BR10).
const ungroupedSearch = (pattern: string | undefined): Prisma.Sql =>
    pattern === undefined ? Prisma.empty : Prisma.sql`AND (f.code ILIKE ${pattern} OR f.name ILIKE ${pattern})`;

const ungroupedExists = (pattern: string | undefined): Prisma.Sql => Prisma.sql`EXISTS (
    SELECT 1 FROM finish_goods f
    LEFT JOIN finish_good_forecast_params fp ON fp.fg_id = f.id
    WHERE f.deleted_at IS NULL AND fp.forecast_group_id IS NULL ${ungroupedSearch(pattern)})`;

// Fills members in section order under the section, page, and byte caps. Once the page budget is
// spent, every later section sends no members and keeps its full member_count (BR14).
const fillSections = (keys: SectionKeyRow[], membersByKey: Map<string, MemberRow[]>): ResponseIntegrationForecastGroupSectionDTO[] => {
    // GROUP and UNGROUPED differ only in id and name, so one shape builds both.
    let pageCount = 0;
    let pageBytes = 0;
    let exhausted = false;
    return keys.map((key) => {
        const rows = membersByKey.get(key.id ?? UNGROUPED_KEY) ?? [];
        const members: ResponseIntegrationForecastGroupMemberDTO[] = [];
        for (const { group_id: _groupId, member_total: _total, ...member } of rows) {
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
        return {
            kind: key.id === null ? "UNGROUPED" : "GROUP",
            id: key.id, name: key.name, member_count: rows[0]?.member_total ?? 0, members,
        };
    });
};

// One RepeatableRead snapshot, three queries: the count, the page of section keys, then the members
// of those sections (N4). The row reads are skipped when the offset is past the total.
export const page = async (
    query: QueryIntegrationForecastGroupPageDTO,
    now: Date = new Date(),
): Promise<ResponseIntegrationForecastGroupPageDTO> => {
    const pattern = query.search === undefined ? undefined : likePattern(query.search);
    const { year, month } = latestClosedPeriod(now);
    const { skip, take } = GetPagination(query.page, query.take);

    const { total, items } = await prisma.$transaction(async (tx) => {
        const [counted] = await tx.$queryRaw<Array<{ total: number }>>`
            SELECT (
                (SELECT COUNT(*) FROM forecast_groups g WHERE TRUE ${groupSearch(pattern)})
                + (CASE WHEN ${ungroupedExists(pattern)} THEN 1 ELSE 0 END)
            )::int AS total`;
        const total = counted?.total ?? 0;
        if (skip >= total) return { total, items: [] as ResponseIntegrationForecastGroupSectionDTO[] };

        // Issuance sums only order the sections; they never leave the query (BR8, AB5).
        const keys = await tx.$queryRaw<SectionKeyRow[]>`
            SELECT s.id, s.name FROM (
                SELECT g.id::text AS id, g.name AS name, 0 AS section_rank, g.name_key AS name_key,
                    COALESCE((
                        SELECT SUM(i.qty) FROM fg_issuances i
                        JOIN finish_good_forecast_params ip ON ip.fg_id = i.fg_id
                        JOIN finish_goods f ON f.id = i.fg_id
                        WHERE ip.forecast_group_id = g.id AND f.deleted_at IS NULL
                            AND i.year = ${year} AND i.month = ${month}
                    ), 0)::bigint AS issued
                FROM forecast_groups g
                WHERE TRUE ${groupSearch(pattern)}
                UNION ALL
                SELECT NULL::text, NULL::text, 1, ''::text, 0::bigint WHERE ${ungroupedExists(pattern)}
            ) s
            ORDER BY s.section_rank ASC, s.issued DESC, s.name_key ASC, s.id ASC
            LIMIT ${take} OFFSET ${skip}`;

        const groupIds = keys.flatMap((key) => (key.id === null ? [] : [key.id]));
        const wantsUngrouped = keys.some((key) => key.id === null);
        const inGroups = groupIds.length > 0 ? Prisma.sql`fp.forecast_group_id IN (${Prisma.join(groupIds)})` : Prisma.sql`FALSE`;
        const inUngrouped = wantsUngrouped ? Prisma.sql`(fp.forecast_group_id IS NULL ${ungroupedSearch(pattern)})` : Prisma.sql`FALSE`;
        const memberRows = await tx.$queryRaw<MemberRow[]>`
            SELECT m.group_id, m.slug, m.code, m.name, m.role, m.status, m.member_total FROM (
                SELECT fp.forecast_group_id AS group_id, f.slug, f.code, f.name,
                    fp.forecast_role::text AS role, f.status::text AS status,
                    ROW_NUMBER() OVER (PARTITION BY fp.forecast_group_id ORDER BY
                        CASE fp.forecast_role::text WHEN 'MAIN_BOTTLE' THEN 0 WHEN 'VIAL' THEN 1 WHEN 'ATOMIZER' THEN 2 WHEN 'SINGLE' THEN 3 ELSE 4 END,
                        f.code ASC) AS member_rank,
                    (COUNT(*) OVER (PARTITION BY fp.forecast_group_id))::int AS member_total
                FROM finish_goods f
                LEFT JOIN finish_good_forecast_params fp ON fp.fg_id = f.id
                WHERE f.deleted_at IS NULL AND (${inGroups} OR ${inUngrouped})
            ) m
            WHERE m.member_rank <= ${INTEGRATION_FORECAST_GROUP_MEMBERS_MAX}
            ORDER BY m.group_id ASC NULLS LAST, m.member_rank ASC`;

        const membersByKey = new Map<string, MemberRow[]>();
        for (const row of memberRows) {
            const bucket = membersByKey.get(row.group_id ?? UNGROUPED_KEY);
            if (bucket) bucket.push(row);
            else membersByKey.set(row.group_id ?? UNGROUPED_KEY, [row]);
        }
        return { total, items: fillSections(keys, membersByKey) };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });

    return { items, total, page: query.page, take: query.take };
};
