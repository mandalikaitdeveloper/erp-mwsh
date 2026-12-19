import { Prisma } from "@prisma/client";
import { normalizeSlug } from "../../src/lib/utils/normalize-slug.js";
import type { IdentityMap } from "./identity-map.js";

/**
 * KA unit conversion (Q27, X5): the plan of one conversion per frozen anchor group (`rm_anchor_groups`,
 * `rm_anchor_group_items`). The chain is: KA unit (KG) → the sheet (`anchor_unit_label`, `stock_per_anchor_unit` KG per
 * sheet) → one piece unit per distinct (member unit, `yield_per_anchor_unit`) (1 sheet = yield pieces).
 * The plan only reads. The dry run lists it and the write stage applies it.
 */

/** Limits of `unit_conversion_levels` (BR18, CHECK on both quantities) and `unit_conversions.name`. */
const LEVEL_QUANTITY_MAX = new Prisma.Decimal(1_000_000_000);
const LEVEL_DECIMALS = 6;
const UNIT_NAME_MAX = 100;
/** BR18: a conversion holds at most 20 units, the base unit included. */
const CONVERSION_UNITS_MAX = 20;

export type PlannedPieceUnit = { slug: string; name: string; yield: string };

export type PlannedAnchorConversion = {
    group_id: number;
    /** The conversion name: the anchor group name. */
    name: string;
    /** `RM:<id>` or `FG:<id>` of the KA item, a key of `StageContext.itemIdByRef`. */
    ka_ref: string;
    base_unit_id: number;
    stock_per_anchor_unit: string;
    sheet: { slug: string; name: string };
    /** Level 1: `parent_quantity` base units = `child_quantity` sheets; exact (the stock per sheet has up to 9 decimals, a level 6). */
    sheet_parent_quantity: string;
    sheet_child_quantity: string;
    /** One branch per distinct piece size, in the order of the first member. */
    pieces: PlannedPieceUnit[];
    /** Q30: each member with a yield. Its KT recipe line becomes quantity 1 in the piece unit `piece_slug`. */
    members: Array<{ ref: string; piece_slug: string }>;
};

export type AnchorPlan = { conversions: PlannedAnchorConversion[]; problems: string[] };

type PlanDb = Pick<Prisma.TransactionClient, "rmAnchorGroup" | "unit" | "unitConversion">;

const trimmedDecimal = (value: Prisma.Decimal): string => value.toFixed();

/** `lower(btrim(name))`, the key of the unique index of `unit_conversions`. */
const nameKey = (name: string): string => name.trim().toLowerCase();

/** The stage reuses a unit that has the wanted slug (`skipDuplicates`). It must have the same name, or it is another meaning. */
function checkExistingUnit(slug: string, name: string, existing: ReadonlyMap<string, string>, label: string, problems: string[]): void {
    const existingName = existing.get(slug);
    if (slug && existingName !== undefined && nameKey(existingName) !== nameKey(name)) {
        problems.push(`  - ${label}: unit "${name}" memakai slug "${slug}" yang sudah dipakai unit "${existingName}"`);
    }
}

export async function planAnchorConversions(db: PlanDb, identity: IdentityMap, unitOverrides: ReadonlyMap<string, number> = new Map()): Promise<AnchorPlan> {
    const groups = await db.rmAnchorGroup.findMany({
        orderBy: { id: "asc" },
        select: {
            id: true, name: true, anchor_unit_label: true, stock_per_anchor_unit: true,
            items: { orderBy: { id: "asc" }, select: { role: true, yield_per_anchor_unit: true, rm: { select: { id: true, unit_id: true } } } },
        },
    });
    if (groups.length === 0) return { conversions: [], problems: [] };
    // A UNIT row of the mapping file sets the unit of an RM that joins an FG (Q36): the base unit of a KA follows it.
    for (const group of groups) for (const row of group.items) row.rm.unit_id = unitOverrides.get(`RM:${row.rm.id}`) ?? row.rm.unit_id;

    const unitIds = new Set<number>();
    for (const group of groups) for (const row of group.items) if (row.rm.unit_id !== null) unitIds.add(row.rm.unit_id);
    const units = await db.unit.findMany({ where: { id: { in: [...unitIds] } }, select: { id: true, name: true } });
    const unitName = new Map(units.map((unit) => [unit.id, unit.name] as const));
    // The units table is a small master table. The write stage reuses a unit by slug, so a slug that exists with another name is a clash.
    const existingUnitName = new Map((await db.unit.findMany({ select: { slug: true, name: true } })).map((unit) => [unit.slug, unit.name] as const));
    const takenNames = new Set((await db.unitConversion.findMany({ select: { name: true } })).map((row) => nameKey(row.name)));

    const conversions: PlannedAnchorConversion[] = [];
    const problems: string[] = [];
    /** Planned piece unit name per slug over all groups (s1-F1). */
    const nameBySlug = new Map<string, string>();
    for (const group of groups) {
        const label = `Konversi KA "${group.name}"`;
        const anchor = group.items.find((row) => row.role === "ANCHOR");
        if (!anchor) continue;
        const before = problems.length;

        if (anchor.rm.unit_id === null) problems.push(`  - ${label}: KA tanpa unit`);
        if (takenNames.has(nameKey(group.name))) problems.push(`  - ${label}: nama konversi sudah dipakai konversi lain`);
        const sheetName = group.anchor_unit_label.trim();
        const sheetSlug = normalizeSlug(sheetName);
        if (!sheetSlug) problems.push(`  - ${label}: label satuan "${group.anchor_unit_label}" tidak menghasilkan slug unit`);

        // The stock per sheet has up to 9 decimals; a level holds 6. Scale both numbers by 10^k, so the ratio stays exact.
        const scale = Math.max(0, group.stock_per_anchor_unit.decimalPlaces() - LEVEL_DECIMALS);
        const sheetChild = new Prisma.Decimal(10).pow(scale);
        const sheetParent = group.stock_per_anchor_unit.mul(sheetChild);
        if (sheetParent.lte(0) || sheetParent.gt(LEVEL_QUANTITY_MAX) || sheetChild.gt(LEVEL_QUANTITY_MAX)) {
            problems.push(`  - ${label}: stok per ${sheetName} ${trimmedDecimal(group.stock_per_anchor_unit)} di luar batas level konversi`);
        }

        checkExistingUnit(sheetSlug, sheetName, existingUnitName, label, problems);

        const pieces: PlannedPieceUnit[] = [];
        const members: PlannedAnchorConversion["members"] = [];
        const seen = new Set<string>();
        for (const row of group.items) {
            if (row.role !== "MEMBER" || row.yield_per_anchor_unit === null) continue;
            const member = identity.itemOfRm(row.rm.id);
            if (row.rm.unit_id === null) {
                // A member with a yield and no unit must not be skipped: its recipe line would keep a wrong legacy quantity.
                problems.push(`  - ${label}: anggota ${member.sku ?? member.source_code ?? member.ref} punya hasil potongan tapi tanpa unit`);
                continue;
            }
            const baseName = unitName.get(row.rm.unit_id) ?? "";
            const pieceYield = trimmedDecimal(row.yield_per_anchor_unit);
            const name = `${baseName} ${pieceYield} per ${sheetName}`;
            const slug = normalizeSlug(name);
            const key = `${row.rm.unit_id}:${pieceYield}`;
            members.push({ ref: member.ref, piece_slug: slug });
            if (seen.has(key)) continue;
            seen.add(key);
            if (row.yield_per_anchor_unit.lte(0) || row.yield_per_anchor_unit.gt(LEVEL_QUANTITY_MAX) || row.yield_per_anchor_unit.decimalPlaces() > LEVEL_DECIMALS) {
                problems.push(`  - ${label}: hasil potongan ${pieceYield} di luar batas level konversi (lebih dari 0, paling banyak ${LEVEL_QUANTITY_MAX.toFixed()}, ${LEVEL_DECIMALS} desimal)`);
            }
            if (name.length > UNIT_NAME_MAX) problems.push(`  - ${label}: nama unit "${name}" lebih dari ${UNIT_NAME_MAX} karakter`);
            // Two names can give one slug (for example "1.5" and "15"). The write stage reuses a unit by slug across all groups, so the check spans all groups.
            const slugOwner = nameBySlug.get(slug);
            if (slugOwner !== undefined && slugOwner !== name) problems.push(`  - ${label}: unit "${name}" dan "${slugOwner}" memberi slug yang sama "${slug}"`);
            else nameBySlug.set(slug, name);
            checkExistingUnit(slug, name, existingUnitName, label, problems);
            pieces.push({ slug, name, yield: pieceYield });
        }
        if (2 + pieces.length > CONVERSION_UNITS_MAX) {
            problems.push(`  - ${label}: ${2 + pieces.length} unit, batas satu konversi ${CONVERSION_UNITS_MAX} (unit KA, ${sheetName}, ${pieces.length} ukuran potongan)`);
        }
        if (problems.length > before) continue;

        takenNames.add(nameKey(group.name));
        conversions.push({
            group_id: group.id, name: group.name, ka_ref: identity.itemOfRm(anchor.rm.id).ref, base_unit_id: anchor.rm.unit_id!,
            stock_per_anchor_unit: trimmedDecimal(group.stock_per_anchor_unit), sheet: { slug: sheetSlug, name: sheetName },
            sheet_parent_quantity: trimmedDecimal(sheetParent), sheet_child_quantity: trimmedDecimal(sheetChild), pieces, members,
        });
    }
    return { conversions, problems };
}

/** The dry-run lines: one per conversion, then its piece sizes. Empty when no anchor group exists. */
export function formatAnchorPlan(plan: AnchorPlan): string[] {
    if (plan.conversions.length === 0 && plan.problems.length === 0) return [];
    const lines = [`Konversi KA dari grup anchor: ${plan.conversions.length} rencana`];
    for (const conversion of plan.conversions) {
        lines.push(`  - ${conversion.name} (${conversion.ka_ref}): 1 ${conversion.sheet.name} = ${conversion.stock_per_anchor_unit} unit KA; potongan ${conversion.pieces.map((piece) => piece.yield).join(", ") || "-"} per ${conversion.sheet.name}`);
        // Q30: the member lines are rewritten to quantity 1 in the piece unit of their yield.
        lines.push(`    ${conversion.members.length} baris resep anggota menjadi jumlah 1 dalam unit potongan`);
    }
    if (plan.problems.length > 0) lines.push(`DITOLAK: ${plan.problems.length} konversi KA tidak bisa dibuat, tidak ada yang ditulis.`, ...plan.problems);
    return lines;
}
