import { Prisma } from "@prisma/client";
import prisma from "../../config/prisma.js";
import { descendantIds, type TreeRow } from "./division-tree.js";

/**
 * Who may decide a document submitted by whom (#110, docs/modules/purchase/README.md BR1-BR4).
 * Business-agnostic: it knows accounts, Positions, and the Division tree, not Purchase Orders.
 */
export type DecisionParty = {
    accountId: string;
    divisionId: string;
    rank: number | null;
    isCrossDivision: boolean;
    isSystem: boolean;
};

export type DecisionParties = {
    approver: DecisionParty | null;
    submitter: DecisionParty | null;
    divisions: readonly TreeRow[];
};

type PartyRow = {
    email: string;
    account_id: string;
    division_id: string;
    position_id: string;
    rank: number | null;
    is_cross_division: boolean;
    is_system: boolean;
};

const normalize = (email: string) => email.trim().toLowerCase();

const toParty = (row: PartyRow | undefined): DecisionParty | null =>
    row ? { accountId: row.account_id, divisionId: row.division_id, rank: row.rank, isCrossDivision: row.is_cross_division, isSystem: row.is_system } : null;

/** True when `ancestorId` is `divisionId` or one of its ancestors. Stops on a cycle. */
function isSameOrAncestor(divisions: readonly TreeRow[], ancestorId: string, divisionId: string): boolean {
    const parentOf = new Map(divisions.map((row) => [row.id, row.parent_id]));
    const seen = new Set<string>();
    for (let current: string | null | undefined = divisionId; current; current = parentOf.get(current)) {
        if (current === ancestorId) return true;
        if (seen.has(current)) return false;
        seen.add(current);
    }
    return false;
}

/**
 * BR1: higher Position (smaller rank) and the submitter's Division or an ancestor, or a
 * cross-division Position. BR3: a system approver passes. BR4: a submitter without an account,
 * or with a Position without a rank, can be decided only by a system approver.
 * The creator/submitter check (SoD) stays with the caller.
 */
export function canDecide({ approver, submitter, divisions }: DecisionParties): boolean {
    if (!approver) return false;
    if (approver.isSystem) return true;
    if (!submitter || submitter.rank === null || approver.rank === null) return false;
    if (approver.rank >= submitter.rank) return false;
    return approver.isCrossDivision || isSameOrAncestor(divisions, approver.divisionId, submitter.divisionId);
}

/**
 * Locks the account rows of both parties, then their Position rows (FOR SHARE, id order), and
 * reads them with the Division rows. Call inside the decision transaction after the shared
 * DIVISION_TREE lock and the document row lock (N7). A Role change (FOR UPDATE on the account)
 * or a rank change (UPDATE on positions) waits for the decision, or the decision waits for it.
 */
export async function lockDecisionParties(
    tx: Prisma.TransactionClient,
    approverEmail: string,
    submitterEmail: string,
    { lock }: { lock: boolean } = { lock: true },
): Promise<DecisionParties> {
    const emails = [...new Set([normalize(approverEmail), normalize(submitterEmail)])];
    // `lock: false` serves display-only callers (N9): same reads, no row locks.
    const rowLock = lock ? Prisma.sql`FOR SHARE` : Prisma.empty;
    const accounts = await tx.$queryRaw<Array<{ id: string; email: string; role_id: string }>>`
        SELECT id, lower(email) AS email, role_id FROM accounts
        WHERE lower(email) IN (${Prisma.join(emails)})
        ORDER BY id ${rowLock}
    `;
    const roleIds = [...new Set(accounts.map((row) => row.role_id))];
    const roles = roleIds.length === 0 ? [] : await tx.$queryRaw<Array<{ id: string; division_id: string; position_id: string }>>`
        SELECT id, division_id, position_id FROM roles WHERE id IN (${Prisma.join(roleIds)})
    `;
    const positionIds = [...new Set(roles.map((row) => row.position_id))];
    const positions = positionIds.length === 0 ? [] : await tx.$queryRaw<Array<{ id: string; rank: number | null; is_cross_division: boolean; is_system: boolean }>>`
        SELECT id, rank, is_cross_division, is_system FROM positions
        WHERE id IN (${Prisma.join(positionIds)})
        ORDER BY id ${rowLock}
    `;
    const divisions = await tx.$queryRaw<TreeRow[]>`SELECT id, parent_id FROM divisions`;

    const roleById = new Map(roles.map((row) => [row.id, row]));
    const positionById = new Map(positions.map((row) => [row.id, row]));
    const rows = new Map<string, PartyRow>();
    for (const account of accounts) {
        const role = roleById.get(account.role_id);
        const position = role ? positionById.get(role.position_id) : undefined;
        if (!role || !position) continue;
        rows.set(account.email, {
            email: account.email, account_id: account.id, division_id: role.division_id, position_id: role.position_id,
            rank: position.rank, is_cross_division: position.is_cross_division, is_system: position.is_system,
        });
    }
    return {
        approver: toParty(rows.get(normalize(approverEmail))),
        submitter: toParty(rows.get(normalize(submitterEmail))),
        divisions,
    };
}

/**
 * Inbox filter (N8, D09): the lower-case emails the approver may decide for, from three queries.
 * `all: true` for a system approver (no filter).
 */
export async function eligibleSubmitterEmails(approverEmail: string): Promise<{ all: boolean; emails: Set<string> }> {
    const approver = await prisma.account.findFirst({
        where: { email: { equals: approverEmail.trim(), mode: "insensitive" } },
        select: { role: { select: { division_id: true, position: { select: { rank: true, is_cross_division: true, is_system: true } } } } },
    });
    if (!approver) return { all: false, emails: new Set() };
    const { position, division_id } = approver.role;
    if (position.is_system) return { all: true, emails: new Set() };
    if (position.rank === null) return { all: false, emails: new Set() };

    let divisionFilter: Prisma.RoleWhereInput = {};
    if (!position.is_cross_division) {
        const divisions = await prisma.division.findMany({ select: { id: true, parent_id: true } });
        divisionFilter = { division_id: { in: [division_id, ...descendantIds(divisions, division_id)] } };
    }
    const submitters = await prisma.account.findMany({
        where: { role: { ...divisionFilter, position: { is_system: false, rank: { gt: position.rank } } } },
        select: { email: true },
    });
    return { all: false, emails: new Set(submitters.map((row) => normalize(row.email))) };
}
